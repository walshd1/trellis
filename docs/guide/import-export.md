# Import, export and backups

This chapter covers how to bring tasks, projects and pages into Trellis from other tools, how to take them out again
as files, and how backups and restores work. Keeping several devices in step is a different job: see
[sync-and-devices.md](sync-and-devices.md). Putting a page on the web is in [sharing.md](sharing.md).

Almost everything here is in **Settings → Data**. Two of its sections, **More importers** and **Export formats**,
belong to the feature **Importers and export formats** (Settings → Choose how Trellis works → Features, on by
default). With that switch off the two sections are hidden; backups and restores keep working.

## Formats at a glance

### What Trellis reads

| From | File | Becomes | Where |
|---|---|---|---|
| Trellis | JSON backup, or the export ZIP | Everything | Settings → Data → **Restore from backup** / **Restore from ZIP** |
| Todoist | Backup ZIP, or one "Export as CSV" file per project | Tasks, projects | Settings → Data → Import and export → **Todoist CSV or ZIP** |
| TickTick | Backup CSV or ZIP | Tasks, projects | Import and export → **TickTick CSV or ZIP** |
| Mindwtr | CSV | Tasks, projects | Import and export → **Mindwtr CSV** |
| DGT GTD | JSON or ZIP | Tasks, projects | Import and export → **DGT GTD (JSON or ZIP)** |
| Any spreadsheet | CSV, TSV | Tasks | Import and export → **Other CSV…** |
| Jira, Linear, Asana | CSV or JSON export | One project with workflow states | Import and export → **Jira, Linear or Asana** |
| Vikunja | Export ZIP or its `data.json` | Tasks, projects | More importers → **Vikunja export (ZIP or JSON)** |
| Trello | Board JSON, or sign in | Tasks, one project per board | More importers → **Trello board (JSON)**; Import by signing in |
| Microsoft To Do | JSON of your lists, or sign in | Tasks, projects | More importers → **Microsoft To Do (JSON)**; Import by signing in |
| Outlook Tasks | CSV from classic Outlook for Windows | Tasks in one project | More importers → **Outlook Tasks (CSV)** |
| ClickUp | CSV export of a List, Folder or Space | Tasks, projects | More importers → **ClickUp export (CSV)** |
| WeKan | Board JSON | Tasks, projects | More importers → **WeKan board (JSON)** |
| Planka | Board JSON, or read from your Planka server | Tasks, projects | More importers → **Planka board (JSON)** |
| Apple Reminders | `.ics` (VTODO) or CSV | Tasks, a project per list | More importers → **Reminders (.ics or CSV)** |
| Taskwarrior | Output of `task export` | Tasks, projects | More importers → **Taskwarrior export (JSON)** |
| TaskPaper, OmniFocus, Taskmator | TaskPaper text | Tasks, projects | More importers → **TaskPaper file** |
| Obsidian | Vault folder, vault ZIP or notes | Tasks (checkboxes, TaskNotes) | More importers → **Vault folder** / **Vault ZIP or notes** |
| OpenProject | Work packages CSV | Tasks | Settings → Integrations → OpenProject → **Import CSV** |
| OmniFocus | CSV, Omni Automation JSON, or a ZIP of either | Tasks, projects, areas | Settings → Integrations → OmniFocus → **Import CSV, JSON or ZIP** |
| OmniPlan | CSV | Tasks with subtasks | Settings → Integrations → OmniPlan → **Import CSV** |
| Markdown, text | `.md`, `.markdown`, `.txt` | Pages | Import pages |
| Notion | Export ZIP ("Markdown & CSV") | Pages; databases become projects | Import pages |
| Web page | `.html`, `.htm` | A page | Import pages |
| Word | `.docx` | A page | Import pages |
| OpenDocument | `.odt` | A page | Import pages |
| Obsidian | Vault ZIP | Pages with links | Import pages |
| Evernote | `.enex` | Pages | Import pages; Settings → Data → **Evernote, Google Keep, Confluence** |
| Google Keep | Takeout ZIP, or its `.json` files | Pages | Settings → Data → **Evernote, Google Keep, Confluence** |
| Confluence | HTML export of a space (ZIP) | A page tree | Settings → Data → **Evernote, Google Keep, Confluence** |
| Bear | Backup, TextBundle, TextPack, Markdown | Pages | Settings → Data → **Bear** |
| OneNote | `.mht`, `.docx`, `.html` | Pages | Settings → Data → **OneNote** |
| JSON Canvas | `.canvas` | A whiteboard page | Import pages |
| CSV as objects | `.csv`, `.tsv` | Objects in a new collection | Settings → Data → **CSV** |
| Calendar | `.ics` | Read-only calendar events | Settings → Calendar → **Import .ics file** |
| Settings | Trellis settings file | Your preferences | Settings → Data → **Import settings** |

