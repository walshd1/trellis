# Team planning

This chapter covers the planning tools for teams and larger projects: workflow states, estimates, cycles, modules,
milestones, epics and initiatives, the filters and display options of work-item views, intake, dependencies and the
Gantt additions, analytics, dashboards, approvals, rules, pull-request links and notifications. The ordinary project
views (list, board, table, Gantt, calendar, properties) are described in [projects.md](projects.md); tasks themselves in
[tasks.md](tasks.md).

## What is on and what needs a switch

Almost everything here is part of the app and needs no switch. Three things can be turned off:

| Switch | Where | What it controls |
|---|---|---|
| "Home, analytics and dashboards" | Settings → Choose how Trellis works → Features (on by default) | Home, Your work, Dashboards and the "Custom analytics" card |
| "Publishing" | Settings → Choose how Trellis works → Features | The Share button of a project, which the public intake form needs |
| "Features" of one project | Project settings → Features | "Cycles", "Modules", "Intake" and "Pages" for that project only |

Turning off a project feature hides its menus and fields for that project: the Cycle and Modules fields of its tasks,
the cycle and module choices in its Filters and Display menus, and the intake actions.

Most per-project options are in **Project settings**. Open it with the "Project settings" button at the top of a
project, or from the "Planning" section of a task's panel. The dialog has "Open as page" if you want more room.

## Work item keys

A project with an identifier gives each task a key such as `WEB-12` (identifier, hyphen, number). The key shows as a
chip at the top of the task panel.

- Press the key chip to copy it ("Copy identifier"). The command palette has "Copy task ID" for the open task.
- The link button beside it copies a git branch name ("Copy a git branch name"), built from the key and the title in
  lower case, for example `web-12-fix-the-login-page` (at most 60 characters).
- A key typed in a task's notes or in a comment becomes a link that opens that task. The task it names gets a
  "Mentioned in" section in its panel that lists the tasks naming it.

Keys are matched in any letter case, and only keys of existing tasks become links.

## Workflow states

States let a project use its own steps (for example "In review") on top of the task status.

1. Open Project settings → "States" and turn on "Use workflow states".
2. The project gets Backlog (the default), Todo, In Progress, Done and Cancelled, one in each of the five state groups:
   Backlog, Unstarted, Started, Completed and Cancelled.
3. Under each group, type in "+ Add a state to …" to add one. Rename a state in place, change its colour, move it up or
   down inside its group, press "Make default" to use it for new tasks, or delete it.

Set a task's state in the "Planning" section of its panel ("State"), by dragging its card between the columns of a
board grouped by state, in a table cell, or with the bulk bar. With a task's panel open, the command palette offers
"Set state: …".

- Picking a state also sets the task's status: a Backlog state means Someday, a Completed state completes the task, a
  Cancelled state closes it without archiving it. Changing the status elsewhere moves the state to match.
- The default state cannot be deleted; pick another default first. Tasks in a deleted state move to the default state.
- A state name can have up to 40 characters and must be unique in the project.

### Workflow rules

Project settings → "Workflow rules" appears once a project has two or more states. Each row is a state; untick a state
on the right to stop tasks moving there from the state on the left. Tick "Comment needed to move here" to ask for a
comment on every move into that state: a small dialog opens and the move happens when you press "Move".

A refused move shows a message and changes nothing, and the State list in the task panel greys out the refused states.
Changes that arrive by sync, and ticking a task done, are not checked.

### Work item types and states per type

Project settings → "Work item types" → "Use work item types" gives the project types such as Bug or Story, each with
an icon, a name and a choice of which of the project's properties it shows. Tick "Required" beside a property to flag
tasks of that type that leave it empty ("Missing required: …" in the task panel). Pick a task's type with "Type" in
its panel. Types can be shown as a column, used to group a view, and filtered on.

With both types and states in use, "States per type" lets you untick the states a type never uses. A type keeps at least
one state. The built-in Epic type uses every state.

## Estimates

Project settings → "Estimates" → "Set up estimates". Choose a kind and a template, or type your own values separated
by commas.

| Kind | Templates |
|---|---|
| Points | Fibonacci (1, 2, 3, 5, 8, 13), Linear (1 to 6), Squares (1, 4, 9, 16, 25, 36), Custom |
| Categories | T-shirt sizes (XS to XXL), Easy to hard, Custom |
| Time | Hours (1 to 6) |

