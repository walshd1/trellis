# Views and search

This chapter covers the pages that show many tasks at once: the sidebar and its lists, the day lists, boards and the
Planner, the controls that filter, sort and group a list, search and its operators, saved filters, the command palette
and Quick Open, and the Contexts & Tags and People pages. What you can do with one task (its panel, repeats, reminders,
time tracking) is in [tasks.md](tasks.md). Reviews, the calendar and the reports of finished work are in
[review-and-calendar.md](review-and-calendar.md).

## The sidebar

The sidebar is the list of pages on the left. On a phone it opens from the menu button and closes with **Close lists**.

| Group | What it holds |
|---|---|
| (top) | **Add task**, **Inbox** and **Focus** |
| **Lists** | **Next Actions**, **Waiting For**, **Someday / Maybe**, **Reference**, **Projects** |
| **Smart lists** | Date and collection lists: **Today**, **Tomorrow**, **Upcoming**, **My Day**, **Important**, **Planned**, **All**, **Forecast**, **Projects outline**, **Summary** |
| **Projects** | **Favourites** first, then your projects under their areas, then **No area**. The two buttons add a **New area** and a **New project** |
| **Organize** | **Contexts & Tags**, **Calendar**, **Board**, **Review** |
| **Work** | Shown once a project uses workflow states (see [team-planning.md](team-planning.md)) |
| **Filters** | Your saved filters, favourites first, each with the number of matching tasks. The plus button is **New filter** |
| **Extras** | Everything else, for example **Planner**, **Anytime**, **Boards**, **Progress**, **History**, **Trash**, **People**. Folded until you open it |

Things you can do in the sidebar:

- Click a group's name to fold or unfold it. The choice is remembered on this device.
- Numbers beside a list count its open tasks. **Inbox** is highlighted while it holds anything, and **Review** shows
  **due** when the weekly review has not been finished in the last seven days.
- Click the dot beside an area's name to filter every list by that area. Each click moves on one step: selected, then
  excluded, then off. The Inbox is never filtered. With the keyboard, `1` to `9` select the first nine areas and `0`
  clears the filter.
- Click an area's name to open the area's own page. Click the arrow beside a project to show its sub-projects.
- Drag a task onto a context under **Drop on a context to add it** to give it that context.

### Choosing what the sidebar shows

| Setting | Where | What it does |
|---|---|---|
| **Show in sidebar** | Settings → Appearance | A switch for each entry. **Inbox** and **Projects** always stay. Hidden pages still open from search and links |
| **Sidebar lists** | Settings → Appearance, under **Show in sidebar** | Which lists sit in the open **Smart lists** group. The others stay in **Extras** |
| **Today lists in the sidebar** | Settings → Choose how Trellis works | **All three**, or only one of **Focus**, **My Day** and **Today** |
| **Open this view when Trellis starts** | Settings → General → Start page | **Focus**, **Inbox**, **Next Actions**, **My Day**, **Today** or **Calendar**. A saved filter can also be the start page (**Set as home** on its page) |
| **Fourth tab on phones** | Settings → Appearance | The page on the tab between Capture and More in the phone tab bar. **Review** is the default |

Good to know:

- The sidebar choices above, except **Today lists in the sidebar** and the start page, are saved on this device only.
- The shortcuts `g` then `i`, `g` then `n` and `g` then `f` open Inbox, Next Actions and Focus (not in the Emacs
  preset, which uses its own keys).

## The core lists

| List | What it shows |
|---|---|
| **Inbox** | Everything captured and not yet clarified, oldest first. The buttons **Mind sweep**, **Paste list** and **Process inbox** are described in [review-and-calendar.md](review-and-calendar.md). Below the list: **Back to clarify** (someday items whose review date arrived) and **Completed in this session** |
| **Focus** | **Today's Focus** (the tasks you marked with the focus button, up to a limit), then **Today**, **Later today**, **Next Actions**, **Review due** and **Upcoming** |
| **Next Actions** | Every task you could do now, grouped by context unless you choose another grouping. A note at the bottom counts deferred actions that will appear on their start date |
| **Waiting For** | Delegated tasks with a follow-up due, grouped by person. **Not due yet** holds the rest, and **Waiting projects** lists projects on hold |
| **Someday / Maybe** | Parked ideas. You can add your own sections with **+ New someday section**. **Not due yet** holds items incubated until a later date, and **Someday projects** lists parked projects |
| **Reference** | Notes that need no action, in alphabetical order, with a **Search reference…** box and a switch **Include archived projects** |

