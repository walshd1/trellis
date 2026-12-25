# Projects, areas and objects

This chapter covers how Trellis organises work above the single task: projects and areas, sections, the views of a
project page (list, Kanban, table, Gantt, calendar, gallery, feed, form, chart), custom properties, project comments
and bookmarks, templates, milestones and workspaces. It ends with the object model: types, the Library and the graph
of all objects. Tasks are in [tasks.md](tasks.md); work items, cycles, modules, dashboards and releases are in
[team-planning.md](team-planning.md); pages are in [pages.md](pages.md).

## Projects and the Projects page

A project is an outcome that takes more than one step. Each has its own page and a row on the Projects page.

To create a project, choose **New project** on the Projects page, or the **+** button beside an area name there. The
dialog asks for:

| Field | What it does |
|---|---|
| Name | The project's name (up to 250 characters). |
| Parent project | Makes this a sub-project of another project. "None (top level)" keeps it at the top. |
| Area | The area the project belongs to. "+ New area…" creates one on the spot. |
| Colour | A colour from the palette, or **Area** to follow the area's colour from then on. |
| Identifier | Up to 10 capital letters or digits, for example `MOVE`. Tasks are then numbered `MOVE-1`, `MOVE-2`. |
| Status | Active, Waiting or Someday. |
| Flow | Which tasks count as available (see "Flow" below). |
| Start, Due, Review on | The project's own dates. Start and Due place it on the Timeline. |
| Tags | Comma-separated tags for the project itself. |
| Support notes | Planning notes and reference material, written in Markdown and shown under the title. |
| Favourite | Shows the project at the top of the sidebar. |

The same dialog has **From template…** to start from a saved template (see "Project templates").

The Projects page lists every project grouped by area, with its progress bar, done and total counts, next action, due
date, review date and tags. From there you can:

- switch between **Active**, **Waiting**, **Someday** and **Archived** with the buttons at the top (each shows a count);
- type in **Search projects** to filter the rows by name, tag or next action;
- pick a tag under **Tags** to show only projects with that tag;
- drag a row by its handle to reorder projects inside an area (not in the Archived list);
- star up to five projects as priority projects with the star button on the row;
- fold an area with the arrow beside its name;
- open the row menu (the ⋯ button, or right-click) for Open, Edit project…, Add a task, star, favourite, Complete
  project, Archive, Duplicate, Convert to section… and Move to Trash.

An active project with no available next action shows **No next action** on its row and as a chip on its page.

Good to know:

- An identifier must be unique. Trellis tells you which project already uses it, including a project in the Trash.
- **Single-action list** in the project dialog marks a holder for loose tasks: it is never reported as stalled.
- A task's Project picker has **New project…**, and a task can become a project; see [tasks.md](tasks.md).

## Areas

Areas group projects by the part of your life or work they belong to, such as Work or Health.

- **New area** on the Projects page creates one (name and colour). The area chip on a project page opens **Edit area**.
- In the area dialog, **Inside** puts the area inside another area, to any depth. Nested areas are indented in the
  sidebar and on the Projects page, and a folder with folders inside can be folded.
- Click an area's name in the sidebar to open its area page: the area's own to-dos (tasks filed under the area
  without a project), its projects with their open-task counts, and its pages. The quick-add box there adds a to-do
  to the area. **New page here** creates a page in the area.
- **Duplicate area** on the area page makes a copy to start a similar area. Drag an area in the sidebar to reorder.
- Each area in the sidebar has a filter button that cycles through selected, excluded and off. In Settings you can
  swap the per-area buttons for one switcher at the bottom of the sidebar ("Area filter style (this device)").

**Delete area** asks you to confirm and never deletes projects: they are kept under **No area**. Areas nested inside
a deleted area move up one level.

## Sub-projects and the sidebar

A sub-project is a project with a parent project.

- Choose **Create sub-project** in the project's More menu, or set **Parent project** in the project dialog.
- In the sidebar, drag a project onto the top or bottom edge of another to reorder, or onto its middle (or hold Alt,
  or hover until "Hold to make a sub-project" appears) to nest it. A project cannot go inside itself or one of its
  own sub-projects.
- **Hide from sidebar** on the project page keeps a project off the sidebar without archiving it. It stays on the
  Projects page and in search. **Show in sidebar** brings it back.
- On a focused sidebar project, Shift+F10 or the context-menu key opens its menu and Delete starts deleting it.

## Project status and lifecycle

