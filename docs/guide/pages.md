# Pages

Pages are the documents of Trellis: notes, plans, meeting minutes, wikis. This chapter covers making and arranging
pages, the block editor and every block it offers, links between pages, templates, tags, folders and collections,
version history, comments, suggested edits and the other tools in a page's More menu. Slip-box notes are in
[slip-box.md](slip-box.md), whiteboards in [whiteboards.md](whiteboards.md), publishing and sharing in
[sharing.md](sharing.md), and file import and export in [import-export.md](import-export.md).

## Making pages and the page tree

The sidebar has a **Pages** group. It holds your **Favourites** (when you have any), then **All pages** as a tree.
A separate **Recent** group lists the last pages, task pages, projects and filters you opened on this device.

- **New page**: the plus button in the Pages group header, or **New page** on the Pages list.
- **Sub-page**: the plus button next to a page in the tree, **Add a sub-page** in the page's tool row, or the slash
  command **Sub-page**. A sub-page made from inside a page also leaves a page card in the parent's text.
- **Open or close a branch**: the arrow in front of a page that has sub-pages.
- **Move a page**: drag it in the sidebar tree, onto or between other pages. You can also use More → **Move to…**
  and pick a parent, or **Top level**. A page cannot be moved inside itself.
- **Pages list**: the Pages page shows the whole tree with the time each page was last edited.

An open page shows its parent pages as breadcrumbs, then the icon, the title and the tool row: **Favourite**,
**Full width**, **Lock page**, **Add a sub-page**, **Linked view**, **Link to page**, **Outline**, **More**. Under the
text there is a **Sub-pages** list and a **Linked from** list. A task can be opened as a page too (**Open as full
page**); its notes are the page text.

| Entry | What it does |
|---|---|
| **Duplicate** | Makes a copy named "*title* (copy)" and opens it. |
| **Turn a block into a sub-page** | Pick a text block; it becomes a new sub-page and a link takes its place. Its first line becomes the title. |
| **Hide from lists** / **Show in lists** | Takes the page out of the sidebar, the Pages list and search. **Show hidden pages** on the Pages list brings hidden pages back into view. |
| **Archive** / **Restore from the archive** | Puts the page and the pages below it away: out of the lists and the search, but kept, and links to it still open it. **Archived pages…** lists them, each with **Restore**. |
| **Workspace** | With more than one workspace, a list at the foot of the menu moves the page to another workspace. |

## Icons, covers, favourites, width, locking and status

- **Icon**: **Add icon** above the title, or More → **Change icon**. Pick an emoji from the list, type **Any emoji**,
  or use **Upload an image or SVG**. **Remove** takes it away. Uploaded icons are made small before they are stored.
- **Cover**: **Add cover**, or More → **Change cover**. Choose a colour, a gradient or **Upload an image**. On an image
  cover, **Reposition** sets the **Vertical position**. If you have set up Unsplash photo search for list
  backgrounds, the same search appears in the cover dialog and the photographer is credited under the cover.
- **Favourite**: the star in the tool row. Favourites are listed first in the Pages group.
- **Full width**: the tool-row button widens one page. **Width of new pages** in Settings → Editor sets what new
  pages start with (**Standard** or **Full width**).
- **Lock page**: makes the page read-only until you press **Locked** again. A locked page cannot be edited,
  merged into or given suggested edits, but buttons on it still work.
- **Page status**: More → **Page status…** (or a click on the status chip) sets **Draft**, **In progress**,
  **Ready** or **No status**. It shows as a chip under the title, and All docs can filter by it.

## The block editor

A page's text is made of blocks: paragraphs, headings, lists, tables and so on. The text is stored as Markdown.

- Type `/` to open **Insert a block** and pick from the list; keep typing to filter it.
- Type `@` for **Insert a date or reminder**, and `:` for an emoji.
- Hover a block to see the plus button (**Click to add a block below**) and the grip (**Drag to move · click for the
  block menu**).
- Select text to get the floating toolbar: **Turn into**, **Bold**, **Italic**, **Underline**, **Strikethrough**,
  **Inline code**, **Link**, **Inline formula**, **Highlight**, **Colours** and **Align left / centre / right**.
- Pasted Markdown becomes blocks. When you paste a web address you can choose **Paste as**: **Link**, **Mention** or
  **Link preview card**.

### Slash commands