Set a task's estimate with "Estimate" in the "Planning" section of its panel. It shows as a chip on rows.

- An estimate system has between 2 and 6 values, each unique and at most 20 characters. Points and hours must be numbers
  greater than 0.
- Changing the values clears the estimate of tasks whose value no longer exists. "Remove estimates" turns them off.

## Cycles

A cycle is a time-boxed sprint. A task belongs to at most one cycle. Open **Cycles** in the sidebar, or press `g` then
`c`.

### Creating cycles

Press "New cycle" (or `n` then `c`, or "New cycle" in the command palette). Give it a name, an optional description,
start and end dates, and a scope: "All projects" or one project. A new cycle is offered two weeks starting after the
last cycle that has not ended.

- Leave both dates empty to save a draft.
- Two dated cycles of the same scope cannot overlap.

To have cycles made for you, turn on "Create cycles on a schedule" at the top of the Cycles page and set "Length
(weeks)", "Starts on", "Upcoming cycles kept" and "Free days between cycles". The app then keeps that many upcoming
cycles ready, named "Cycle 1", "Cycle 2" and so on. They are ordinary cycles with no project; rename, move or delete
them as you like.

### Working in a cycle

Add tasks from the quick-add field of the cycle's page, with "Cycle" in a task's panel, or with "Plan this cycle" on the
cycle's page. Planning shows the "Backlog" (open tasks of the cycle's project that are in no cycle) beside the cycle.
Move a task across with its arrow button or by dragging. Each list shows a running total of tasks and points, and
"Search the backlog" narrows the left list.

The Cycles page groups cycles under Current, Upcoming, Drafts, Completed and Archived. A cycle's page shows:

| Part | What it shows |
|---|---|
| Progress | A bar by state group, "x of y done", and points done when tasks have estimates |
| Capacity hint | On a current or upcoming cycle: what is planned beside what recent cycles completed on average, with "That is more than usual." when the plan is more than a tenth above it |
| Burndown | Ideal and actual remaining work per day; switch between "Tasks" and "Points" when tasks have estimates |
| Scope | Shown when the cycle changed after it started: "Planned at the start", "Added later", "Removed", "Completed", "Open" and "Carried over". The burndown then draws a third "Scope" line |
| By tag | Done and total per tag |
| Updates | Status updates (see below) |
| Breakdown | Done and total by "Assignees", "Labels" or "States", by "Count" or "Estimate points" |

The tasks themselves are shown with the same view tabs as a project (list, board, table, Gantt, calendar; "Add a
view…"), with the Filters and Display menus described below.

### When a cycle ends

- Its numbers are frozen ("Frozen when the cycle ended: …").
- "Transfer n incomplete tasks" on its page moves the open tasks to a current or upcoming cycle you pick.
- Or turn on "Move unfinished tasks to the next cycle automatically" at the top of the Cycles page: open tasks then go
  to the next upcoming cycle in the same scope.
- A completed cycle can be archived ("Archive") and restored ("Restore from archive"). Deleting a cycle keeps its tasks.

### Velocity

Once a scope has two or more finished cycles, the Completed group shows a "Velocity" card: a bar per cycle (up to the
last eight) and "Average of the last 3". It counts points when those cycles completed any, otherwise tasks. The capacity
hint uses the same average.

## Modules

A module groups the tasks of one feature or deliverable. A task can be in several modules. Open **Modules** in the
sidebar (`g` then `m`) and press "New module" (`n` then `m`).

A module has a name, description, status (Backlog, Planned, In progress, Paused, Completed, Cancelled), scope, start and
target dates, a lead, members, and links (one per line, as `Title | address`). The Modules page can be shown as "List"
or "Gallery" and filtered by "Lead or member".

Add a task with "Modules" in its panel or from the module page's quick-add field. A module's page shows progress, the
people, the links, and the same view tabs and "Breakdown" panel as a cycle.

Only completed or cancelled modules can be archived. Deleting a module keeps its tasks.

### Releases

A module's page has a "Release" block. "Mark as released" records today as the release day ("Undo release" takes it
back). "Release notes" writes Markdown notes from the module's tasks: finished tasks under the name of their work item
type, and open tasks under "Not finished". Edit the text in the dialog and press "Copy"; the text is not saved.

## Milestones

Project settings → "Milestones": type a name, pick a date and press "Add". Give a task a milestone with "Milestone" in
its panel (the field appears once the project has milestones). Each milestone shows "x of y done" and "late" when its
date has passed with work left, and is drawn as a diamond on the Gantt and the Timeline. Deleting a milestone clears it
from its tasks.

