# Slip box

The slip box is a Zettelkasten inside Trellis: short notes with their own IDs and types, joined by links. This chapter
covers switching it on, note types and IDs, links and backlinks, the graph, the views that help you find and review
notes, note tools, sources and citations, searching, and getting notes in and out. Slip-box notes are pages, so
everything in [pages.md](pages.md) about the editor, history, the Trash and sync applies to them too.

## Switch the slip box on

Open Settings → General → **Zettelkasten** and turn on **Zettelkasten mode**. It is off by default.

| Setting | What it does |
|---|---|
| Zettelkasten mode | Adds the Slip box to the sidebar, with note IDs, note types, backlinks, a graph and an inbox |
| Per workspace | With more than one workspace: **On**, **Off** or **Like the switch above** for each |
| Note IDs | **Timestamp (YYYYMMDDHHmm)**, **Folgezettel (1, 1a, 1a1, 1b)** or **Custom pattern** |
| Soft word limit per note | The word count turns into a warning above this number (500 at first; 0 for none) |
| Live folder of Markdown files | Keeps every note as a file in a folder on this computer (see "Import, export and the live folder") |
| Import Markdown folder / Export slip box (.zip) | See "Import, export and the live folder" |

While the mode is off there is no Slip box in the sidebar, and its commands and shortcuts do nothing. Notes you already
made stay as ordinary pages and come back when you switch it on again.

Settings → Choose how Trellis works → Features has a second switch, **Slip box tools**. It only decides whether the extra views and tools (the
Table, Register and Statistics tabs, focus mode, compile, export) are made ready in the background. Until you set it, it
follows the Zettelkasten switch, and the tools still load the first time you use them.

## The Slip box in the sidebar

The sidebar group **Slip box** has **Notes**, **Process inbox** (with the number of fleeting notes), **Graph**,
**Sequences**, **Review** and **Tags**, plus buttons for **Random note** and **New note**. Inside the slip box the same
places are tabs, followed by **Table**, **Register** and **Statistics**.

Notes are filed under a page called "Slip box" in the page tree. Opening that page shows **Open the slip box**.

| Command | Default shortcut |
|---|---|
| Slip box: New note | Alt+Shift+Z |
| Slip box: Random note | Alt+Shift+R |
| Slip box: Graph | Alt+Shift+G |
| Slip box: Process inbox | Alt+Shift+I |

The commands are also in the command palette, and the shortcuts can be changed (see
[settings-and-accessibility.md](settings-and-accessibility.md)).

## Notes, types and IDs

### Make a note

- **New note** makes a fleeting note and puts the cursor in its title.
- In the Notes tab, type a title in the search field and press Enter. If a note has exactly that title it opens;
  otherwise **Create note "…"** makes it.
- On any ordinary page, **Add to slip box** turns the page into a note. It stays where it is in the page tree.
- On a note, **New note after this** continues its sequence and **New branch from this** starts a branch under it.

### Note types

Every note has one of four types, chosen in the note's head.

| Type | Meant for |
|---|---|
| Fleeting | A quick capture, to be processed within a day or two |
| Literature | What a source says, in your own words, with the source's details |
| Permanent | One idea, written to stand on its own |
| Structure | An overview that links to other notes |

A literature note shows five source fields under its head: **Author**, **Source title**, **Year**, **URL** and
**Page**.

### Note IDs

The ID is shown beside the title. Three small buttons next to it are **Copy note ID**, **Copy [[link]] to this note**
and **Change note ID**. When you change an ID, links that use it change with it in every note. An ID may hold letters,
digits, dots, dashes and underscores, up to 40 characters, and must be unique.

- **Timestamp** IDs are the minute the note was made; if that minute is taken, the next free one is used.
- **Folgezettel** IDs number notes 1, 2, 3; a note made "after" 1a becomes 1b, and a branch from 1a becomes 1a1. If the
  next ID in a sequence is taken, the new note becomes a branch.