### What Trellis writes

| What | Format | Where |
|---|---|---|
| Everything | JSON backup | Settings → Data → **Export backup (JSON)** |
| Everything with attached files | ZIP | Settings → Data → Export everything (ZIP) → **Export ZIP** |
| The open workspace | Markdown files in a ZIP | Settings → Data → Bear, OneNote, CSV, export and clipper → **Export (ZIP)** |
| Tasks | Mindwtr CSV | Settings → Data → Import and export → **Export Mindwtr CSV** |
| Tasks | TaskPaper | Export formats → **Export TaskPaper** |
| Tasks | Printable HTML | Export formats → **Export HTML (printable)** |
| Tasks | Todoist CSV, one file per project, in a ZIP | Export formats → **Export Todoist CSV (ZIP, one file per project)** |
| One project | Todoist template CSV | Export formats → **Export as Todoist template (CSV)** |
| Tasks | Spreadsheet (.ods, .xlsx) | Export formats → **Tasks as a spreadsheet…** |
| Tasks | TaskNotes Markdown in a ZIP | Settings → Data → Export as TaskNotes → **Export as TaskNotes (ZIP)** |
| Tasks | OpenProject CSV | Settings → Integrations → OpenProject → **Export all as CSV** |
| A page | Markdown | The page's More menu → **Export as Markdown**, **Copy as Markdown** |
| A page with sub-pages | ZIP of Markdown | More menu → **Export with sub-pages (.zip)** |
| A page | PDF | More menu → **Export as PDF**, **Print or save as PDF** |
| A page | Standalone HTML | More menu → **Export as standalone HTML** |
| A page | PNG | More menu → **Export as PNG** |
| A page, task, project or view | .odt, .docx, .odp, .ods, .xlsx | **Export…** |
| A whiteboard | JSON Canvas | The board's Export menu → **Board as JSON Canvas** |
| Settings | Trellis settings file | Settings → Data → **Export settings** |

## How importing tasks works

Every task importer follows the same steps.

1. Choose the file. Trellis saves a recovery snapshot first.
2. A preview opens: counts of new tasks, projects, sections, subtasks and checklist items, a **How fields map**
   table, any warnings, and the first tasks. Nothing is added yet.
3. Press the **Import** button. A dialog then shows what was added.
4. If it looks wrong, press **Undo import**. The last import can also be undone from Settings → Data → More importers.

Good to know:

- Trellis remembers where each imported task came from. Importing the same file again does not add copies. Under
  **Tasks imported before** choose **Skip them** or **Update them from the file**.
- A task you moved to the Trash stays there when you import again.
- Tasks already imported into another workspace are skipped, and the preview names that workspace.
- ZIP files are unpacked on your device. Nothing is uploaded.
- If the page closes during a long import, Trellis asks next time whether to **Keep it** or **Undo the import**.

## Importing from other task managers

### Todoist, TickTick, Mindwtr and DGT GTD

Settings → Data → **Import and export**.

- **Todoist CSV or ZIP**: a backup ZIP, or one or more "Export as CSV" files (one per project). The file name gives
  the project name. Repeating dates written in words are read where Trellis understands them; the preview warns
  about dates it could not read.
- **TickTick CSV or ZIP**: folders become areas, lists become projects and columns become sections. Checklists,
  repeats, reminders and priorities come across.
- **Mindwtr CSV**: importing again matches tasks by their id.
- **DGT GTD (JSON or ZIP)**: folders become areas; projects, checklists, contexts, tags, statuses, dates and repeats
  come across.

### Any CSV file

**Other CSV…** opens a mapping step. Trellis guesses the delimiter (comma, semicolon, tab or bar), the header row
and the date order (day first, month first or year first), and suggests a field for each column. You can map a
column to title, description, due, start, end, priority, labels, project, reminder, assignee or done, or ignore it.
You can skip lines above the header. Id, e-mail and "created" or "modified" columns are never mapped by themselves.