### Focus

- **Today's Focus** holds the tasks you chose for today. The counter on the right shows how many of the limit are used.
  Change the limit in Settings → Focus & review → **Today's Focus limit** (1 to 20, 5 at first). Drag the rows to order
  them.
- A task with a start date in the future that you mark for focus waits under **Queued for later** and joins Today's
  Focus on its start day.
- **Focus only** folds the other sections to their headings so only Today's Focus stays open. The choice is remembered
  on this device.
- **Filters** opens the shared filters (see below) with two extras: **Dates** (**Any time**, **Today**, **Next 7
  days**, **Next 14 days**, **Next 30 days**, **All upcoming**, **Overdue + next 7**) and **Saved filters**. Type a
  name and press **Save** to keep the current filters, date range, Focus only switch, sort and grouping. Saved filters
  then appear as chips in the header. Click one to apply it, click it again or **All** to clear it.
- In **Review due**, **Reviewed** clears a task's review date and **+1 week** moves it a week on.
- **Timer** shows the focus timer, described in [review-and-calendar.md](review-and-calendar.md).

## The day lists

| List | What it shows |
|---|---|
| **My Day** | Tasks you added to today, with **Suggestions** below (tasks due by tomorrow, starred or of high priority). It starts fresh every morning |
| **Today** | **Overdue**, **Today**, **Planned for today** and **This Evening** |
| **Tomorrow** | Tasks due, planned or starting tomorrow |
| **Upcoming** | One group per day for the next 7, 14 or 30 days, with calendar events and future repeats on their days |
| **Important** | Starred tasks |
| **Planned** | Every open task with a date, under **Earlier**, **Today**, **Tomorrow**, **This week** and **Later** |
| **All** | Every open task, grouped by project |
| **Anytime** | Everything you could do now, by project. Tasks planned for a later day wait in Upcoming |
| **Forecast** | A strip of **Past** and the next 14 days with a count on each. Pick a day to see its **Calendar** events and its **Due**, **Planned**, **Becomes available** and **Repeats** groups |
| **Due soon** | Overdue tasks and tasks due within the due-soon window (set in Settings → General) |
| **Blocked** | Tasks waiting on another open task. They come back to Next when it is done |
| **Urgent** | Open tasks, most urgent first. The weights are in Settings → General → Urgency |
| **Projects outline** | Every project with its action groups and actions |

Details worth knowing:

- **Today** has a **Reschedule** button on the **Overdue** heading. It moves every overdue task to **Today**,
  **Tomorrow**, **Next week** or a date you pick, keeps each task's time of day, and offers Undo.
- **Today** and **Upcoming** have a **List** / **Board** switch. The board shows one column per day with the day's
  calendar events at the top and a capacity line (see the Planner below). Drag a card to another day to plan it there.
- **Upcoming** has chips for **Next 7 days**, **Next 14 days**, **Next 30 days**, **Overdue**, **Without dates** and
  **Later** (weeks, then months after the range), and **From** / **to** date fields for your own range. It opens with
  a greeting and a **Recently viewed** row of projects, which you can hide.
- **Anytime** and **Projects outline** have a switch **Available** / **Remaining** / **First available**.
- **Forecast** can also show the open tasks of one tag on today. Choose the tag in the tag's **Details** dialog or in
  Settings (**Forecast tag**).
- Most lists end with **Show completed (n)** when they hold finished tasks.

## Filtering, sorting and grouping a list

### The Filters button

Focus, Next Actions, Board, Today, Upcoming, project pages and search have a **Filters** button. A badge counts the
filters in use and **Clear filters** removes them. Focus and Next Actions share one set of filters; the other pages each
keep their own.

| Filter | How it works |
|---|---|
| **Contexts**, **Tags** | Click a chip to include it, again to exclude it, a third time to switch it off. With two or more contexts included, choose **Any** or **All**. **No context** shows tasks without one |
| **Energy I have** | low, medium or high: shows tasks that need that much energy or less |
| **Time I have** | 15, 30 or 60 minutes: shows tasks with an estimate that fits. **No estimate** shows tasks without one |
| **Project**, **Area** | One project or area, or **No project** / **No area** |
| **Priority** | One or more priority levels |
| **Due date** / **Date** | **Overdue**, **Today**, **This week**, **No due date** |
| **Assignee** | On Today, Upcoming and project pages, when you have people or assigned tasks |