- **Custom pattern** shows two more fields. **ID pattern** uses `%Y` year, `%y` two-digit year, `%M` month, `%D` day,
  `%h` hour, `%m` minute, `%s` second and `%X` Unix time, and shows the next ID it would make. **ID pattern in files
  (regular expression)** tells the importer where to find the ID in a file's name or text.

### Word count and word goal

The note's head shows a live word count. Past the soft word limit it reads "over the N-word limit" as a reminder to keep
one idea per note. **Word goal** sets a writing target for one note; the head then shows your progress against it. Set
it to 0 to remove it.

### Properties

Under the head, a note can carry your own properties. **Add property** picks an existing one or defines a new one with a
name and a type: Text, Number, Date, Checkbox, Choice, List or Web address. Front-matter keys of imported notes that
Trellis does not know become properties, and they are written back on export. A note holds up to 50 properties.

## Links and backlinks

Type `[[` in a note to open the link picker. Choose a note with the arrow keys and Enter; press Tab to add a `#heading`.
The picker is described with the other page links in [pages.md](pages.md). In the slip box a link is written with the
note's ID, so it keeps working when you rename the note.

| You write | It links to |
|---|---|
| `[[202611171000]]` | The note with that ID |
| `[[202611171000 Title]]` | The same note; the title is only for reading |
| `[[Title]]` | The note with that title or alias |
| `[[Title\|shown text]]` | The same, shown with other text |
| `[[Title#Heading]]` | A heading in that note |
| `![[Title]]` | The note's text, embedded |

- **Link a note** in the note tools opens a picker and inserts the link at the cursor.
- Renaming a note in its title field rewrites `[[Old title]]` links to it in every page, and tells you how many it
  changed, with Undo.
- A link to a note that does not exist yet is shown dashed. Click it to create the note.
- Hovering over a link or a row in a list shows a preview of the note.
- **Aliases** in the note panel add other names a note answers to.

### The note panel

Below a note's text is a panel with:

| Section | What it shows |
|---|---|
| Sequence | **Up**, **Previous** and **Next** in the note's sequence, and its **Branches** |
| Backlinks | Every note that links here, with the line around the link |
| Outgoing links | The notes this one links to, and names "Not created yet" that you can click to create |
| Unlinked mentions | Notes that mention this note's title in plain text; **Link** turns the first mention into a link |
| Open tasks | Tasks made from lines of this note that are still open |

A note with no links in or out says "This note is an orphan: link it to a related note."

### Tags

Write `#tag` or `#topic/subtopic` anywhere in a note. Typing `#` offers your existing tags; choose with the arrow keys
and insert with Enter or Tab. A nested tag counts for its parents too. Tags in imported front matter are kept.

## The slip box views

| Tab | What it is for |
|---|---|
| Notes | Search, filter by type or tag, sort, open or create notes |
| Inbox | Process fleeting notes one at a time |
| Graph | See notes and their links as a picture |
| Sequences | The Folgezettel tree: sequences and branches as nested lists |
| Review | Notes that need attention |
| Tags | The tag tree with counts; click a tag to filter the Notes tab by it |
| Table | Notes as a table or as cards, with columns, filters and your properties |
| Register | Every tag as a keyword with its entry notes |
| Statistics | Totals and how much you have written |

### Notes

The list shows each note's ID, title, type, tags and its links "out" and "in". Use the type buttons (with counts) and
the sort menu: **Modified (newest first)**, **Created (newest first)**, **ID**, **Title (A–Z)** or **Most links**, with
**Reverse the order**. The list shows 200 notes at a time; **Show more** loads the next 200.

### Inbox

The Inbox shows the oldest fleeting note with its age, and how many are left. For each note choose **Literature note**
(you are asked for the source, then **Save as literature note**), **Permanent note**, **Structure note**, **Open and
rewrite**, **Skip** or **Let go**. Let go asks once more, then moves the note to the Trash, with Undo.

### Review