## Epics and initiatives

**Epics.** Epic is a built-in type in every project. Set a task's "Type" to Epic, then add sub-items to it. Its progress
is the share of its sub-items (all levels) that are done; it shows in the panel ("Epic progress"), on rows, and on the
**Epics** page in the sidebar.

**Initiatives.** An initiative sits above projects and epics. Open **Initiatives** in the sidebar and press "New
initiative": name, description, status (Planned, Active, Paused, Completed, Cancelled), lead, dates, and the projects
and epics it covers. Its page shows progress rolled up from those projects' tasks and those epics' sub-items.

An initiative can also carry a "Target", set on its page ("Set a target"), measured as:

| Measured as | How progress is worked out |
|---|---|
| Number | From a start value to a target value, with a unit; you update the current value |
| Money | The same, with a currency code such as EUR |
| Yes / no | Reached or not |
| Linked work | The share of done tasks in its projects and epics; it updates by itself |

## Filters, display and saved views

Every project view, saved-filter view, cycle page and module page has a **Filters** and a **Display** button. Both are
saved with the view.

**Display** offers "Group by" and "Sub-group by" (on lists and boards: state, state group, assignees, cycle, module,
estimate, type and the project's own groupings), "Order by" (Manual, Last created, Last updated, Start date, Due date,
Priority, Title), "Show empty groups", "Show sub-work items" and the "Display properties" chips. In a project with
workflow states, lists and boards group by state unless you choose otherwise.

**Filters** has a chip per value under State, State group, Priority, Assignees, Labels, Cycle, Module and Estimate, a
"My items" switch, and date ranges for Created, Updated, Start date and Due date (Any time, Today, This week, Next 7
days, Last 7 days, Before today, No date, Custom range). Applied filters show as removable chips under the toolbar.

- "Save as view" keeps the filters as a new view of the same project (named "… (filtered)") and clears them from the
  view you were on.
- "Save as workspace view" saves them as a saved filter that works across the workspace.
- "My items" needs your name; the menu asks for it the first time.

Table views gain the columns State, Assignees, Points, Cycle, Modules, Parent, Sub-items and Type, editable in place.
With several tasks selected, the bulk bar can set State, Priority, Assignees, Cycle, Module and Estimate, clear the
parent, and "Archive".

Filter and search queries also understand a task's history:

| Query | Matches tasks where |
|---|---|
| `was:state=Review` | the field had this value at some time, or has it now |
| `changed:due` | the field was changed at some time |
| `changed:state>2026-12-01` | the field was changed after the date (`<` for before) |
| `changed:priority>7d` | the field was changed in the last 7 days |

These words are joined to the rest of the query with "and"; they do not work inside brackets or after "or". The history
holds a task's last 200 changes.

### Board column actions and votes

On a board with its own columns, a column's menu has "Sort this column" (by due date, priority or title, once), "Move
all cards to" another column and "Archive all cards" (asks to confirm). The column header shows the total of its cards'
estimate points. Boards whose columns are sections or saved filters do not have these entries.

The task panel has a vote button ("Votes: n"). Press it to vote and again to take the vote back. Each name counts once,
so in a shared space every member has one vote. The sort menu of a project view has "Votes".

## Intake

Intake is triage for tasks in the Inbox. A task with the Inbox status shows an "Intake" section in its panel:

- **Snooze**: "Tomorrow", "Next week", or pick a date and press "Snooze". Snoozed tasks leave the Inbox list and wait in
  a collapsed "Snoozed" group at its end until the date.
- **Duplicate**: type in "Mark as duplicate of… (search)" and pick the original. The task is linked to it and archived.
- **Decline**: press "Decline", then "Confirm decline". The task is archived, marked "Declined" and stays in History.

**Public intake form.** People outside the app can send requests into a project through a form on the web. Open the
project, press "Share" and choose "An intake form: answers arrive in the Inbox". This needs a Trellis Sync server and
the "Publishing" feature; the published form and its answers are managed in Settings → "Published to the web". See
[sharing.md](sharing.md).

While you type a new task in the quick-add field, up to three open tasks with similar titles are listed under it
("Similar tasks:") so that you notice a duplicate before making one.

## Relations and dependency dates

Besides the relation kinds described in [tasks.md](tasks.md), planning adds "Starts before" / "Starts after", "Finishes
before" / "Finishes after" and "Implements" / "Implemented by".