On Today, Upcoming and project pages the popover also has **Save as view**. It makes a board in list layout from the
filters and opens it under **Boards**.

### The View button

Most lists have a **View** button with these controls. Sort and group are remembered for each list on this device.

| Control | Choices |
|---|---|
| **Sort** | **Default order**, **Due date**, **Start date**, **Review date**, **Priority**, **Time estimate**, **Title**, **Newest first**, **Completion date**, and **Urgency** |
| **Group** | **Default grouping**, **No groups**, **By context**, **By area**, **By project**, **By tag**, **By energy**, **By priority**, **By completion date** |
| **Details** | Shows or hides the detail line of each row |
| **Density** | **Comfortable**, **Compact**, **Condensed**, **Spacious** (for the whole app) |
| **Reverse order** | Appears once a sort is chosen |

The order used when nothing is chosen comes from Settings → Choose how Trellis works → **Default list order**.

### Other ways to narrow a list

- **Tag bar.** When the tasks on screen have tags, a row of tag chips appears above the list. Click a tag to show only
  its tasks, **All** to clear. Press `'` to jump to a tag by typing. You can give a tag a one-key shortcut in Settings →
  **Tags & planning**.
- **Focus on projects.** In **Projects outline**, **Focus…** lets you tick areas and projects. Every list then shows
  only their tasks, with a banner **Focused on …** and the buttons **Change** and **Clear focus**. The Inbox stays as it
  is. The choice is saved on this device.
- **Print list** and **Email list** are the two small buttons in the header of the main lists. Email opens your mail
  program with the list as plain text.

## Boards

There are two kinds of board for tasks. Project kanban views are in [projects.md](projects.md).

**Board** (sidebar → Organize) has a column for each status: Inbox, Next, Waiting, Someday and Done. Drag a card to
another column to change its status, or up and down to order it by hand. The Done column shows the 30 most recent. The
header has **Search the board** and **Filters**.

**Boards** (sidebar → Extras) holds boards whose panels fill by rules.

1. Open **Boards** and press **Eisenhower matrix** or **Kanban** to start from a preset, or **New board** for an empty
   one. The Eisenhower matrix has the panels Do, Schedule, Delegate and Eliminate and uses the tags `urgent` and
   `important`. Kanban has To Do, In Progress and Done and uses the tag `in-progress`.
2. Drop a task into a panel, or choose a panel under **Move…** on its card. Trellis changes the task so it matches the
   panel (its tags, project or done state).
3. Use **Edit board** to rename the board and set each panel's rules: tags to have (all or any), tags to leave out,
   project, done or not, and scheduled or not. **More rules** under each panel adds estimate and time-spent limits, a
   due date range, backlog tasks and **Parent only (no subtasks)**.
4. Switch between **Board layout** and **List layout** at the top of the board.

Good to know:

- A panel shows at most 100 tasks in board layout and 200 in list layout.
- On any board, arrow keys or `J` / `K` move between cards and `Enter` opens a card.

## The Planner

The Planner (sidebar → Extras → **Planner**) shows the coming days side by side so you can spread work over the week.

- The first column, **Unplanned**, lists available next actions that have no due or planned date (60 at most).
- Then one column per day, with the day's calendar events at the top. Choose 3, 5, 7 or 14 **Days** and move with the
  arrows or **Today**. The Planner never goes back before today.
- Drag a card to a day to plan it there. Drag it back to **Unplanned** to clear the planned day. A task whose day comes
  from its due date cannot be unplanned this way.
- Each day has a capacity line: **Planned** time against **Free time**, or **Over by** when the day is too full. Free
  time is your work hours minus calendar events and tasks with a set time. Work hours are set in Settings → Time
  tracking (see [review-and-calendar.md](review-and-calendar.md)).
- With the keyboard: arrow keys or `J` / `K` move between cards, `Enter` opens one, and `Ctrl+Shift+←` / `→` moves a
  card a day. Tasks cannot be planned in the past.

## Search

Type in the search box at the top (**Search or filter ( / )**), or press `/` to jump to it. The results page shows the
number of results, a **Filters** button and **Save as filter**. Plain words match the title, notes and comments. When a
query finds nothing as a filter, Trellis falls back to a plain text match on title, notes and assignee.

