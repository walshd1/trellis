# Tasks

This chapter covers everything you do with one task or a handful of them: capturing, the task panel and its fields,
dates, repeats, reminders, subtasks, notes and files, time tracking, templates, bulk changes, completing, the Trash and
undo. Lists, filters and search are in [views-and-search.md](views-and-search.md); the reviews and the calendar are in
[review-and-calendar.md](review-and-calendar.md); projects, areas and sections are in [projects.md](projects.md).

## Capturing tasks

Most lists have an "Add a task" field at the top. Type a title and press Enter. Words such as "tomorrow", `#tag` or
`@context` are read as you type and shown as chips under the field (see the next section).

| Key | What it does |
|---|---|
| Enter | Adds the task |
| Shift+Enter | Adds it and keeps the destination you picked for the next one |
| Ctrl/Cmd+Enter | Adds it and opens it in the task panel |

A new task goes to the Inbox unless the list you are in, the destination or the text says otherwise. Other ways to add:

- **Destination and Focus star.** Next to the field, the star ("Add the next task to Today's Focus") and the
  destination list ("Default destination", "None (no project or area)", "Inbox", a project or an area, then a section)
  apply to the next task. A destination picked here wins over a project typed in the title.
- **Due date, reminder and repeat for the next task.** With the field focused, "Add due date", "Remind me" and "Repeat"
  set those for the task you are about to add.
- **The add bar.** With the field focused, Alt+1 to Alt+9 open: add an existing task here, a note field, new tasks at
  the top or in list order, project, plan date, tags, estimate, repeat and deadline.
- **Several lines at once.** Paste several lines and Trellis asks "Add N tasks?", with "Add as one task" and "Edit in
  the box" as the other choices. Each line becomes a task; an indented line becomes a subtask of the line above. List
  markers (`-`, `*`, `1.`, `[ ]`) are removed. The same works in an inline new-task field.
- **Capture sheet.** "Capture" (a tab on a phone) is a larger quick-add box with the same keys and syntax.
- **Floating + button.** Click it to add a to-do, drag it between two rows to insert one there, or drag it to the left
  edge of a project list to add a heading. Its switch is "Floating + button (Magic Plus)" in Settings → General.
- **Add task above / Add task below** in a task's menu opens a new-task field at that place.
- **Bookmarklet.** Settings → Integrations → Bookmarklet has a "Save to Trellis" link to drag to your bookmarks bar. It
  opens Trellis with a new task filled in from the page title, its address and the selected text.
- **Web addresses.** A task that is only a web address gets a link and, with "Fetch titles of linked pages" on
  (Settings → Quick add), the page's title. Trellis asks that website for the page, so the site sees your IP address.

## Quick-add syntax

Trellis reads short tokens in the title. There are six syntax styles; choose one in Settings → Quick add → "Syntax
style". The default is Mindwtr. The `?` button beside the quick-add field lists the tokens of your style.

| Style | Project | Tag or label | Context | Person | Priority | Other tokens |
|---|---|---|---|---|---|---|
| Mindwtr (default) | `+Project` | `#tag` | `@context` | `%Person` | `/priority:high` | `!Area`, `/due:`, `/start:`, `/review:`, `/energy:`, `/estimate:45m`, `/note:`, `/link:`, `/next` `/waiting` `/someday` … |
| Trellis | `#Project` | `+label` | `@context` | `w:Name` (waiting for) | `p1` to `p4` | `*` important, `~30m` estimate, `!low` `!med` `!high` energy, `/next` `/someday` `/ref` `/waiting` `/inbox`, `/myday`, `r:9am` reminder, `^friday` planned date |
| Todoist | `#Project`, `#Project /Section` | `@label` | | `+person` | `p1` to `p4` | `for 45 min` estimate, `every! 3 days`, a title starting `* ` makes a task that cannot be completed |
| Vikunja | `+Project` | `*label` | | `@user` | `!1` to `!5` | The whole title in quotes skips parsing |
| TickTick | `~List`, `^Section` | `#tag` | | | `!high` `!medium` `!low` `!none` | `3pm-4pm` sets a start and end time |
| Super Productivity | `+Pro` (3 or more letters) | `#tag` | | | `p1` to `p3` | `10m`, `1h/2h` (time spent / estimate), `@friday`, `@4pm`, `@every 2 weeks`, `!friday` deadline |