| Group | Commands |
|---|---|
| Text | Text, Heading 1 to Heading 6, Quote, Callout, Divider, Dots divider |
| Lists | Bulleted list, Numbered list, To-do list, Toggle list, Toggle heading 1 to 3 |
| Code and maths | Code block, Mermaid diagram, Math equation, Inline formula, Graphviz diagram, Chart, Drawing |
| Tables and layout | Table, 2 columns, 3 columns, 4 columns |
| Media | Image, Photo gallery, File, Video, Audio, PDF, Link preview, Embed, YouTube, Figma, Map, GitHub |
| Dates | Date or reminder, Now (date and time), Emoji |
| Pages | Sub-page, Link to page, Linked view, Outline, Template, Property, News |
| Marks | Status, Decision, Button |

Other parts of Trellis add commands when they are on, such as AI ([ai.md](ai.md)) and whiteboard frames
([whiteboards.md](whiteboards.md)).

### Typing shortcuts

Typed at the start of a line, followed by a space:

| You type | You get |
|---|---|
| `#` to `######` | Heading 1 to 6 |
| `-`, `*` or `+` | Bulleted list |
| `1.` or `1)` | Numbered list |
| `[]` | To-do; `[x]` gives a ticked one |
| `>` or `"` | Quote |
| `>>` | Toggle list |
| `---` | Divider |
| `***` | Dots divider |
| ` ``` ` (optionally with a language) | Code block |
| `$$` | Math equation |

### Keyboard shortcuts in the editor

| Keys (Cmd for Ctrl on a Mac) | Action |
|---|---|
| Ctrl+B, Ctrl+I, Ctrl+U | Bold, italic, underline |
| Ctrl+Shift+S | Strikethrough |
| Ctrl+E | Inline code |
| Ctrl+Shift+H | Highlight |
| Ctrl+K | Link |
| Ctrl+F, Ctrl+H | **Find in note**; the same with **Replace with**, **Replace** and **Replace all** |
| Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z | Undo, redo |
| Tab, Shift+Tab | Indent or outdent a list item; move between table cells |
| Alt+Shift+↑ / ↓ | Move the block up or down |
| Ctrl+Alt+0 to 9 | Turn the block into text, Heading 1, 2, 3, quote, callout, to-do, bulleted list, numbered list, toggle |
| Esc | Select the block around the caret (see "Selecting blocks") |

### The block menu

A click on a block's grip opens the **Block menu**: **Turn into: …** for text blocks, **Duplicate**, **Delete**,
**Copy link to block**, **Move up**, **Move down**, **Colours…**, text direction, alignment, **Move to…** (send the
block to another page or task), **Bookmark**, and **Fold** on headings and lists. A table also has **Chart from
table**.

### Selecting blocks

Press Esc in a page to select the block around the caret, or drag from the page margin. ↑ and ↓ move the
selection, Shift+↑ / ↓ extend it. Ctrl+C and Ctrl+X copy or cut the blocks as Markdown, Delete removes them, Ctrl+D
duplicates them and Alt+Shift+↑ / ↓ move them. Enter or Esc goes back to typing.

While blocks are selected a bar offers **Turn into**, **Text colour**, **Background colour**, alignment,
**Move to…**, **Duplicate**, **Delete** and **Turn into database**, which turns the items of a selected list into
tasks of a new project (named "*page title* list") and shows that project in the page as a table.

## Block types

### Headings, lists, callouts, toggles and folding

- Six heading levels, bulleted and numbered lists that nest with Tab, and to-do lists with tick boxes.
- **Callout**: a boxed note with an emoji. Click the emoji for **Callout icon and colour**.
- **Toggle list** and **Toggle heading 1 to 3**: a line that shows or hides what is under it.
- **Fold**: any heading or list can be folded in place from its block menu; a folded block shows "⋯", and a click on
  it unfolds. A folded heading hides everything down to the next heading of the same or a higher level. More →
  **Fold all** / **Unfold all** does the whole page. Folds are kept on this device only and do not change the text.

### Tables

Insert with the **Table** command. With the caret in a cell a toolbar offers:

- **Add row above / below**, **Add column left / right**, **Delete row**, **Delete column**, **Delete table**.
- **Header row on/off**, **Header column on/off** and **Numbered rows on/off**.
- **Align column left**, **Centre column**, **Align column right**.
- **Sort the rows by this column**.
- **Merge with the cell to the right**, **Merge with the cell below** and **Split the merged cell**. Some actions
  ask you to split merged cells first.
- **Cell colour**, **Code block in this cell** and **Image in this cell**.

Drag a column edge to set its width, and drag a row or column to move it (or Alt+Shift+↑ / ↓ for a row and
Alt+Shift+← / → for a column). Tab moves between cells.

### Code blocks and maths

A code block has a **Code language** list and a **Copy** button, and is coloured by a built-in highlighter for:
bash, C, C++, C#, CSS, Go, HTML, Java, JavaScript, JSON, Kotlin, Markdown, PHP, Python, Ruby, Rust, SQL, Swift,
TypeScript and YAML. Each block can switch **Line numbers** and **Wrap long lines**, and an HTML block has
**Preview** (scripts in the preview do not run). The defaults are in Settings → Editor: **Default code language**,
**Line numbers in code blocks**, **Wrap long lines in code blocks**.

**Math equation** inserts a block formula and **Inline formula** one inside a line, both written in LaTeX. Click a
formula to edit it. Very long formulas show **Render anyway** instead of drawing at once.

### Diagrams, charts and drawings

- **Mermaid diagram**: a code block in the Mermaid language, drawn under its source. A very large diagram shows
  **Render anyway**. If the Mermaid library cannot be loaded, the source is kept and a note says so.
- **Graphviz diagram**: a `dot` code block drawn on your device (a subset of the DOT language).
- **Chart**: a `chart` code block. Write `type: bar`, `line` or `pie`, an optional `title:`, then rows of a label and
  numbers with the column names in the first row. **Chart from table** in a table's block menu makes one from the
  table's data.
- **Drawing**: **Edit drawing** opens a canvas with **Pen**, **Rectangle**, **Ellipse**, **Arrow**, **Text**,
  **Eraser**, six colours, **Undo** and **Clear**; **Save drawing** writes it back to the page.
- Other diagram languages can be drawn by a Kroki server you run yourself. Set its address in Settings →
  **Diagrams**. It is off by default; when on, those code blocks are sent to that server.

### Images, the image viewer and other files

**Image** takes a web address, a file from this device (**Upload from this device…**) or, in a task's notes, one of
the task's attachments. Click an image for its bar: align left, centre or right, width 25%, 50%, 75% or 100%,
delete, and **Add a caption**. **Photo gallery** holds several pictures (**+ Add image**).

Double-click any picture on a page to open the image viewer: the picture large with its caption, **Previous** and
**Next** (or the arrow keys) through the page's pictures, Esc or **Close** to leave.

**File**, **Video**, **Audio** and **PDF** each take a web address or an upload. Files over 2 MB cannot be put in
the text; add those to a task's attachments.

### Embeds and link previews

**Embed** (also listed as **YouTube**, **Figma**, **Map** and **GitHub**) takes an https address from YouTube, Vimeo,
Loom, Figma, Google Maps, OpenStreetMap, Spotify, CodePen or GitHub. Other addresses become a link card. Nothing
from the other site loads until you press **Load …**, because that site then sees your network address. GitHub
repositories, issues, pull requests and gists show as cards, not frames.

**Link preview** makes a card for a web address. With a Trellis Sync server the card shows the page's title,
description and picture, fetched by your server; without one it shows the address only and nothing leaves your
device. See [sync-and-devices.md](sync-and-devices.md).

### Columns, dates and the outline

- **2 columns**, **3 columns** and **4 columns** put blocks side by side.
- `@` or **Date or reminder** offers **Today**, **Now**, **Tomorrow**, **Next week**, **Remind me tomorrow** and a
  picker with **Date**, **Time** and **Reminder**. A date shows as a chip you can click to change. A reminder in a
  task's notes is added to that task; in a page it adds a task to the Inbox for that time.
- **Outline** (tool row or slash menu) adds a table of contents: a list of the page's headings; click one to jump
  to it. The tool-row button adds one outline per page.

### Linked views, status chips and decisions

- **Linked view** shows a project or a saved filter inside the page, in one of its layouts or as a calendar. It
  stays live: changes there show here. **New project for this page** makes a project named after the page. See
  [projects.md](projects.md).
- **Status** inserts a small coloured label in the line. Click it to change its **Text** and **Colour** (grey,
  green, blue, yellow, red, purple).
- **Decision** inserts a decision line with a state: **Open**, **Decided** or **Dropped**. **Edit** changes its text
  and state. More → **Decisions…** lists the decisions of the page and the pages below it, or of **Every page**.

### Buttons and news

**Button** adds a button to the page. **Edit** sets its **Label** and **What it does**: **Make a page from a
template** (a new sub-page of this page), **Add a task to a project** or **Set this page's status**. A button works
on a locked page, but not on a page in the Trash. Published pages and exports leave buttons out.

**News** shows the page's sub-pages as dated posts, newest first: date, title and the start of the text, ten at
first with **Show all … posts** for the rest. **New post** makes a sub-page dated today. A post shows **Posted**
with its date under its title, where you can change the date. Published pages and exports leave the block out.

## Properties, page information and reading time

Under the title a row shows the page's properties with **Add property** and a star for **Featured properties**.
The More menu has **Show description** / **Hide description**, **Change type…**, **Use as template** and **Set as
homepage**. The slash command **Property** puts one property of the page or task into the text, kept up to date
there; a task's status, dates and priority can be changed in place.

**Info** in the property row opens a small panel: **Created**, **Updated**, who created and last edited the page,
**Words**, **Linked from**, **Links to** and **Embeds**, with the linked pages clickable. The foot of the More menu
shows when the page was last edited and its word count. A page with at least 100 words shows "*N* min read" under
its title, worked out at 200 words a minute.

## Markdown source mode

More → **Edit as Markdown source** shows the whole page as raw Markdown in a text area. **Show the page formatted**
in the same menu switches back. More → **Copy as Markdown** puts the page's Markdown on the clipboard.

## Links between pages

- Type `[[` to open the link picker. ↑ and ↓ choose, Enter links, Tab adds `#` to pick a heading of that page, Esc
  closes. After `#^` you pick a block. If nothing matches you can **Create page "…"** from the picker.
- **Link to page** in the tool row and the slash menu opens a page search (**Search pages**), with **New page "…"**.
- A link shows as a chip that follows the page when it is renamed. A link alone on a line shows as a page card.
- Hover a page link, or move keyboard focus to it, to see a small preview: icon, title, where it sits in the tree
  and the start of its text.
- Hovering a link or card also offers **Inline**, **Card**, **Embed** and **Peek**. **Peek** (or Ctrl+click on the
  link) opens the page in a side panel where you can edit it, with **Open** and **Open in new tab**.
- An embedded page (`![[Page]]`, or **Embed**) shows the other page's text in place. **Edit** on a whole-page embed
  lets you change that page there; **Done** ends it. You can also embed one heading (`![[Page#Heading]]`) or one
  block.
- A link to a page that does not exist yet says so; click it to create the page.
- In a shared space, typing `@` in a page also suggests members to mention. The **Mentions** page lists mentions
  with **Unread** and **Archived** filters. Shared spaces are in [sharing.md](sharing.md).

| You write | It links to |
|---|---|
| `[[Title]]` | A page by title or alias |
| `[[Title#Heading]]` | A heading of that page |
| `[[#Heading]]` | A heading of this page |
| `[[Title#^blockid]]` | One block |
| `![[Title]]` | The page, embedded |

**Copy link to page** in the More menu and **Copy link to block** in a block menu copy an address that opens the
page, and scrolls to the block, on any device that has it.

**Linked from** under the page lists the pages and tasks that link to it. The **Links** panel under it shows
**Links to** (pages, tasks, projects and web addresses this page links to) and **Links from**.

### Unlinked mentions, merge and random page

- **Unlinked mentions** lists other pages whose text names this page (its title or an alias, three characters or
  more, whole words) without linking to it, with the words around the mention. **Link** turns the first mention
  into a link. Locked pages are listed without the button.
- More → **Merge into…** picks another page. After you confirm, this page's text is added at the end of the other
  page, its sub-pages move there, links to it point there, and this page goes to the Trash.
- **Open a random page** is in the More menu and in the command palette.

### Bookmarks of a block

**Bookmark** in a block's menu remembers that place; **Remove bookmark** forgets it. More → **Bookmarks** (also in
the command palette) lists every bookmark of every page by **Group**, then page. A click opens the page at the
block. You can type a group name on each row. A page holds up to 200 bookmarks. A bookmark whose block was
rewritten stays in the list and says so when opened.

## Templates and variables

Templates are ordinary pages kept under a page called **Templates**. Open it with **Open the Templates page** in
Settings → **Templates and daily notes**. There you can **Add starter templates** or make a **New template**.

- **New page from a template** is in the command palette and on each template page (**New page from this
  template**). Give a title and pick the template.
- The slash command **Template** inserts a template's text into the page you are in (**Insert a template**).
- More → **Template for new sub-pages…** on any page makes new pages under it start with the chosen template.
- A template page shows **This page is a template** with **Use it for new:** boxes, so it can be the default for
  **Daily notes** or for a type of slip-box note.

Variables are filled in when the template is used:

| Variable | Becomes |
|---|---|
| `{{date}}`, `{{time}}` | Today's date, the time now |
| `{{title}}` | The new page's title |
| `{{id}}` | The new page's or note's ID |
| `{{date:dddd D MMMM YYYY}}`, `{{time:HH:mm}}` | Date or time in a format you give |
| `{{cursor}}` | Where the caret goes when the page opens |

**Today's note** (a button in the Pages group, the command palette, Alt+Shift+J) opens today's daily note, made
from the daily template. Daily notes sit under a **Daily notes** page, have previous and next day buttons and a
calendar, and list the tasks planned for and completed on that day.

## Tags, folders, collections and All docs

### Tags

The **Tags** row under a page title shows the page's tags. Type in **Add a tag** to add one (existing tags are
suggested; a comma separates several). The x on a chip removes it. A click on a tag opens the tag's page, where
you can set its **Colour** and **Rename** it. The sidebar's **Folders and collections** group lists the tags too.