### Jira, Linear or Asana

The **Jira, Linear or Asana** card takes a CSV or JSON export and makes one project with workflow states. Before
anything is added you map source statuses to states, priorities to priority, labels (keep, rename or drop) and
users to people. Parent items become sub-items.

### More importers

Settings → Data → **More importers**.

| Source | What comes across |
|---|---|
| Vikunja | Projects, buckets, labels, repeats, reminders and subtasks. |
| Trello | Lists become sections; checklists stay checklists. |
| Microsoft To Do (JSON) | Important becomes starred; steps become checklist items. |
| Outlook Tasks (CSV) | Everything goes into one project named after the file. English or Chinese column names. Files over 20 MB or 50,000 rows are refused. |
| ClickUp | Each list becomes a project and each status a section; due and start dates, priorities, tags, the first assignee, estimates and subtasks. |
| WeKan | A board exported as JSON. |
| Planka | Cards in closed lists are imported as completed; the trash list is skipped. |
| Apple Reminders | Each list becomes a project; flags, priorities, alarms, repeats and subtasks. |
| Taskwarrior | Projects, tags, dates, dependencies (as "Blocked by" links), annotations (as comments), repeats and UDAs (as project properties). Deleted tasks go to the Trash. Importing again updates tasks by UUID. |
| TaskPaper | Projects end with ":", tasks start with "- "; `@due()`, `@defer()`, `@flagged` and `@tags()` are read. |
| Obsidian | Markdown checkboxes with their #tags, Tasks-plugin dates and nesting, or TaskNotes files. Each task gets an Open in Obsidian link. |

For Obsidian you choose where tasks go (**A project per note**, **A project per folder** or **The Inbox**) and can
limit the import with **Only checkboxes tagged**. To keep a vault in step instead of importing it once, see
"Obsidian vault" in [integrations.md](integrations.md).

**Import from a Planka server** reads boards straight from your server with an API key, or a user name and
password. The address and key are used once and not stored. It does not work on the claude.ai page, which cannot
reach other sites.

### Import by signing in: Trello and Microsoft To Do

Settings → Data → **Import by signing in: Trello and Microsoft To Do**. Instead of an export file you sign in and
pick what to import. You get the same preview and the same undo. Tokens stay on this device.

- **Trello** needs your Trello API key. Press **Sign in with Trello**, then **Load boards**, pick a board and press
  **Preview import**.
- **Microsoft To Do** uses the Microsoft account from Settings → Integrations. Press **Preview import of my lists**.

This needs the Trellis apps or the installed web app; the claude.ai page cannot reach those services.

### OpenProject, OmniFocus and OmniPlan

Settings → Integrations → **Integrations (Jira, OpenProject, Omni apps)**, also behind **Import & export** on the
Jira screen. This belongs to the feature **Jira and Omni apps** (on by default).

- **OpenProject**: import work packages from a CSV file; importing the same file again updates those tasks. An
  optional OpenProject address turns ids into links.
- **OmniFocus**: folders become areas, tags become contexts, and flagged actions become starred and high priority.
  UTF-8 and UTF-16 files are read.
- **OmniPlan**: the outline becomes subtasks, effort becomes the time estimate and tasks at 100% are marked done.

## Importing pages and notes

### Import pages

Open it from Settings → Data → **Pages: import and export**, from the **Import** button on the Pages screen, or
from **Import Markdown or Notion here** in a page's More menu (the new pages then go under that page). Press
**Choose files**; you can pick several.

| File | Result |
|---|---|
| Markdown or text | One page per file. A leading `#` heading becomes the title. |
| Notion export ZIP | The page tree and the links between pages are kept. Databases become projects. Images next to the Markdown files are put into the pages. |
| HTML | Cleaned first (scripts, forms, frames and styles are removed), then turned into blocks. The title comes from the page title or first heading. |
| Word (.docx) | Headings, paragraphs with bold, italic, underline, strike-through and links, bulleted and numbered lists with levels, tables and pictures. |
| OpenDocument (.odt) | Headings, paragraphs, lists, tables, inline styles, links and pictures. |
| Obsidian vault ZIP | Folders become parent pages and notes become pages. `[[Note]]` links become page links, embedded images become images, and front matter keeps its title and tags. |
| Evernote (.enex) | Each note becomes a page under a page named after the file. |
| JSON Canvas (.canvas) | A new whiteboard page. |