Tokens that work in every style:

| Token | Meaning |
|---|---|
| `/section:Name` or `/section:"Two words"` | Section of the project |
| `/planned:friday` | Planned date |
| `{march 30}` | Deadline (due date); an ordinary date in the same text then becomes the planned date |
| `/template:Name` | Create the task or project from a saved template |
| `\@ \# \+ \! \% \/` | Keep the symbol as plain text |

Dates and repeats in plain words. In the Mindwtr style they are read at the end of the text; elsewhere in the text use
`/due:` and the other commands, which take the same words:

| You type | Meaning |
|---|---|
| `today`, `tomorrow`, `friday`, `next week`, `tonight`, `this weekend`, `later this week`, `next month`, `end of month` | Due date |
| `in 3 days`, `in two weeks`, `in an hour` | Relative date |
| `Feb 17`, `17th`, `2026-03-15`, `26.06.`, `17/02/2026` | Specific date |
| `at 5pm`, `17:00` | Time of day |
| `every day`, `every 2 weeks`, `every mon, thu`, `every 15th`, `every last friday` | Repeat; add "after completion" to count from the day you complete it |
| `starting dec 1`, `until mar 1`, `for 5 times` | When a repeat starts and ends |

Good to know:

- "tonight" means today at 20:00. A weekday name means the next such day after today. A date without a year that has
  already passed means next year. A time without a date means today if it is still ahead, otherwise tomorrow.
- Date words also work in the interface language you chose, in addition to English: Spanish, German, French,
  Portuguese, Arabic, Italian, Dutch, Polish, Russian, Turkish, Persian, Japanese, Chinese (Simplified and Traditional),
  Korean, Hindi, Vietnamese, Ukrainian, Czech, Swedish, Danish, Hungarian, Indonesian, Thai, Greek, Romanian, Hebrew,
  Bulgarian and Finnish.
- Settings → Quick add has "Detect natural dates", "Clean up date text" (removes the date words from the title) and
  "Default due time (leave empty for date-only)".
- Settings → Quick add → "Highlighting and short syntax" turns on "Highlight recognised words as you type"; click a
  highlighted word to keep it as plain text. "Short syntax switches" turn off one kind of token (tags, dates, priority
  and so on) altogether.
- As you type a token, Trellis suggests matching projects, tags, contexts and people. "Re-read quick-add tokens when a
  title is edited" (Settings → Quick add) applies tokens you type into an existing task's title.

## The task panel

Click a task to open its details. On a row, the round button completes the task, the focus button adds it to Today's
Focus and the star marks it "Important".

The panel has four groups that open and close: **Basic** (status, project, section or area, contexts, tags, priority),
**Scheduling** (dates, repeat, reminders), **Organization** (person, energy, time estimate, location, colour, progress)
and **Details** (checklist, notes, links and files, relations, comments). A closed group shows a one-line summary.
Under the title, "Add to My Day" puts the task on today's My Day list.

The top bar shows the status, the task's identifier when its project has one (click it to copy it; the button beside
it copies a git branch name), the Today's Focus and Important buttons, and "More actions":

| Item | What it does |
|---|---|
| Copy title, Copy details, Copy link, Copy task ID | Copy to the clipboard |
| Duplicate | Makes a copy (see "Relations, dependencies and duplicates") |
| Complete as of an earlier time… | Completes the task with a completion time you pick |
| Change when this was completed | For a done task: edit the completion time |
| Archive, Cancel task | See "Completing, archiving and the Trash" |
| Reset checklist | Unticks every checklist step |
| Create project from task | Turns the task into a project |
| Move to Trash, or Restore from Trash | |