### Folders and collections

The sidebar group **Folders and collections** has **New folder** and **New collection** buttons.

- A **folder** holds docs, collections and sub-folders. A doc is in one folder at a time.
- A **collection** is a hand-made list of docs and other items. A doc can be in many collections. Under **Rules** a
  collection can also take in docs on its own by tag, date and favourite; docs you add by hand stay, and one you
  remove stays out.
- On a folder or collection page: **Add docs**, **New sub-folder**, **Rename**, **Delete**, and **List**, **Grid**
  or **Views** display. Removing a doc, or deleting the folder or collection, never deletes the docs.
- From a page: More → **Add to collection…** and **Move to folder…**.

### All docs

**All docs** in the sidebar lists every page of the workspace.

| Control | Options |
|---|---|
| **Filter docs** | Text filter |
| **Date** | Any time, Edited today, Edited in the last 7 / 30 days, Created in the last 7 / 30 days |
| **Favourites**, **Not linked** | Favourites only; pages with no parent that nothing points to |
| **Page status**, **Tag**, **Collection**, **Folder** | Filter by each |
| **Group by** | No grouping, parent page, last edited, favourite, collection, tag |
| **Sort** | Last edited, Created, Title |
| **Display** | List, Grid |
| **Tag cloud** | Shows every tag above the list, larger when used more; a click opens the tag |