Review has a **Random note** button and three lists: **Notes without outgoing links**, **Oldest unrevisited** (notes
you have not opened for the longest time) and **Orphan notes** (no links in or out).

### Table and cards

Switch between **Table** and **Cards**. **Columns** chooses from ID, Title, Type, Tags, Created, Updated, Words,
Characters, Links and every property. **Filters** adds conditions (contains, is, is not, is empty, is not empty, more
than, less than). Click a column heading to sort. Property cells can be edited in place, and **Properties** changes a
property's type. Tick notes to **Compile** them into one document.

### Register

The Register lists every tag from A to Z with its count and its **Entry notes**, the few notes where reading on that
keyword should start. Pin a note as an entry note with the star (up to five per keyword). Without pins, the keyword's
structure notes are shown. **Find a keyword** filters the list.

### Statistics

Statistics shows the number of notes, words and characters, words per note, **Written today**, a chart of words written
in the last 30 days, your streak and a **Daily goal** you can set. A table lists words and characters per note. The
writing counts are kept on this device only and count what you type here, not imports or synced changes.

## The graph

The Graph tab draws every note as a dot and every link as a line. Click a note to open it. Drag the background to move,
drag a note to pin it somewhere, and zoom with the mouse wheel, the **+** and **−** buttons or the + and − keys; the
arrow keys move the view. **Fit** shows everything.

| Control | What it does |
|---|---|
| Type checkboxes | Show or hide notes of each type |
| Tag | Show only notes with one tag |
| Colour by | **Type**, **Tag** or **Search groups** |
| Filter notes | Show only notes whose title, ID or tags contain the text |
| Orphans | Show or hide notes without links |
| Display and forces | **Node size**, **Link thickness**, **Repel force**, **Link distance**, **Arrows** and **Reset** |

With **Search groups**, you add colour groups, each with a search such as `tag:ai` or `type:literature`. A note takes
the colour of the first group it matches.

### Local graph

**Local graph** in a note's tools opens the graph centred on that note, showing only what is within a chosen **Depth**
of 1 to 5 links. **Global graph** goes back to the whole slip box.

### Time-lapse

**Time-lapse** in the corner of the graph plays back how the slip box grew: notes appear in the order they were made,
and each link appears once both its notes are there. A bar under the graph has Play and Pause, a slider to move through
time by hand, the date reached and Close. Nothing is saved. If your system asks for reduced motion, the time-lapse opens
paused.

## Note tools

The note's head has two rows of tools.

| Tool | What it does |
|---|---|
| New note after this / New branch from this | Makes the next note in the sequence, or a branch, and opens it |
| Link a note | Picks a note and inserts a link at the cursor |
| Split selection into new note | Moves the selected text to a new note and leaves a link in its place |
| Merge notes | Picks another note and merges it into this one |
| Make a task from a line | Turns a line of the note into a task in your Inbox that links back to the note |
| Local graph | Opens the graph around this note |
| Source | Shows the note as plain Markdown text to edit; press it again to see the note formatted |
| Version history | Opens the note's earlier versions (see [pages.md](pages.md)) |
| Focus mode | Hides the rest of the app while you write |
| Extract heading into a new note | Makes the section under a heading a note of its own; a link stays in its place |
| Compile | Joins notes into one document |
| Export | Saves this note as a file |

Good to know:

- **Merge notes** adds the other note's text at the end of this one, points every link to it here, and moves it to the
  Trash.
- **Split selection** needs some text selected first. **Extract heading** uses the heading the cursor is in; a button
  also appears beside a heading when you point at it, and the message that follows offers Undo.
- A task made from a note shows a **Source note** chip that opens the note. Tasks are described in
  [tasks.md](tasks.md).
- **Focus mode** goes full screen where the browser allows it. **Typewriter scrolling** keeps the line you are writing
  near the middle of the screen. Press Esc to leave. Focus mode and Extract heading are also in the command palette.
- Ordinary pages reach source mode from the page's More menu (**Edit as Markdown source**).

### Compile a manuscript