You can change how the panel opens in Settings → Focus & review → Task editor layout: "Side panel", "Pop-up" or
"In-row" (right under the task's row), the order of the sections, and which fields are visible. Hidden fields still
show when they have a value, and under "Show more fields".

## Statuses and lists

Every task has one status. Each open status has its own list in the sidebar.

| Status | Meaning |
|---|---|
| Inbox | Captured, not yet decided |
| Next action | Ready to do |
| Waiting for | Someone else has to act first; the person field is labelled "Waiting on" |
| Someday / Maybe | Not now. Someday tasks can be grouped in Someday sections ("Move to section…" in the task menu) |
| Reference | Kept for information; it has no Today's Focus button |
| Done | Completed |
| Archived | Out of the way and read-only; also used for cancelled tasks |

Set the status in the panel, with "Set status" in the task menu, with the "Status…" list of the bulk bar, or with the
keys `s i`, `s n`, `s w`, `s s`, `s d` and `s a` (inbox, next, waiting, someday, done, archived). On top of the status,
a task can be in Today's Focus, on My Day, starred as Important and pinned ("Pin to top" in the task menu; pinned
tasks gather in a "Pinned" group). The lists built from these are described in
[views-and-search.md](views-and-search.md).

## Dates

| Field | Meaning |
|---|---|
| Due | The deadline |
| Planned | The day you plan to work on it. The task stays visible and shows in Today; the due date stays the deadline |
| Start / defer | The task is hidden from Focus and Next Actions until this date |
| Start lead | Sets the start relative to the due date ("1 day before due", "1 week before due" and so on) |
| Review | A tickler: the task shows in Review Due on this date |
| End | Planned end of work, used by the Gantt view |
| Expires | The task is moved to the Trash, or archived, when this date passes (the choice is in Settings → Data → Taskwarrior) |

Each date can have a time. Ways to set dates:

- **Quick dates** beside each date: "Today", "Tomorrow", "+2 days", "+3 days", "Next week", "Next month", "Clear".
- **Type a date** reads words such as "next fri 3pm" or "in 3 days" and sets the due, planned or start date.
- **When**: "Today", "This Evening", "Tomorrow", "Anytime", "Someday" or a day. It sets the planned day; a later day
  keeps the task out of Anytime until then. You can also type a day into it.
- **Suggested days** shows how many open tasks are planned or due on each of the next seven days and marks the least
  busy; a click sets the date. Its switch is "Suggested days in task details" in Settings → General.
- **The task menu's "Dates"**: "Start today", "Start tomorrow", "Defer by a week", "Due today", "Due tomorrow", "Due
  next week", "Review next week", "Clear start date", "Clear due date".
- **Time zone**: a task can be fixed to a zone (a call at 9:00 in New York) or stay "Floating" and follow your own.

Good to know:

- "Default times" in Settings gives a date you set without a time a time of day, separately for due, start and
  planned dates.
- "Due soon means due within" (Settings → General → Overdue and due soon) sets the window used by the Due soon view,
  the Forecast and the orange due date on rows. "Treat past planned dates as overdue" is in the same place; it is on by
  default in the Todoist quick-add style.
- "Reschedule" on Today's Overdue group moves every overdue task to another day.

## Repeating tasks

Set "Repeat" in the Scheduling group: "Daily", "Weekdays", "Weekly", "Monthly", "Yearly" or "Custom…". Once a task
repeats you can set:

- the interval and unit (hours, days, weeks, months, years), the weekdays of a weekly repeat, and for a monthly
  repeat "Same day each month", "On days…" (for example `1, 16, last`), "On the nth weekday" or "Last weekday
  (Mon–Fri)";
- the schedule type: "Fixed schedule (skip missed)", "Repeat after completion", "Add interval to current dates" or
  "Defer another (start counted from completion)";
- the end: "Never ends", "Ends on date" or "Ends after" a number of times;
- "Reset checklist for the next occurrence".

The panel shows the rule in words and the next dates. Completing a repeating task keeps the done copy and adds the
next one; the notice says when it is due, and Undo removes it again.