Large imported pictures (over 400 KB) are shrunk to at most 1,600 pixels.

### Evernote, Google Keep and Confluence

Settings → Data → **Bear, OneNote, CSV, export and clipper** → **Evernote, Google Keep, Confluence**.

These three importers were written from the published descriptions of the export formats and have not been checked
against a real export of every version of those products. Look through the result after importing, and keep the
export file until you are satisfied.

- **Evernote**: pictures stay in the note, to-do boxes become to-dos, tags become page tags and the source address
  becomes a link. Other attachments are named but not kept. Encrypted text is replaced by a notice.
- **Google Keep**: each note becomes a page under "Google Keep" with its text, list (as to-dos), links and pictures.
  Labels become page tags. Archived notes are archived; trashed notes are skipped.
- **Confluence**: the page tree is rebuilt, pictures come from the archive, and links between the pages become page
  links. Other attachments, comments and page history are not imported.

### Bear and OneNote

In the same section:

- **Bear**: a backup, a TextBundle or TextPack, or plain Markdown. Notes go under a "Bear" page. Tags become page
  tags, and a note is filed under its first tag (nested tags make nested pages). Pictures come along. Trashed notes
  are skipped.
- **OneNote**: a page or section saved as a Single File Web Page (`.mht`) or as Word (`.docx`).

### CSV as a collection

The **CSV** button in the same section turns each row into an object in a new collection with a grid view. In the
dialog you set the **Delimiter**, the object type, the collection name, **Header row** and **Transpose (rows ↔
columns)**, choose the title column, and check the type Trellis guessed for each other column (number, date,
checkbox, URL, e-mail, select, multi-select or text). At most 5,000 rows are read.

Good to know:

- Remote pictures in imported or clipped pages are not loaded until you click them.
- The web clipper (**Clip to Trellis**) in the same section saves a web page as a page; it is described in
  [integrations.md](integrations.md).
- A slip box has its own importer and exporter ([slip-box.md](slip-box.md)).

## Exporting tasks

Settings → Data → **Export formats**:

- **Include completed tasks** adds done tasks to the TaskPaper and HTML exports. Otherwise only open tasks are
  exported.
- **Only the open workspace (otherwise every workspace)** appears when you have more than one workspace.
- **Export TaskPaper**: checklist items become nested items and subtasks nest under their parent.
- **Export HTML (printable)**: one page laid out as areas, projects, sections and tasks with their subtasks and
  checklists.
- **Export Todoist CSV (ZIP, one file per project)** and **Export as Todoist template (CSV)** for one project.
  Todoist reads these with "Import from template". Templates leave out dates and assignees.
- **Tasks as a spreadsheet…**: every task, a sheet per project plus one for tasks without a project.

Elsewhere in Settings → Data: **Export Mindwtr CSV** (Import and export) and **Export as TaskNotes (ZIP)**, one
Markdown file per task with status, priority, dates, contexts, tags and project in its front matter.

Where a page cannot download files, Trellis shows the export as text to copy and names the file to save it as.

## Exporting pages

Open a page's **More** menu.

| Command | Result |
|---|---|
| **Export as Markdown** | One `.md` file. |
| **Copy as Markdown** | The page on the clipboard. |
| **Export with sub-pages (.zip)** | The page and its sub-pages. Shown when the page has sub-pages. |
| **Export with sub-pages as HTML (.zip)** | The same pages as standalone HTML files that link to each other. |
| **Export as PDF** | A PDF made on your device, with an embedded font, images and table lines. |
| **Print or save as PDF** | The browser's print dialog with the app's menus hidden. |
| **Export as standalone HTML** | One self-contained HTML file. |
| **Export as PNG** | A picture of the page at double resolution. |
| **Export…** | OpenDocument Text (.odt), Word (.docx) or OpenDocument Presentation (.odp, one slide per heading or outline item). |

If a page has characters the PDF writer cannot draw, Trellis says so and opens the print dialog instead; choose
"Save as PDF" there.

## Office documents

**Export…** is offered in several places and belongs to the feature **Office documents** (on by default):

- A page's More menu and a task's full page: .odt and .docx; pages also as .odp.
- A project's menu and the toolbar of a database view: .ods and .xlsx, one sheet per view with the columns, filters
  and sorting you see. Projects also export as a document (sections and tasks) and as a presentation (one slide per
  section).