| Status | Meaning |
|---|---|
| Active | Work in progress. Listed first in project pickers. |
| Waiting | Parked until something outside happens. |
| Someday | Not committed to yet. |
| Archived | Read-only until you unarchive it. Sub-projects are archived with it. |
| Completed, Cancelled | Finished, or dropped together with its open tasks. Both are shown under Archived. |

Change Active, Waiting and Someday in **Edit**. The rest are in the project's More menu (the ⋯ button):

- **Complete project** asks what should happen to the open tasks: **Mark them done**, **Move them to the Inbox** or
  **Move them to a project**. A summary follows with the number of tasks done, the time tracked and the days since
  the project started, and a **Reactivate project** button.
- **Cancel project** cancels the project and its open tasks.
- **Reactivate** reopens a completed or cancelled project and the tasks it closed.
- **Archive** makes the project and its sub-projects read-only. **Unarchive** reverses it; a sub-project cannot be
  unarchived while its parent is archived.
- **Duplicate** copies the project as "Name (Copy)" with its views, columns, sections and tasks. The copied tasks
  start again: dates, progress, comments and checklist ticks are cleared. Sub-projects are copied too.
- **Convert to section…** moves the project's tasks into a new section of another project and puts the emptied
  project in the Trash. Only a project without sub-projects and sections can be converted.
- **Delete** moves the project and its sub-projects to the Trash. If the project has tasks, Trellis asks whether to
  **Keep the tasks, without a project** or **Move the tasks to Trash too**. The setting "When a project is deleted"
  can fix the answer. Restoring the project from the Trash brings the tasks back.

Settings → General → **Completing projects** has "New projects complete when their last action is done". Each
project can change this in its dialog with **Complete when completing the last action**.

## The project page

The header shows the name, identifier, a progress bar ("3 of 8 done"), chips for the area, parent project, status,
open count and percentage done, tags, review date, due date and priority star, and the support notes. Clicking a tag
chip opens the Projects page filtered to that tag.

The header buttons are **Edit** (the project dialog), **Comments**, **Bookmarks**, **Hide from sidebar**,
**Project settings** (Milestones are there; the rest is in [team-planning.md](team-planning.md)), **All projects**
and the More menu (⋯) with Complete, Cancel, Archive, the cover, Manage views, Create sub-project, Duplicate,
Export…, Convert to section…, Save as template, star, favourite and Delete.

**Add cover…** in the More menu puts a banner across the top of the project: a colour, a gradient or an uploaded
image. **Reposition** sets the vertical position of an image. The cover syncs with the project.

### Flow

The **Flow** setting, in the project dialog and the list view's toolbar, decides which tasks are available:

| Flow | Effect |
|---|---|
| Parallel | Every open task is available. |
| Sequential across sections | Only the first open task of the whole project is available; later ones are dimmed. |
| Sequential within sections | The first open task of each section is available. |
| Per section | Each section has its own Parallel or Sequential switch on its heading. |

## Sections and headings

Sections (also called headings) split a project's list.

- Type in **+ Add section** at the bottom of the list view. Alt+Shift+N adds a heading from the keyboard, above the
  highlighted task or at the end of the project.
- Each section heading has buttons to add a task, move the section up or down, add section notes, rename and delete.
  You can also drag a section by its handle. Deleting a section keeps its tasks, which move to **No section**.
- **Archive heading** completes the section's open tasks and moves the heading and its tasks to History. Archived
  sections are listed at the bottom of the project as "Archived sections", each with **Unarchive**.
- **Convert to project** turns a heading and its tasks into a project of their own.
- Drag tasks between sections in the list view while the sort is Manual.
- **Columns** in the list toolbar lays the sections out side by side on this device. Alt+← and Alt+→ move a focused
  card to the previous or next section.

## Views of a project

A project page has tabs, one per view. A new project starts with **List**, **Gantt**, **Table** and **Kanban**.
Choose **Views** at the end of the tab bar (or **Manage views** in the More menu) to add, rename, reorder, duplicate
or delete views. A project always keeps at least one view.

Each view can have its own filter, written in the filter language described in
[views-and-search.md](views-and-search.md), for example `done = false` or `priority >= 3 && done = false`. A filter
with a mistake shows the problem under the field and as a banner on the view. Property values can be used in a
filter as `prop.Name`, for example `prop.Budget > 100` or `prop.Stage = empty`.

Saved filters (see [views-and-search.md](views-and-search.md)) have the same view tabs, so one filter across all
projects can also be shown as a list, board, table or Gantt.

Besides those four, the view types are **Calendar**, **Gallery**, **Feed**, **Form** and **Chart**. Archived projects
show their views read-only.