**Save as view** keeps the current filters under a name in the sidebar. Tick docs to act on several: **Favourite**,
**Unfavourite**, **Add to collection**, **Move to folder**, **Export** (a ZIP of Markdown) and **Move to Trash**.
The filters and display are kept per device.

## Version history

More → **Version history** opens the history of a page. Versions are saved automatically as you edit: at most one
every few minutes, and when you leave the page.

- The list shows versions by day with the device that made them; **Latest** and **Kept** are marked.
- Compare modes: **Changes in this version**, **Compared with now**, **Compared with another version** (pick it
  under **Compare with**) and **Line by line**, which shows each line with the version that first had it.
  **Previous change** and **Next change** step through, and **Show the Markdown** shows the raw text.
- **Name this version** with an optional note (**What changed**), then **Save name**.
- **Keep this version** keeps a version when older ones are thinned out; **Don't keep** undoes that.
- **Delete this version** and **Restore this version** each ask for a second click. Restoring keeps the text you
  had before as a version, so nothing is lost.
- On each device a page keeps at most 100 versions, none older than 90 days apart from the newest five; after 7
  days one version a day is kept.
- With a Trellis Sync server, versions are also uploaded (at most one every 30 minutes per page, the newest 20
  listed), so other devices can open them. They are encrypted when sync encryption is on.