- A note's citations panel: **OpenDocument with citations**.

When LibreOffice is available, the dialog also offers **PDF via LibreOffice**, **Word via LibreOffice** and
**PowerPoint via LibreOffice**. That needs the desktop app with LibreOffice installed on the computer, or a
Trellis Sync server set up for conversion ([../native.md](../native.md), [../OPERATIONS.md](../OPERATIONS.md)).

Good to know: pictures stored in the page and attached files are put into the document. Web pictures are linked,
never downloaded.

## Whole-workspace Markdown export

Settings → Data → Bear, OneNote, CSV, export and clipper → **Export (ZIP)** writes the open workspace as Markdown:
one file per page, task, project and object, in a folder per type. Each file starts with front matter (id, type,
title, dates, tags, status and every property value). Links between items become relative links, and pictures and
attached files are written to a `files` folder. This export is for reading and for other tools; use a backup to
restore Trellis.

## Backup and restore

### Backup file (JSON)

Settings → Data → **Export backup (JSON)** saves one file with every workspace: tasks, projects, areas, settings
and pages (slip-box notes and whiteboards are pages). Shared spaces are included only when you chose that.

**Restore from backup** checks the file first and shows how many tasks, projects, areas, pages and notes it holds.
Then choose:

- **Replace my data**: everything on this device is swapped for the backup.
- **Merge**: adds what is missing and keeps the newer copy of anything that is in both.

Either way a recovery snapshot is taken first and **Undo restore** puts your previous data back. Restored items
count as your newest change, so a delete made on another device after the backup does not remove them again at the
next sync.

### Export everything (ZIP)

Settings → Data → **Export everything (ZIP)** → **Export ZIP** saves the same backup together with every attached
file, including large files kept on this device. Files that live on another device cannot be included; the result
line counts them and the ZIP's `manifest.json` lists them. **Restore from ZIP** puts the large files back on this
device and then opens the usual Replace or Merge screen.

### Automatic backups

Settings → Data → **Automatic backups**. On by default: a full copy is saved on this device **Daily** and the
newest 7 are kept.

| Setting | Choices |
|---|---|
| **Back up automatically** | On or off |
| **How often** | Every hour, Every 6 hours, Daily, Weekly |
| **Keep** | 3, 5, 7, 14 or 30 backups |
| **Also save copies to a folder…** | A folder on your computer; needs a browser that can open folders |

Each backup in the list has **Restore**, **Download** and **Delete backup**; **Back up now** makes one at once. A
downloaded backup is an ordinary backup file for **Restore from backup** on any device. Restoring from the list
asks you to confirm and offers Undo.

### Recovery snapshots

Settings → Data → **Recovery snapshots**. Trellis saves a snapshot of your lists on this device before every
import, restore, bulk delete and archive clean-up, and keeps the last 5. Restoring one first saves the current
state, so you can go back again. **Take a snapshot now** makes one by hand.

### Settings file

Settings → Data → **Settings file**. **Export settings** saves your preferences as a JSON file; **Import settings**
shows which settings would change (now and after) and applies nothing until you press **Apply**, with one Undo. The
file holds no tasks, notes, passwords or keys. Details: [../settings-file.md](../settings-file.md).

Good to know:

- Automatic backups and snapshots stay on the device that made them. They do not replace a backup file kept
  somewhere else.
- If the browser blocks local databases, automatic backups last only until the page is closed, and the section
  says so.
- AI keys, sync passwords and other secrets are never part of a backup or settings file. See
  [privacy-and-security.md](privacy-and-security.md).
- The keyboard shortcut map has its own export and import in Settings → Keyboard → **Shortcut map file**.

## Files and attachments

- **Files** in the sidebar (or "Library: files" in the command palette) lists every file attached to a task,
  project or page. You can search file names, open a preview (pictures, PDF, audio, video and text), see what uses
  a file, and add tags. Deleting a file that is still used warns you first.
- Files up to 5 MB are kept inside the task and sync with it. Bigger files stay on the device where you attached
  them, up to the limit in Settings → Data → **Large attachments** (**Largest file kept on this device (MB)**);
  other devices show where the file is.
- **Clean up attachments** in Settings → Data → Recovery snapshots removes attachment files nothing uses any more.

Attaching files to tasks is described in [tasks.md](tasks.md).