A task that precedes or blocks another is its predecessor. The follower may start the day after the predecessor ends.

- The "Dependencies" section of a task's panel lists its followers, each with "Days between" (a lag of 0 to 365 days).
- A follower that starts too soon is marked "Date conflict", in the panel and on the Gantt. "Move after it" moves the
  task by just enough days.
- Turn on "Move the tasks that follow too" in the Gantt toolbar to have followers move when you move a task. Only
  followers that would be in conflict move, and so on down the chain.
- When a task that was blocking others is completed, each task it frees gets an entry in Notifications.

## Gantt additions

These are added to the toolbar of a project's Gantt (the Gantt itself is in [projects.md](projects.md)).

| Control | What it does |
|---|---|
| "Set baseline" / "Update baseline" | Keeps a snapshot of the planned dates. Each bar then has a thin strip at its planned dates and "+n" or "−n" days when it now ends later or earlier. "Clear baseline" removes it |
| "Critical path" | Outlines the tasks with no slack (a delay moves the project's last day) and draws a dashed line as long as each other task's slack |
| Link handle | Drag the small round handle after a bar onto another bar to make the first task precede the second (pointer only) |
| "Save as image" | Saves the Gantt as an SVG file |
| "Print" | Prints the Gantt alone; the browser's print dialog can save a PDF |

A task added after the baseline was taken, or one that had no dates then, has no strip. Critical path and slack count
only open, dated tasks, and follow precedes and blocking links with their lag.

## Analytics

Open **Analytics** in the sidebar (`g` then `a`). The "Project" choice at the top applies to the whole page.

| Card | What it shows |
|---|---|
| Tiles | Total, Backlog, Unstarted, Started and Completed counts |
| Bar chart | Any "X axis" (status, state group, priority, tag, context, project, area, estimate points, cycle, module, or completed, due or created week) by "Task count" or "Points sum" |
| Custom analytics | The same with a "Segment" (stacked bars), a table, and "CSV" and "XLSX" export. Needs "Home, analytics and dashboards" |
| Cumulative flow | Tasks in each state group at the end of each day, over 14, 30 or 90 days. A band that keeps widening is where work piles up |
| Workload | Open work per assignee per week ("Earlier", "This week" and the next three), in "Hours", "Points" or "Tasks". In hours, a cell over "Hours per person per week" (40 at first) is marked |

Tasks without workflow states are counted by status: Someday is Backlog, Inbox is Unstarted, Next and Waiting are
Started, Done is Completed. Workload leaves out tasks with no date.

**Time in state.** Once a task has changed state, its panel has a "Time in each state" section: how long it sat in each
state, its lead time (created to done) and, with workflow states, its cycle time (started to done). A completed task
with a due date also shows "Completed on time" or "Completed late".

**Response targets.** Project settings → "Response targets" sets the hours a task of each priority may stay open,
counted from when it was created. The task panel then shows a countdown, and rows show a chip when a task is late or
has under a quarter of its time left.

## Home, Your work and dashboards

These need "Home, analytics and dashboards" in Settings → Choose how Trellis works → Features.

- **Home** shows widgets: "Assigned to me", "Created by me", "Cycle progress", "Recent", "Stickies" and "Your work".
  Press "Customize" to hide or move them. "Add a widget" at the bottom adds "Quick links", a "Dashboard" chart or
  "Status updates".
- **Your work** lists what is assigned to you, created by you and subscribed to, with counts (overdue, done in 30 days),
  charts and your recent activity. "Work of" opens the same page for another assignee or shared-space member.
- **Dashboards** are named pages of widgets. Type a name and press "New dashboard", then "Customize" to add, move,
  resize (1 to 4 columns wide, 1 to 4 rows tall; buttons, the arrow keys on the corner handle, or dragging it) and
  remove widgets. A "Dashboard" widget charts all open items, one project or one saved filter by state, priority,
  assignees, labels or projects, as "Bar", "Pie", "Line (over time)", "Table" or "Number".

**Stickies** (sidebar) are quick coloured notes that are not tasks: a title, a body, six colours, reorder and search.

## Status updates and project details

- **Status updates.** On a cycle's page open "Updates"; for a project use Project settings → "Updates" → "Post
  update…". Choose "On track", "At risk" or "Off track" and write what changed. Updates can be reacted to and
  commented on, and the latest status shows as a badge.
- **Details.** Project settings → "Details" sets a project's lead, health and priority, and "Starts after these
  projects". The Projects page gains a "Table" switch listing these, and the Timeline draws a line between projects
  that wait for each other.
- **Assignment.** Project settings → "Assignment": "Assign new tasks to" a default person, and "Assign a task to me when
  I start it".
- **Automations.** Project settings → "Automations": "Archive done tasks not updated for" and "Close open tasks not
  updated for" 1, 3, 6, 9 or 12 months. Tasks in a current cycle, or in a module whose target date is still ahead, are
  left alone.

## Approvals

Choose "Ask for approval" in a task's menu. The task panel then has an "Approval" section showing "Waiting for approval"
with "Approve", "Send back", "Reject" and "Withdraw", and an optional note. After a decision, "Ask again" starts a new
round. Every step is kept with who made it and when, under "History".

## Rules

Project settings → "Rules" → "New rule" builds "when, if, then" rules for a project.

| Part | Choices |
|---|---|
| When | a task is created; a task changes state (optionally to one state); a field changes (priority, assignee, due or tags); a task's due date arrives; once a day |
| If (all must hold) | Up to two conditions on State, Priority, Tag, Assignee or Title, with "is", "is not" or "contains" |
| Then | Up to two actions: "Move to state", "Set priority", "Assign to", "Set due date in days", "Add tag", "Add comment", "Create a task" |

Each rule has a switch, "Edit" and "Delete". Every run is recorded in the task's activity.

- Rules run in the app, on the device that made the change. Changes that arrive by sync or an import fire nothing.
- Daily and due-date rules run only while the app is open.
- A rule's changes can fire other rules, at most three deep, and a rule never fires twice in one chain.
- A rule never makes a move the project's workflow rules refuse. A project holds up to 50 rules.

## Pull requests and commits

Project settings → "Pull requests" links a project to a GitHub or GitLab repository. Set "Service", "Repository
(owner/name or group/project)", an access token and, for a self-hosted service, the server address. The project needs an
identifier.

- A pull request or merge request that names a key such as `WEB-12` in its title, description or branch is linked to
  that task and shows as a chip under "Pull requests" in its panel. A branch made with "Copy a git branch name" matches.
- With workflow states on, choose a state for "Opened", "Merged" and "Closed" to move the task when the pull request
  changes.
- Commits whose message names a key show under "Commits" in the task panel.
- "Link pull requests now" checks at once; otherwise the app checks every 15 minutes while it is open.

This needs a network connection. The token is kept on this device only. With a sync server, the server makes the
requests.

## Notifications, subscriptions and drafts

- **Subscribe.** The task panel has "Subscribe" / "Subscribed". You are subscribed to tasks you create and tasks
  assigned to you.
- **Notifications** (sidebar) lists changes to subscribed tasks, with tabs "Unread", "All", "Snoozed" and "Archived",
  and "Mark all read". Each entry can be marked read, snoozed until 9:00 the next day, or archived. Turn on "Include my
  own edits" to see your own changes too. Mentions and comments on pages arrive in the same list.
- Settings → "Notifications" chooses which events show "In the app" and which are sent by "E-mail": state changes,
  property changes, new comments, mentions and assignments. E-mail needs a Trellis Sync server with e-mail set up.
- **Drafts.** "Save as draft" beside the quick-add field keeps what you typed. The **Drafts** page edits a draft, sets
  its project, and "Publish" turns it into a task.
- The task panel's "Assignees" section holds several people per task, and a row of reactions.

The notifications list is kept per device and holds the newest 300 entries. `Ctrl` or `Cmd` + `/` opens the shortcut
sheet (not in the Emacs key preset).

## More in the task panel and project settings

- **Copy.** "Copy to another project…" in the "Planning" section copies a task and links the copy to the original.
- **Also in.** "Also in" shows one task in several projects; it stays one task with one home project.
- **Merge.** "Merge into…" in the task menu moves a task's content into another and sends the merged one to Trash.
- **Comments.** "Reply" and "Quote" on a comment, with "Saved replies"; image attachments can take comments pinned to a
  point on the picture; a checklist step can have its own assignee and due date.
- **Labels.** Project settings → "Labels" keeps a project's own labels. A tag's details dialog can make its nested tags
  a group of which a task takes only one.
- **Pages.** Project settings → "Updates" also has "Pages (n)" and "New page in this project"; see [pages.md](pages.md).