### List

- **Sort:** Manual, Title, Due date, Start date, End date, Priority, % done, Created or Updated, each in either
  direction. Dragging to reorder works in Manual order.
- **Group by** replaces the sections with groups by status, priority, tags, contexts, assignee, done, due, start or
  any property that can be grouped. "Sections" switches back.
- Reference items of the project are listed under **References**, together with reference items elsewhere that share
  one of the project's tags.

### Kanban

- A new board has the columns **To-Do**, **Doing** and **Done**. Type in **+ Add a column** to add one and
  **+ Add a card** to add a task to a column. Drag cards between columns.
- The column menu (⋯) has: **WIP limit**, Rename, **Mark as done column**, **Make default column**, Collapse, Move
  left, Move right, **Column colour** and Delete. A full column refuses more cards. Cards moved into the done column
  are completed, and moving one out reopens it. New tasks land in the default column. Deleting a column moves its
  tasks to the default column; the last column cannot be deleted.
- **Columns: Status / Sections** above a project board switches the columns to the project's sections. Moving a card
  then changes its section.
- **Group by** builds the board from a field or property instead of the manual columns: dragging a card changes that
  value. "Board columns" switches back.
- **Filter-based buckets** in the column menu fills every column from its own filter ("Bucket filter"). Cards cannot
  be dragged on such a board. **Manual buckets (drag cards)** switches back.
- **Card properties** chooses what each card shows (the standard chips, or your pick of fields and properties) and
  the **Card cover**: the task's own cover, its first image attachment, or a Files & media property.

### Table

- **Columns** ticks which columns are shown, moves them left or right and switches **Wrap text** per column. You can
  also drag a column header to move it and drag its right edge to resize it.
- Click a header to sort. Shift-click (or Ctrl/Cmd-click) adds a second sort. **Clear sort** removes it.
- Edit in place: arrow keys move between cells, Enter or F2 edits, Space toggles a checkbox, Delete clears a value,
  and typing starts an edit. In the editor, Enter and Tab save and move on, Escape cancels. Ctrl/Cmd+Enter opens the
  task.
- **Group by** groups the rows; groups can be folded.
- The bottom row has a **Calculate** menu per column: Count, Empty, Not empty, Percent empty, Percent not empty, and
  by column kind Sum, Average, Median, Min, Max, Checked, Unchecked, Percent checked, Earliest and Latest.
- Tick rows with the checkboxes at the left to select them for bulk edits.
- The **+** at the end of the header row adds a property. **Export CSV**, **Export XLSX** and **Export…** save the
  view as shown; see [import-export.md](import-export.md).

### Gantt

- Bars run from a task's start to its end or due date. Drag a bar to move it by whole days, drag its ends to
  resize it, and double-click it to open the task. Dependency arrows are drawn between related tasks, and a
  dependency whose dates clash is marked "Date conflict".
- The toolbar has **From** and **To** dates, a **Day / Week / Month** zoom kept with the view, and **Show tasks
  without dates**.
- **+ Add a task starting today** adds a dated task.
- Keyboard: Tab to a bar, ← and → move it a day, Shift+→ and Shift+← extend the end or the start, Ctrl/Cmd+← and
  Ctrl/Cmd+→ shrink it from the end or the start.

### Calendar

Add it with the **Calendar** button in the project's filter bar, or as a view type under Views. It shows a month
grid with previous, next and **Today** buttons. Drag a task to a day to plan it, or onto **No date** to clear its
planned date. **Date property** chooses which date places a task (Automatic uses due, planned or start; you can
also pick a Date or Date range property), and **Hide weekends** drops Saturday and Sunday.

### Gallery, feed, form and chart

- **Gallery** shows cards in a grid, with the same **Card properties** and cover choices as a board.
- **Feed** lists tasks as posts, newest first, with an excerpt of the notes, the properties and the comment count.
  "Share an update or add a task" posts a new task with optional details.
- **Form** asks for a task name and the questions you pick in **Edit form** (form title, description, and any of
  Notes, Due, Priority, Tags, Assignee and the project's properties). **Submit** adds a task to the project and
  offers **Submit another response**. In the editor's **Logic** block a question can be shown only when an earlier
  answer matches. A form belongs to one project and is filled in inside Trellis.
- **Chart** draws a **Bar**, **Pie** or **Line** chart. **By** picks the grouping and **Value** picks Count, or the
  Sum or Average of a number column. A pie shows the eight largest groups and sums the rest as Other. **Show as a
  table** lists the same figures.

## Custom properties

Properties add your own fields to every task of a project. Open **Properties** in a view's toolbar (or the **+** at
the end of a table header). In the dialog you can add a property, rename it, give it an emoji icon, change its type,
reorder, duplicate and delete it. Changing a type converts the values that fit and tells you how many were kept.
Deleting a property deletes its values.