| Control | What it does |
|---|---|
| Skip this occurrence | Moves on to the next date without completing. Fixed schedules only |
| Pause repeat / Resume repeat | While paused, completing the task adds no next one |
| Detach this occurrence | Keeps this one as a normal task and moves the series to its next date |
| Cancel series | Cancels the task; no more repeats are created |
| Repeat mode | "Keep a done copy, then add the next one", "Move this task's dates forward" (the same task stays open), or "Add each repeat on its date, done or not" |
| If you fall behind | "Only keep the latest occurrence", "Keep this copy until I complete it", "Keep every missed occurrence" or "Wait until I complete it" |
| Repeat: next copies | Lists the coming dates with "Skip" and "Separate task" for each, what new copies get (tags, priority, estimate, default notes), and "Recreate this task's subtasks on each new copy" |
| Occurrences ahead | How many future occurrences to create in advance |
| Special repeat | "Forgetting curve (1, 2, 4, 7, 15, 30 days)" or "Every year on this lunar date" |

The "Recurring tasks" page (under More in the sidebar) lists every repeating task with its rule and next date.

## Reminders

In the Scheduling group, "Reminders" offers presets ("In 1 hour", "Tomorrow 9:00", "Next week", and "15 min before
due" and the like when the task has a timed due, start or end date) and a custom date and time.

- A task with a timed start or due date is reminded at that time automatically. Per task you can choose "Use default
  reminders", "Always remind at start and due", "Start time only", "Due time only" or "No reminders for this task", and
  "Repeat every N min after due".
- Settings → Reminders has "Remind at a timed start", "Remind at a timed due date", "Remind at a timed planned date",
  "Play a chime", a morning briefing, an evening review and a weekly review reminder. "Reminders for dates without a
  time" reminds you of date-only start and due dates at a time you choose. "Turn off every reminder" silences them all
  and keeps them for later.
- A reminder shows as a card with "Done", "10 min", "1 hour", "Tomorrow" (snooze) and "Open", and as a system
  notification when the browser or app allows it. The bell in the header lists the ones that fired on this device.
- In a browser tab, reminders fire while Trellis is open. A Trellis Sync server that can send mail adds "E-mail me
  reminders when they come due" and a daily digest (Settings, "E-mail notifications"). For "Add reminders to Google
  Calendar" see [../google-calendar.md](../google-calendar.md).

## Subtasks and checklists

A task can have **subtasks** (full tasks nested under it) and a **checklist** (simple steps inside it).

Subtasks:

- Press Tab on a highlighted row, or choose "Make subtask of previous" in the task menu, to nest a task under the one
  above. Shift+Tab or "Outdent" moves it up a level. Indented lines in a pasted list also become subtasks.
- Parent rows show a count and can be folded. "Hide done subtasks" hides completed ones on this device. "Subtasks in
  order: only the first open subtask is available" makes the subtasks unlock one at a time.
- Completing a parent with open subtasks offers "Complete them"; moving one to the Trash offers "Trash subtasks too".
  Settings has "Complete a parent task when its last open subtask is completed".

Checklist steps:

- Type in "Add a step" and press Enter. Paste several lines into it to add several steps at once.
- Drag a step by its grip, or focus the grip and use the arrow keys, to reorder. Alt+Shift+↑ and Alt+Shift+↓ move a
  step to the top or bottom; Alt+Enter adds a step below.
- Each step can have an assignee and a due date; an overdue step is marked. "Promote to task" turns a step into a
  task of its own. "List mode" makes the checklist reset each time the task repeats.
- An Inbox task with nothing but a title can become a step of another task: "Add to checklist…" in its menu. With an
  AI provider set up, "Suggest steps" proposes steps; see [ai.md](ai.md).

Checkbox lines in the notes (`[ ]` and `[x]`) are a third kind: rows show their progress, and "Check all", "Uncheck
all" and "Clear completed" act on them.

## Tags, contexts, people and other fields

- **Contexts and tags.** Click a chip in the Basic group to add or remove one, or type a new one in "+ context" or
  "+ tag". Rename, merge, colour and delete them on the "Contexts & Tags" page. A tag or context can be put on hold
  ("Hold"), which hides its tasks from Next, Focus and Today, and a tag can be dropped from the tag pickers ("Drop").
  Tags can have one-key shortcuts (Settings, "Tags & planning"): press `'` then the key to filter a list by the tag, or
  `"` then the key to tag the highlighted task.
- **People and delegation.** "Assigned to" takes a name; names you used before and the people on the "People" page are
  suggested. For a task you delegated, set the status to "Waiting for": the field then reads "Waiting on" and the row
  shows the person.
- **Priority.** Settings → General → Priorities chooses the style: "Todoist (P1–P4)" (the default), "Mindwtr
  (Low–Urgent)", "Vikunja (1–5)" or "Your own levels" (two to five named levels). "Show priorities" hides them
  altogether; "Show the badge from" sets the lowest priority that shows on rows.
- **Time estimate**: a preset from 5 minutes to "4hr+", or your own number of minutes. "Time estimates" in Settings →
  General → Priorities turns the field off. "Estimated pomodoros" is a second way to estimate.
- **Energy** (low, medium, high), **Location**, **Colour** and **Progress** (0 to 100% in steps of 10).
- **Can't be completed**: the task has no checkbox, for use as a header or a note in a list.

## Notes, links, files and comments

- **Notes** take Markdown. "Edit" and "Preview" switch between the text and the formatted view; "Notes editor" offers
  "Rich text" with a formatting bar (bold, italic, headings, lists, checklist, quote, code, link, table, image from
  attachments) or plain "Markdown". Type `[[` or use "Link a task" to link another task. With "Show Markdown in task
  names formatted" on, bold, italic, code, strikethrough and links in a title show formatted in lists.
- **Links and files.** Paste a link into "Paste a link and press Enter". "Attach" adds files; you can also drop files
  onto a task. Images can be set as the task's "Cover"; "Record audio" records a voice note. Files up to 5 MB are kept
  inside the task and sync with it. Bigger files stay on the device that added them (limit: Settings → Data → Large
  attachments) unless you sync through a Trellis Sync server or Dropbox, which carry them to your other devices.
- **Comments.** Type in "Add a comment" and press Ctrl+Enter. Type `@` to mention a person. Comments can be edited and
  deleted, take emoji reactions, and can be voice notes. The order switches between "Oldest first" and "Newest first".
- **Activity.** Under the comments, "Activity" lists the task's changes with the filters "All", "Updates" and "Status".

## Relations, dependencies and duplicates

Under "Relations", choose a type, find a task and click it. The types are "Subtask" / "Parent task", "Related",
"Blocking" / "Blocked by", "Precedes" / "Follows", "Duplicate of" / "Duplicates" and "Copied from" / "Copied to". The
other task gets the matching relation.

- A task that is "Blocked by" an open task waits on the "Blocked" page (under More in the sidebar) and comes back to
  Next when the other task is done; a notice says "Now available".
- **Duplicate** copies the dates, repeat, priority, progress, colour, reminders, tags and link attachments. Comments
  and relations are not copied, attached files stay with the original, and the copy of a done task goes to the Inbox. A
  task with subtasks is duplicated with them. Completed rows have a "Duplicate as a new task" button.
- **Merge into…** in the task menu merges one task into another you pick. The kept task takes the other's notes,
  checklist, comments, attachments, links, tags, contexts, tracked time and relations, and any date, priority, estimate
  or assignee it lacks. The merged task goes to the Trash marked "Duplicate of" the kept one. Undo puts both back.

## Time tracking, the focus timer, habits and countdowns

- **Tracking.** Press the play button on a row, "Start tracking" in the panel, or `Y` on the highlighted task. A bar
  shows what is running; the window title shows the time. Starting a parent starts its first open subtask. The panel
  shows the time today and in total against the estimate.
- **Duration…** (or `T`) edits the estimate, today's time and the time on other days. Type durations like `1h 30m`,
  `90m`, `1.5h` or `1:30`. "Track alongside" runs a second timer on another task.
- **Idle time and breaks.** If you were away, Trellis can ask how to count the time: on a task, as a break, split, or
  not at all. Settings also has a break reminder with your own message, sound and pictures, a notice when a task goes
  over its estimate, and a reminder when nothing is tracked.
- **Focus timer.** The Timer button on the Focus list opens a timer with three modes: "Pomodoro" (presets 15/3, 25/5,
  50/10 or custom, with a long break after a number of sessions), "Flowtime" (an open-ended stopwatch) and "Countdown".
  Link it to a task to track that task and to get "Mark task done". "Focus session" in the task panel starts one for
  that task. Settings → Time tracking has the long break, auto-start and ambient sounds. "Row play button starts"
  chooses between "Plain time tracking" and "Pomodoro focus session".
- **Worklog and Finish day.** "Worklog" shows tracked time by year, month, week and day, with an export and a weekly
  timesheet where tracked time can be billable. "Finish day" reviews the day's time. Both can be switched off with
  Settings → Choose how Trellis works → Features → "Worklog and Finish day"; the timer keeps working.
- **Focus stats** charts the time spent in focus sessions per day and per task; you can add, edit and annotate focus
  records.
- **Habits** (under More) are counters with streaks: a click counter, a stopwatch or a repeating reminder, with a
  daily goal, a month calendar and back-filling of past days. A habit can be archived with its history.
- **Countdowns** (under More) count the days until or since a date, optionally every year.
- When time is tracked on one device, your other synced devices show it, with "Track here" and "Stop".

## Templates

"Save as template" in a task's panel saves the task with its checklist, subtasks, tags, contexts, estimate, notes and
repeat. A project's menu has the same for a whole project. Use a template from the "Templates" page (under More), with
`/template:Name` in quick add, or from the New project dialog. When you use one you can pick a date: every date moves
by the same number of days, so the gaps between them stay as saved. The "Template gallery" has ready-made projects to
use as they are or to copy into your templates; it has a switch in Settings → Choose how Trellis works → Features.

## Selecting several tasks, menus and drag and drop

**Selecting.** Press `x` on the highlighted task, Ctrl/Cmd-click rows, Shift-click for a range, long-press on a touch
screen, or use the "Select" button in the list header. Ctrl/Cmd+A selects every row in the list. Changing lists clears
the selection.

**The bulk bar** appears with the selection: "Status…", "Move to…" (a project, an area, a Someday section, "New
project…", "New area…"), "Tags…", "Contexts…", "Dates…" (set or clear due, start or review), time estimate, "Done",
"Export CSV" and Trash. You can ask for a confirmation above a number of tasks with "Ask before changing more than this
many tasks at once" in Settings.

**The task menu** opens with a right-click, the row's Actions button, Shift+F10 or the Menu key. It has Open, Rename,
Complete or Reopen, Today's Focus, "Set status", "Move to project" (with "New project"), "Dates", "Set priority", "Add
context or tag", the subtask and repeat items, "Pin to top", Duplicate, the copy items, Archive, "Cancel task" and
"Move to Trash". With several tasks selected it acts on all of them.

**Drag and drop.**

- Drag rows to reorder a list. Ctrl+Shift+↑/↓ moves the highlighted task up or down and Ctrl+Alt+↑/↓ to the top or
  bottom. A sorted list has to be switched to its default or manual order first.
- Drag a task (or the selection) onto a sidebar entry: a project moves it there, a context adds the context, a status
  list sets the status, "My Day" and "Important" add it there, and "Today", "Tomorrow", "Upcoming" and "Calendar" plan
  it. In Upcoming, drag a task from one day to another.
- **Quick Move**: press `m`, type a list or project name and press Enter.

**On a phone**, swipe a row right for "Complete" and "Focus", or left for "Organize", "Dates" and "Delete".

**Keys** (standard preset; `?` shows them all, and Settings → Keyboard changes the preset or single keys): `a`, `o`
or `q` add a task, `j` / `k` move the highlight, Enter opens, F2 renames, `e` completes or reopens, `S` toggles
Today's Focus, `#` deletes, Ctrl+C copies the titles of the highlighted or selected tasks.

## Completing, archiving and the Trash

- **Complete** with the round button, `e`, or "Done" on a reminder. The notice has Undo. A completion sound can be
  turned on in Settings. When a project runs out of next actions, Trellis can ask for the next one.
- **Reopen** a done task by clicking its button again. **Cancel task** archives it marked as cancelled. **Archive**
  moves a task to Archived, where it is read-only until you choose "Restore to Inbox".
- Settings → Data → Lifecycle: "Archive done tasks after" (never, or 1 to 30 days; 7 by default), "Delete archived
  tasks after" (never by default) and "Keep trash for (days)" (90 by default).
- **Move to Trash** keeps the task until the Trash period ends; the panel shows how many days are left and a "Restore"
  button. On the Trash page you can select items and "Restore" or "Delete for good". A task whose project is in the
  Trash comes back with its project.
- "Confirm before deleting" (Settings → General → Deleting) makes delete buttons and keys ask a second time.

## Undo and history

- Most changes show a notice with "Undo". "Offer Undo after each change" turns the notices off; the keys still work.
- Ctrl/Cmd+Z or `z` steps back through your last 100 changes on this device; Shift+Ctrl/Cmd+Z or Ctrl+Y redoes.
  "Ctrl+Z undoes" in Settings → Choose how Trellis works switches between "Step by step (last 100 changes)" and "Only
  the last action".
- "Show undo history" (Settings → Data, or "Undo history" in the command palette) lists the changes with "Undo to
  here" and "Redo". Undo writes the old values again, so it syncs like any edit; a field changed since on another
  device is left as it is. The history itself is kept per device and is not synced.

## Taskwarrior-style tools

The items marked * are switched with Settings → Choose how Trellis works → Features → "Taskwarrior tools".

| Tool | What it does | Where |
|---|---|---|
| Urgency | A score for every open task from its due date, priority, age, tags, blocking and other weighted reasons. Sort any list by "Urgency", filter with `urgency > 10`, show it on rows | "Urgent" in the sidebar; weights in Settings → General → Urgency |
| Computed (virtual) tags | Filter words such as `+OVERDUE`, `+BLOCKED`, `+ACTIVE`, `+READY`, `+WAITING`, `+TAGGED`. They are worked out, never set by hand | Search and filters; see [views-and-search.md](views-and-search.md) |
| Filter contexts | A named filter that narrows every list; new tasks get what the filter implies | "Filter contexts" in the sidebar, or the command palette |
| Global properties | Your own fields (text, number, date, duration, list of values) on every task, with a default and a row mark | Settings → General → Global properties |
| Colour rules | Colour task rows by state (overdue, due today, blocked …), filter, word, tag or project; earlier rules win | Settings → Appearance → Colour rules |
| Short task numbers | Each list numbers its tasks 1, 2, 3…; type `#12` or `12-15` in Quick Open or a filter | "Short task numbers in lists" in Settings → Data → Taskwarrior |
| Comments under titles | "Show comments under task titles" | Settings → Data → Taskwarrior |
| Several timers | "Track alongside", timers without a task, and each task's time intervals | The task panel; "Active timers" * |
| Reports | A "Report" view for a project or saved filter with chosen columns, formats and sort keys; "Burndown and history"; "Statistics"; "Properties report" | Sidebar, under Extras * |
| User shortcuts | Bind Alt+1 … Alt+9, or any key, to a command, a plug-in command or a script that changes the selected tasks with quick-add words | Settings → Keyboard → User shortcuts * |
| Hooks | Plug-ins can check, change or refuse a task before it is saved | Settings → Integrations → Hooks; see [integrations.md](integrations.md) |

Importing and exporting Taskwarrior data is covered in [import-export.md](import-export.md).