**Compile** starts with the note and the notes it links to (for a structure note, only the notes it links to). In the
dialog you set the title, move notes up or down or leave them out, and choose **Note titles as headings**, **Note IDs
in the headings** and **Links as plain text**. The result is saved as Markdown, Word or a web page, or made into a new
page with **Create manuscript page**.

### Footnotes and query blocks

- Write `[^1]` in the text and a line `[^1]: the footnote text` anywhere in the note. References are numbered and the
  footnotes are listed after the text.
- A code block with the language `query` holds a search. Under it the note shows the slip-box notes that match, kept up
  to date while the note is open.
- Both also work on ordinary pages.

### Notes on a whiteboard

On a whiteboard, **Add slip-box notes** in the top bar puts notes on the board as cards showing their ID and a coloured
edge for their type. **Draw links between the cards** adds an arrow for each link between notes on the board, and
**Also add the notes they link to** brings in their neighbours. See [whiteboards.md](whiteboards.md).

## Templates and daily notes

New notes can start from a template. Settings → General → **Templates and daily notes** chooses the template for each
note type and for daily notes; **Add starter templates** makes a set to begin with. Templates are pages under a
"Templates" page, and can use variables such as `{{date}}`, `{{time}}`, `{{title}}`, `{{id}}` and `{{cursor}}`. The
command palette has **Slip box: New note from template**.

**Today's note** (command palette, Alt+Shift+J, or the button in the Pages group of the sidebar) opens the daily note
for today. Daily notes are pages, and work with or without the slip box. Templates and daily notes are described in
[pages.md](pages.md).

## Sources and citations

Trellis keeps a bibliography of references and renders citations in your notes and pages. It works whether or not the
slip box is on.

### The bibliography

Open **Bibliography** from the slip box's Notes tab or the command palette.

- **Import BibTeX or CSL JSON** takes a `.bib` file, a Zotero Better BibTeX export or CSL JSON, by file or by pasting
  the text. References sync with your settings.
- **Filter references** narrows the list.
- Each reference has **New literature note** (or **Literature note** when one exists). With the slip box on this is a
  literature note; otherwise it is a page.
- A reference can be deleted from the list.

### Cite in a note

Type `[@` to pick a reference by its citation key. The citation is stored as `[@key]` and shown in the chosen style, for
example "(Author Year)". `[see @a, p. 3; -@b]` cites several sources with a prefix, a page and a suppressed author.
Hovering over a citation shows the full reference and a link to its literature note. A key that is not in your
bibliography is marked "Not in your bibliography".

A page that cites known references shows a **References** section under its text, with a style switch and three
buttons: **Insert into note** (adds a `## References` section to the text), **Copy** and **Export with citations**
(Markdown). **PDF with citations** and **Word with citations** save the page with its citations rendered.

### Citation styles

Settings → General → **Citations** sets the citation style and shows how many references you have. Settings → General →
**Citation styles** adds more: APA, Chicago author-date, IEEE and Harvard are built in, and **Load a CSL style file**
reads any `.csl` style. A CSL locale file loaded with the same button puts terms and month names in that language.

Good to know:

- Loaded CSL style files are kept on this device; the chosen style and the bibliography sync.
- Trellis reads a subset of CSL. A style file it cannot read is refused with a message.
- The built-in PDF fonts cannot draw every character; Trellis lists the ones that show as "?".

## Search the slip box

The search field in the Notes tab uses the same search language as the app-wide search (see
[views-and-search.md](views-and-search.md)). Matches show a snippet with the words marked. The **?** button opens
**Search syntax**.