| Type | Holds |
|---|---|
| Text | Free text. |
| Number | A number, shown as a plain number, with a thousands separator, as a percentage or as a currency, with a set number of decimal places. |
| Select, Multi-select | One or several options. Options have a name and one of nine colours and can be reordered. |
| Date, Date range | A day (optionally with a time), or a start and an end. |
| Checkbox | Ticked or not. |
| URL, Email, Phone | A link, an address or a number. |
| Checklist | A list of items. |
| Person | A name from your people list; in a shared space, a member. |
| Relation | Links to other tasks, in any project or one chosen project. |
| Object | Links to objects, optionally limited to certain types. |
| Files & media | Links to files, or the task's own attachments. |
| Rollup | A calculation over the tasks linked by a Relation: Count rows, Count values, Sum, Average, Median, Min, Max, Percent checked or Show values. |
| Formula | A value worked out from other fields of the same task. |
| Rating | One to five stars. |
| Progress bar | A number shown as a bar. |
| Auto-number | The task's number in the project. Read-only. |
| Button | A button on each row: Mark done, Due today, Start today, Assign to me, Duplicate or Open. |
| Duration | A length of time. |
| Created time, Last edited time, Created by, Last edited by | Filled in by Trellis. Read-only. |

A formula reads a value as `{Property name}` and can use `+ - * /`, brackets, `&` to join text, comparisons,
`and`, `or`, `not`, and the functions `if`, `round`, `floor`, `ceil`, `abs`, `min`, `max`, `sum`, `len`, `lower`,
`upper`, `empty`, `days(start, end)` and `today()`. A missing value or a division by zero gives an empty result.

A task's property values are edited in the table, and in the **Properties** section of the task's details. A
Rollup needs a Relation property first, and "Assign to me" on a Button needs your name set in Settings. More
property types can appear when AI features are set up; see [ai.md](ai.md).

## Comments and bookmarks

- **Comments** on the project page holds notes for the whole project: decisions, links, status updates. Write a
  comment and choose **Add comment**. Deleting a comment can be undone from the notice.
- **Bookmarks** shows a bar of links above the project's tasks. Add a web address (`https://…`) or an email link
  (`mailto:…`) with an optional title, and reorder or remove bookmarks while the bar is open for editing.
- **Add file or command** adds a bookmark to a file, a folder or a command. These open only in the Trellis desktop
  app, and only after you confirm the exact target on that device; Trellis asks again if the target changes.

## Project templates

- **Save as template** in the project's More menu stores the project with its sections, tasks, subtasks and dates.
- Use a template from the **Templates** page, from **From template…** in the New project dialog, or with
  `/template:Name` in quick add.
- When you use a template you choose a project name and, optionally, a date to schedule from. Every date moves by
  the same number of days, so the gaps between them stay as saved.
- The **Template gallery** offers ready-made projects that you can use as they are or copy into your templates. It
  can be switched off in Settings → Choose how Trellis works → Features → Template gallery.

Task templates are described in [tasks.md](tasks.md).

## Milestones

Milestones are dated markers inside a project. Open **Project settings** on the project page, find **Milestones**,
type a name and a date under **+ Add a milestone** and choose **Add**. Then give a task a milestone in the
**Milestone** field of its details; the field appears once the project has milestones.

Each milestone shows its own progress ("2 of 5 done") and is marked late when its date has passed. The Gantt view
and the Timeline draw each dated milestone as a diamond on the project's row.

## Timeline and activity

**Timeline** in the sidebar shows projects across time, grouped by area, with their dated tasks under them. A
project's bar runs from its start date to its due date; a missing end reaches to its tasks' dates. The toolbar has
a **Day / Week / Month** zoom and a **Today** button. Give a project a start or due date, or give tasks dates, for
them to appear.

The **Activity** page lists everything added, completed, changed and deleted across all projects, by day, with
filters for the kind of event and the project. Switch it off in Settings → Choose how Trellis works → Features →
Activity.

## Workspaces

A workspace is a separate set of projects, areas and tasks, like separate libraries for Personal and Work.

- Add one in Settings → Data → **Workspaces** ("New workspace, e.g. Work"). The first workspace is called Personal.
- Switch with the workspace picker at the top of the sidebar, or with **Switch** in Settings. Each device remembers
  which workspace is open.