- **Page history** in Settings → Choose how Trellis works → Features switches the history browser off or on. Versions are still saved while
  it is off.

## Comments on pages

Select text on a page and press the floating **Comment** button, or Ctrl+Alt+M. Write the comment (`@` mentions
someone, Ctrl+Enter sends). The commented text is highlighted. The **Comments** button in the tool row shows the
number of open threads and opens the panel with **Open** and **Resolved** tabs, where you can **Reply**, **Edit**,
**Delete**, **Resolve** and **Reopen**. If the commented text was changed or removed, the thread says so.

Comments sync with the page. **Comments on pages** in Settings → Choose how Trellis works → Features switches the comment tools off; comments
from others still sync and notify you.

## Suggested edits

More → **Suggest edits** opens the page's text in an editor of its own. What you change there is kept beside the
page as a proposal (**Save suggestions**); the page stays as it is. The page then shows a chip **Suggested edits:
*n***. The chip opens **Review suggested edits**: each change in place with removed and added words marked, and
**Accept** / **Reject** per change, **Accept all**, **Reject all** and **Keep suggesting**.

If the page was edited after the proposal was made, changes that no longer fit are left out and the review says
how many. Suggestions are not available on locked pages, slip-box notes and whiteboard pages. In a shared space
anyone who can edit the page can make, accept and reject them.