| Type | Finds |
|---|---|
| `memory chunks` | Notes with every word |
| `"working memory"` | The exact phrase |
| `memory -roses` or `NOT roses` | Leaves out notes with the word |
| `gardening OR expertise` | Either term |
| `(a OR b) -c` | Grouped terms |
| `#reading` or `tag:reading/books` | A tag, nested tags included |
| `type:literature` | A note type: fleeting, literature, permanent, structure, note, page or task |
| `title:"smart notes"` | Words in the title |
| `id:2026` | Notes whose ID starts with this |
| `in:notes`, `in:zk`, `in:pages`, `in:tasks` | Where to search |
| `created:2026-11`, `modified:7d`, `created:2026-01-01..2026-03-31` | Created or modified on a day, in a month or year, in the last 7 days, or in a range |
| `under:Handbook` | The page with that title and the pages below it, or pages in a folder with that name |
| `line:"budget approved"`, `section:"budget approved"` | Every word on one line, or in one section under a heading |
| `/chunk(s\|ing)/` | A regular expression, case-insensitive |

Good to know:

- Results are ordered by relevance unless you pick a sort. A word in the title counts for more than one in the text.
- A regular expression that could take too long is refused, and a slow one stops after a short time; the results then
  say that only part of your notes was searched.
- Dates can be written as `2026-11-17`, `2026-11`, `2026`, `today`, `7d`, with `>=` or `<`, or as a range with `..`.

### Saved searches

**Save search** stores the current search with a **Name**, its **Query** and **Pin to the sidebar**. Searches saved
from the slip box appear as chips above the note list; pinned ones also appear in the sidebar group **Saved searches**
and in the command palette. **Manage saved searches** (the button on that sidebar group) runs, pins, unpins or deletes
them. Saved searches sync with your settings.

## Import, export and the live folder

### Import

Settings → General → Zettelkasten → **Import Markdown folder** opens "Import a slip box". **Choose files** takes
Markdown, text and ZIP files plus the pictures and PDFs the notes use; **Choose a folder** takes a whole folder. It reads
notes written by Obsidian, Zettlr or The Archive:

- IDs come from file names such as "202011171000 Title.md", or from front matter. Notes without one get a new ID.
- Front matter gives the title, type, tags, aliases and source; `#tags` in the text count too.
- `[[links]]` between the imported notes keep working.
- Attached files up to 2 MB are stored with the note. Larger ones are kept in this device's file storage when there is
  room; otherwise they are left out and Trellis tells you how many.
- `.bib` and CSL JSON files in the selection go to the bibliography.

### Export

- **Export slip box (.zip)** in the same settings section saves every note as an "ID Title.md" file with front matter.
  Citations stay as `[@key]`.
- **Export** in a note's head saves one note as **Markdown with front matter (.md)**, **Word (.docx)**, **Web page
  (.html)** or **PDF**. Links are written as text and citations are rendered in the chosen style.
- Backups and the other export formats are in [import-export.md](import-export.md).

### Live folder of Markdown files

With a live folder, every note is also an "ID Title.md" file in a folder you choose, and edits made in either place
reach the other. Choose it with **Choose folder…** in Settings → General → Zettelkasten.

- Trellis writes a changed note to its file after a moment and checks the folder every few seconds. A changed file
  updates its note, a new file becomes a note, and a removed file moves its note to the Trash, with Undo.
- The first time, whichever of the note and the file is newer wins.
- Only files at the top level of the folder are used.
- The folder belongs to the workspace it was chosen in, and is used only while that workspace is open.
- After a restart the browser may ask again: choose **Allow access**. **Stop using the folder** ends it.
- It needs a browser that can open folders (Chrome or Edge on a computer) or the desktop app. Elsewhere Settings says
  so.
- In a shared space you must first tick a warning: every member's notes would be written to your folder, and files you
  add become notes for every member. An end-to-end encrypted space cannot use a live folder.
- The folder choice is kept on this device only.

## CSS snippets

Settings → Appearance → **CSS snippets** lets you add your own CSS for **Notes only** or **The whole app**. Each snippet
has a name and its own switch, and **Use CSS snippets** turns them all off at once. Snippets are kept on this device.
Web addresses (`url()`, `@import`, fonts) are removed, and a snippet with unbalanced braces or quotes is not used until
fixed. Add `?nocss` to the app's address to start without them.