- In Settings you can rename a workspace, set its icon, description and homepage, and delete it. Deleting a
  workspace moves its items to Personal.
- With more than one workspace, a **Workspace** menu on the project page moves the project and its tasks to another
  workspace.
- Search covers the open workspace. **Search all workspaces** widens it; opening a result from another workspace
  switches to it.

Contexts, tags, saved filters and settings are shared between workspaces, and every workspace syncs. Backups,
recovery snapshots and exports include every workspace, and reminders fire for every workspace.

Settings → Data → **Workspace sync and settings** lets a workspace keep its own sync target and credentials, its
own settings, or both. Such a workspace syncs only while it is open, and switching to or from it saves and reloads
Trellis. See [sync-and-devices.md](sync-and-devices.md).

Items cannot be moved into or out of a shared space; copy them instead (see [sharing.md](sharing.md)). The
desktop sync folder is one per device, so a workspace with its own sync target uses another sync method.

## Objects and types

Everything you keep in Trellis is an object with a type: pages, notes, tasks, projects, bookmarks, people, files.
The **Objects** group in the sidebar has **All objects**, **Types**, **Files** and **Graph**.

Built-in types are Page, Note, Task, Bookmark, Human, Query, Collection, Project and File. You can add your own.

- **Library** (All objects) lists every object. **Show types** narrows it to chosen types, and the list has views
  of its own. Its tabs are Objects, Types and Properties.
- **New type** asks for an icon, a name, a plural and a layout (Basic, Profile, Task, Note, Query, Collection or
  Bookmark). A type's page shows its properties, its templates with a default template, and all its objects.
  **Delete type** can also move its objects to the Trash.
- The type chip under an object's title opens **Change type**. **Add property** adds a property from the library
  to this object only, or to its type so that every object of the type gets it.
- **Properties** in the Library lists every property and the types that use it. A project's custom properties are
  library properties too, so one property can be shared by several projects and types.
- **Featured properties** shows chosen properties under the title, for one object or for every object of a type.
  **Show the description under the title** adds a one-line description.
- **Use as template** saves an object as a template of its type; values set in the template are copied into each
  new object.
- **Set as homepage** makes an object, query or type page the page Trellis opens on.

Commands in the command palette (Ctrl+K): New object type, New object…, New query (set), Library: all objects,
Library: types, Library: properties, Library: files, Graph of all objects and Today's date page. Ctrl+N creates an
object of the default type, which you choose in Settings → General → **Default object type**. In a page, the slash
menu has "New …" for each type and inserts a mention of the new object.

### Views over objects and queries

A type page, the Library, a query and a collection can each have several views: **Grid**, **List**, **Gallery**,
**Kanban**, **Calendar**, **Timeline** and **Graph**. Per view you set filters ("Add a filter", with conditions such
as is, contains, is empty, is before, within days, has any of, is checked), sorts, the shown properties, the
**Group by** property for a Kanban, the date, start and end properties for a calendar or timeline, and the template
for new objects. In a grid you edit values in place; on a Kanban, dragging a card changes the grouped value.

A **Query** is a live list: objects of the types you choose that meet your conditions, matching all or any of them.
**Turn into collection** freezes its current results into a collection you manage by hand.

### Sidebar widgets, date pages and the graph

- **Add to sidebar as a widget** pins a type, query, page or collection under Objects. **Edit widgets** lets you
  reorder and remove widgets and choose a style: Link, List, Compact list or Tree. "Recently edited" and
  "Favourites" are available as widgets too.
- A date page lists what was created, edited, due or dated, and mentioned on one day. **Related objects** lists
  what an object links to and what links to it.
- **Graph** shows every object as a node. Lines are links and mentions, relation properties (dashed), task
  relations and collection membership. You can switch titles, icons, relations and files on or off, cluster by
  type, show unlinked objects, hide types, and limit the graph to the neighbourhood of one object with **Depth**.
  The note graph itself is described in [slip-box.md](slip-box.md).

### Files

Every attachment and image on a task, project or page is an object of the File type. **Files** in the sidebar lists
them, with a search box for file names. A file's page previews it (images, PDF, audio, video and text; other kinds
open in a new tab), shows its size and what uses it, and takes properties like any object. Deleting a file that is
still used warns you first, because it is removed from every object that uses it.

For a PDF, **Pages and highlights** goes to a page, copies a link to that page, and keeps quoted passages with
their page numbers beside the viewer (nothing is painted on the PDF itself).