### Operators

Words separated by spaces must all match.

| Write | To find |
|---|---|
| `status:next` | Tasks with a status: `inbox`, `next`, `waiting`, `someday`, `reference`, `done`, `archived`. Several with commas: `status:next,waiting` |
| `@phone` or `context:phone` | Tasks with a context (and contexts nested under it) |
| `tag:errands` | Tasks with a tag. The short form (`#errands`, `+errands` …) follows your syntax style |
| `project:Home` | Tasks in a project and its sub-projects |
| `area:Work` | Tasks in an area |
| `%Robin`, `assigned:Robin`, `person:Robin` | Tasks assigned to a person |
| `location:office` or `where:office` | Tasks whose location contains the word |
| `due:today`, `due:<=7d`, `due:>2w` | By due date. Values: `today`, `tomorrow`, `yesterday`, a number with `d`, `w`, `m` or `y`, or a date like `2027-01-15`. `none` and `any` match tasks without or with the date |
| `planned:`, `start:`, `review:` | The same for the planned, start and review dates |
| `created:7d`, `updated:<=2w` | By creation or change date. Here a number counts back (the last 7 days) |
| `-status:done`, `-@phone` | Leave out what follows the minus |
| `OR` | Either side: `@phone OR @email` |
| `"exact words"` | A phrase in the title, notes or comments |
| `urgency > 10` | By urgency score |

You can also write comparisons joined with `&&` and `||`, for example `priority >= 3 && dueDate < now+7d` or
`labels in urgent`. The fields are `done`, `priority`, `percentDone`, `dueDate`, `plannedDate`, `startDate`, `endDate`,
`doneAt`, `created`, `updated`, `reminders`, `labels`, `project`, `assignees`, `title` and `description`, with the
operators `=`, `!=`, `>`, `>=`, `<`, `<=`, `like`, `in` and `not in`.

A query with commas (`@phone, @email`) shows one group per part.

### The search Filters panel

| Control | What it does |
|---|---|
| **Status** | One or more statuses |
| **Scope** | **Tasks and projects**, **Tasks** or **Projects**. Matching projects are listed above the tasks |
| **Location** | Tasks whose location contains the text |
| **Include Done tasks**, **Include Archived tasks** | Search leaves finished tasks out unless the query asks for them; these switches add them |
| Contexts, tags, due date, project, area | As in the shared filters above |

Good to know:

- The short symbols (`#`, `+`, `@`, `*`) mean different things in each quick-add syntax style. Search follows the style
  you chose, or its own under Settings → Choose how Trellis works → **Search and filter syntax**. The `key:value` forms
  in the table mean the same in every style.
- A mistake in a query shows next to the result count, for example an unknown project or operator.
- With Settings → Choose how Trellis works → **Show deleted tasks in search** on, matches from the Trash appear below
  the results under **In the Trash**, each with **Restore**.

## Saved filters

A saved filter is a search you keep. It shows the matching tasks from every project and sits in the sidebar under
**Filters**.

To make one:

- Search, then press **Save as filter**, or
- Press **New filter** in the sidebar (or run **New filter** from the command palette). The dialog asks for a **Name**,
  a **Description**, the **Filter query**, **Include tasks that don't have a value set** and **Favourite**. Under the
  query a line shows the first error or the number of matching tasks. Field names, operators, tags, projects and people
  are suggested as you type.
- **Filter builder** in the same dialog builds the query without typing: rows of **Field**, **Condition** and
  **Value**, **Add condition**, and **Match** **all conditions** or **any condition**.
- On the **Contexts & Tags** page, pick contexts or tags and press **Save as Context filter**.

On a saved filter's page:

| Control | What it does |
|---|---|
| Views bar | A saved filter has its own list, kanban, table and gantt views, like a project (see [projects.md](projects.md)) |
| **Edit filter**, **Delete** | Change or remove it. Delete asks for a second press |
| Star button | Makes it a favourite: listed first in the sidebar with a star |
| **Set as home** | Opens this filter when Trellis starts |
| **Everything matching** / **Available** / **Remaining** / **First available** | Narrows the filter to tasks you can act on. This is what makes a saved filter work as a perspective |
| ↑ ↓ | **Move up in the sidebar** / **Move down in the sidebar**. You can also drag filters in the sidebar |
| **Notify me** | **Never**, **When a task enters this view**, **A daily summary** or **Both**. Notices go to the Notifications inbox while the app is open |