## Page verification and watching

More → **Verify this page…** marks a page as checked: **Checked by** (your name by default) and **Holds until** (a
date, or one of the day chips). The page then shows "Verified by *name* until *date*" under its title. After that
day the chip reads "Review due". **Remove the mark** clears it.

More → **Watch this page** or **Watch this page and its sub-pages** puts edits that arrive by sync, from your other
devices or other people, in Notifications. **Stop watching** ends it. Watching is set per device.

## Language versions

More → **Language versions…** sets the language of the page (**This page is in**) and adds versions (**Add a
version in** … **Add version**). Each version is a page of its own, made as a sub-page with a copy of the title and
text for you to translate. A page and its versions show a row of language buttons under the title. **Unlink**
detaches a version; the page stays.

## Presenting a page as slides

More → **Present** shows the page over the whole window, one slide at a time. A new slide starts at a divider
(`---`) and at each heading of the page's highest level (and at level 2 as well when the highest is level 1). The
first slide holds the title and whatever comes before the first break. Nothing is saved.

Keys: →, ↓, PageDown, Space and Enter go forward; ←, ↑, PageUp and Backspace go back; Home and End jump to the
first and last slide; F switches full screen where the browser has it; Esc closes the presentation.

## Sending, checking links, printing, export and import

| More menu entry | What it does |
|---|---|
| **Print or save as PDF** | Opens the print dialog with the page laid out for paper |
| **Send by e-mail** | Opens your own mail program with the title as subject and the text as message. A long page is cut and a notice says so. A page with a public link starts with that link. |
| **Check web links…** | **Check now** asks each web address in the page whether it answers. Your browser contacts each site. |
| **Export as Markdown**, **Export with sub-pages (.zip)** | Saves the page, or the page and its sub-pages, as Markdown files |
| **Export with sub-pages as HTML (.zip)** | One HTML file per page, in folders, each linking to its parent and its sub-pages. The files open in any browser and hold no script. Shown when the page has sub-pages. |
| **Do not allow sub-pages** / **Allow sub-pages** | Makes the page a leaf: a new page made under it lands beside it and pages cannot be moved into it. Move its sub-pages away first. |
| **Export…**, **Export as PNG** | Other formats and a picture of the page; see [import-export.md](import-export.md) |
| **Export as standalone HTML**, **Share and publish…** | See [sharing.md](sharing.md) |
| **Import Markdown or Notion here** | Imports files as sub-pages of this page |

**Import** in the Pages group, on the Pages list and in Settings → **Pages: import and export** takes Markdown or
text files and a Notion export (.zip); see [import-export.md](import-export.md).

## The Trash and restore

More → **Move to Trash**. If the page has sub-pages you are shown what goes with it first and confirm with **Move
all to the Trash**. A toast offers Undo.

The Trash has a **Pages** tab. Each row shows when the page was deleted, the days left before it is removed for
good (90 days unless you change "Keep trash for (days)" in Settings) and how many sub-pages went with it. **Restore** brings the page and those sub-pages back; **Delete**, then
**Confirm delete**, removes it permanently. A page opened from the Trash shows **This page is in the Trash.** with
**Restore**, and cannot be edited.

## Likes and editing one section

- **Like a page:** the heart in the page's header adds your name (Settings → your name; "You" without one) and
  shows how many people like the page; hover to see who. Select it again to take your like back. In a shared space
  two likes made at the same moment on different devices can end up as one.
- **Edit one section as Markdown:** open the block menu of a heading (the grip beside it) and select
  "Edit section as Markdown". The dialog holds the heading and everything up to the next heading of the same or a
  higher level. "Save" puts the text back in that place. If the page changed while the dialog was open, nothing is
  saved and a notice says so; copy your text, close the dialog and open it again.