The **Filters** page (sidebar → Extras) lists every saved filter with its query, a **Colour** and the favourite star.

## The command palette

Press `Ctrl+K` (`Cmd+K` on a Mac) to open the command palette. Type part of a command, a page or a task, move with
`↑` `↓`, press `Enter` to run and `Esc` to close.

| Group | What it offers |
|---|---|
| **Contextual** | With a task open: set its status, workflow state or priority, add it to or remove it from Today's Focus, **Copy task ID**, move it to another project |
| **Commands** | Commands added by plug-ins |
| **Navigate** | Every page, project, saved filter, cycle and module |
| **Create** | **New task**, **New project**, **New cycle**, **New module**, **New filter**, **New sticky** |
| **Help** | Extra commands, for example **Quick tour** |
| **Tasks** | Tasks whose title matches what you typed |
| **Pages** | Document pages whose title matches |

### Scoped search

Start the query with a symbol to search inside one kind of thing. The symbols follow your quick-add syntax style
(Settings → Quick add):

| Style | Project | Label (tag) | Context | Person | Priority |
|---|---|---|---|---|---|
| Mindwtr | `+` | `#` | `@` | `%` | `!` |
| Trellis | `#` | `+` | `@` | | `!` |
| Todoist | `#` | `@` | | `+` | `!` |
| Vikunja | `+` | `*` | | `@` | `!` |
| Super Productivity | `+` | `#` | | | `!` |

While the symbol and a name are the only thing typed, the palette lists the matching projects, labels, contexts or
people. Below them it lists up to 12 tasks that match the whole query.

## Quick Open

Press `Ctrl+O` (`Cmd+O`) to open **Quick Open**. It jumps to a project, a document page, a tag or a perspective (your
saved filters and the built-in lists such as Inbox, Projects, Forecast, Review and Calendar). It does not search tasks
or run commands; use the command palette for those.

- With nothing typed, the places you opened most recently come first.
- Exact names rank first, then names that start with what you typed, then word starts, then partial matches.
- `↑` `↓` choose and `Enter` opens.

## Contexts & Tags

The **Contexts & Tags** page (sidebar → Organize) is where you manage both.

- **Browse by context or tag** at the top: click a chip to list its tasks, and `Ctrl`-click (`Cmd`-click on a Mac) to
  add more. With several picked, **Match** **Any** or **All**. **Filters** adds **Statuses** and **Projects** (click:
  include, exclude, off). **Save as Context filter** keeps the selection as a saved filter.
- **Contexts**: add one (use a slash for nesting, for example `work/meetings`), **Rename** or **Delete** it. Renaming or
  deleting applies to every task that has it, and to the contexts nested under it. The number beside each is its open
  tasks; click the name to search for it.
- **Tags**: add, **Rename**, **Delete**, and pick a colour for each.

A tag also has its own list (open it from Quick Open or the tag's link). It shows tasks with the tag, tags nested under
it and tasks in projects or areas that carry it. **Details** there sets the tag's description, the tag it is nested
under, **Favourite** and **Forecast tag**. More on tags is in [projects.md](projects.md).

## People

The **People** page (sidebar → Extras) keeps the names you delegate to.

- **Add a person** at the top. A person is also added when you type a new name while delegating a task.
- Each person shows a chip with their open tasks and how many are waiting. Click it to search for their tasks.
- **Edit** changes the **Name**, a **Note** and a **Link**. A new name is carried to their tasks.
- **Delete** asks for a second press. Their tasks stay; only the assignee is cleared.

Meeting agendas for a person are in [review-and-calendar.md](review-and-calendar.md).

## History and Trash

- **History** (sidebar → Extras) has the tabs **Done**, **Archived** and **Completed projects**. See
  [review-and-calendar.md](review-and-calendar.md).
- **Trash** (sidebar → Extras) has the tabs **Tasks** and **Projects**. Each item shows how many days it has left, with
  **Restore** and **Delete forever**. **Select all** lets you restore or delete several at once, and **Empty tasks** /
  **Empty projects** clears the tab after a second press. Items stay for 90 days unless you change **Keep trash for
  (days)** in Settings → Data. Tasks in the Trash send no reminders.
