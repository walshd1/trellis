# Features

Everything Trellis does, one row per feature, grouped by area. Each area links to the chapter of the
[user guide](guide/README.md) that explains it. The list is written from the code; when a feature needs a sync
server, a shared space, an AI provider or one of the apps, the chapter says so. Many groups of features can be
switched off in Settings → Choose how Trellis works → Features.

| Area | Features | Chapter |
|---|---|---|
| [Getting started](#getting-started) | 26 | [guide/getting-started.md](guide/getting-started.md) |
| [Tasks](#tasks) | 125 | [guide/tasks.md](guide/tasks.md) |
| [Views and search](#views-and-search) | 62 | [guide/views-and-search.md](guide/views-and-search.md) |
| [Review and calendar](#review-and-calendar) | 46 | [guide/review-and-calendar.md](guide/review-and-calendar.md) |
| [Projects](#projects) | 101 | [guide/projects.md](guide/projects.md) |
| [Team planning](#team-planning) | 76 | [guide/team-planning.md](guide/team-planning.md) |
| [Pages](#pages) | 94 | [guide/pages.md](guide/pages.md) |
| [Slip box](#slip-box) | 52 | [guide/slip-box.md](guide/slip-box.md) |
| [Whiteboards](#whiteboards) | 42 | [guide/whiteboards.md](guide/whiteboards.md) |
| [Sync and devices](#sync-and-devices) | 38 | [guide/sync-and-devices.md](guide/sync-and-devices.md) |
| [Sharing](#sharing) | 40 | [guide/sharing.md](guide/sharing.md) |
| [Privacy and security](#privacy-and-security) | 26 | [guide/privacy-and-security.md](guide/privacy-and-security.md) |
| [Import and export](#import-and-export) | 31 | [guide/import-export.md](guide/import-export.md) |
| [Integrations](#integrations) | 32 | [guide/integrations.md](guide/integrations.md) |
| [AI](#ai) | 28 | [guide/ai.md](guide/ai.md) |
| [Settings and accessibility](#settings-and-accessibility) | 67 | [guide/settings-and-accessibility.md](guide/settings-and-accessibility.md) |

## Getting started

What Trellis is, where it runs, the layout and the first task. Chapter: [guide/getting-started.md](guide/getting-started.md).

| Feature | What it does | Where |
|---|---|---|
| Four places to run | The same app runs as a claude.ai page, an installed web app, a desktop app (Windows, macOS, Linux) and a mobile app (Android, iPhone, iPad). | See docs/native.md for installing |
| Local-first storage | Tasks are kept on the device (or in your Claude account on the claude.ai page) and nothing is sent anywhere unless you turn on sync or an integration. | Status in the top bar; Settings → About → Your tasks |
| Quick tour | A short walk through capture, lists, the sidebar, task details, search, settings and help; starts by itself once per device on an empty library. | Keyboard help (?) → Quick tour; command palette → Quick tour |
| Empty-lists box | While there are no tasks or projects, offers example tasks or a Getting Started project. | Inbox, Focus and the other main lists |
| Example tasks | Adds a small set of example tasks to your lists, and removes them again in one step. | Empty-lists box → Load example tasks; Settings → Data → Load example tasks / Remove example tasks |
| Getting Started project | Creates a project whose tasks walk you through capturing, processing the Inbox, focus and dates. | Empty-lists box → Start with a Getting Started project |
| Start page | Chooses the view Trellis opens on: Focus, Inbox, Next Actions, My Day, Today or Calendar. | Settings → General → Start page |
| Sidebar | Add task, Inbox and Focus, then foldable groups: Lists, Smart lists, Projects, Organize, Filters and Extras, with Settings at the bottom. | Left side of the window; More tab on a phone |
| Top bar | Search box, storage and sync status, keyboard help and Settings buttons. | Top of the window |
| Task panel | Opens a task's details (dates, checklist, notes, reminders, repeats); Esc closes it. | Click a task, or Enter on the highlighted task |
| Focus mode | Hides the sidebar to leave only the list. | Ctrl+\ (Cmd+\ on a Mac); Esc to leave |
| Phone tab bar | Inbox (with count), Focus, Capture, Review (or a view you choose) and More. | Bottom of the screen on a narrow screen |
| Quick-add bar | Adds a task from one line of text, showing chips for what it understood; Enter adds, Shift+Enter adds and keeps the destination, Ctrl/Cmd+Enter adds and opens the task. | Top of most lists; keys a, o or q |
| Quick-add shorthand | Sets context, tag, project, area, person, dates, priority and notes from tokens typed in the title; six styles to choose from. | Quick-add bar and capture sheet; the bar's ? button lists the tokens; Settings → Quick add |
| List defaults for new tasks | A task added from a list takes that list's defaults, such as due today in Today or waiting in Waiting For. | Quick-add bar of each list |
| Capture sheet | A larger box for a new task that shows where it will go; several lines add one Inbox task per line. | Sidebar → Add task; Capture tab on a phone |
| Paste several lines | Pasting several lines into quick add adds one task per line. | Quick-add bar and capture sheet |
| Sandbox | Fills Trellis with fictional sample data to try things or take screenshots; nothing is saved or synced, with Reset and Exit. | Settings → Data → Sandbox (sample data) → Open sandbox… |
| Command palette | Finds and runs commands, pages, projects, filters, settings and tasks by typing; with a task open it offers actions for that task. | Ctrl+K (Cmd+K on a Mac) |
| Keyboard help | Lists the shortcuts of your preset, the quick-add keys and shorthand, and your own keys. | ? key; ? button in the top bar; Settings → Keyboard → Show all shortcuts |
| Standard keyboard shortcuts | Keys for search, adding, moving, opening, completing, selecting, deleting, status changes, area filters and sync. | Everywhere outside text fields; listed in keyboard help |
| Undo notice | After a change, a notice offers an Undo button. | The notice shown after each change |
| Undo and redo keys | Steps back and forward through your last 100 changes on this device. | Ctrl+Z or z; Shift+Ctrl+Z or Ctrl+Y |
| Undo history | Lists recent actions with what each changed, with Undo to here and Redo. | Settings → Data → Undo history → Show undo history; command palette → Undo history |
| Storage status | Says whether tasks are synced to your account, saved on this device or saved in this browser. | Top bar; Settings → About |
| Backup and restore | Exports all your data as a backup file, and restores one. | Settings → Data → Export backup (JSON) / Restore from backup |

## Tasks

Capturing, dates, repeats, reminders, subtasks, time tracking, bulk changes and the Trash. Chapter: [guide/tasks.md](guide/tasks.md).

| Feature | What it does | Where |
|---|---|---|
| Quick add | Type a task and press Enter; dates, tags, projects and other tokens are read from the text and shown as chips. | The "Add a task" field at the top of most lists |
| Quick-add keys | Enter adds, Shift+Enter adds and keeps the destination, Ctrl/Cmd+Enter adds and opens the task. | Quick-add field and Capture sheet |
| Quick-add syntax styles | Six token styles: Mindwtr (default), Trellis, Vikunja, Todoist, TickTick and Super Productivity. | Settings → Quick add → Syntax style; the `?` button beside the field |
| Shared tokens | `/section:`, `/planned:`, `{deadline}` and `/template:Name` work in every style; a backslash keeps a symbol literal. | Quick-add field |
| Natural-language dates | Words such as "tomorrow", "next fri 3pm", "in 3 days" or "every 2 weeks" set dates, times and repeats. | Quick add; "Detect natural dates" and "Clean up date text" in Settings → Quick add |
| Date words in other languages | Date words are also read in the interface language (29 languages besides English). | Quick add, with a non-English interface language |
| Default due time | A date typed without a time gets a time you choose. | Settings → Quick add → Default due time |
| Token highlighting | Recognised words are highlighted as you type; click one to keep it as plain text. | Settings → Quick add → Highlighting and short syntax |
| Short syntax switches | Turn off one kind of token (tags, dates, priority …) so it stays in the title. | Settings → Quick add → Short syntax switches |
| Token suggestions | Matching projects, tags, contexts and people are suggested while you type a token. | Quick-add field, Capture sheet, task title |
| Re-read tokens on edit | Tokens typed into an existing task's title are applied. | Settings → Quick add → "Re-read quick-add tokens when a title is edited" |
| Destination and Focus star | Pick the Inbox, a project and section or an area, and Today's Focus, for the next task. | Beside the quick-add field |
| Due date, reminder and repeat for the next task | "Add due date", "Remind me" and "Repeat" apply to the task you are about to add. | Under the quick-add field when it has the focus |
| Add bar | Alt+1 to Alt+9: add an existing task here, note, top or list order, project, plan date, tags, estimate, repeat, deadline. | Under the quick-add field |
| Paste several lines | Pasted lines become one task each ("Add N tasks?"), indented lines become subtasks. | Quick-add field, inline new-task fields, Capture sheet |
| Capture sheet | A larger quick-add box that shows where the task will go. | "Capture" (a tab on a phone) |
| Floating + button (Magic Plus) | Click to add a to-do, drag between rows to insert one, drag to the left edge of a project for a heading. | Task lists; switch in Settings → General → Adding and planning |
| Add task above / below | Opens a new-task field next to a task. | Task menu |
| Bookmarklet | A "Save to Trellis" link that opens Trellis with a task filled in from the current web page. | Settings → Integrations → Bookmarklet |
| Page titles for web addresses | A task that is only a web address gets a link and, optionally, the page's title (needs a network connection). | Settings → Quick add → "Fetch titles of linked pages" |
| Default estimate and notes for new tasks | New tasks and subtasks can start with an estimate and notes. | Settings → Quick add → Add bar and title syntax |
| Task panel | A task's details in four groups: Basic, Scheduling, Organization, Details. | Click a task |
| Task editor layout | Open the panel as a side panel, pop-up or in the row; choose section order and visible fields. | Settings → Focus & review → Task editor layout |
| Copy title, details, link, ID, branch name | Copies parts of a task to the clipboard. | Task panel → More actions; task menu |
| Statuses | Inbox, Next action, Waiting for, Someday / Maybe, Reference, Done, Archived. | Task panel → Status; task menu → Set status; keys `s i/n/w/s/d/a` |
| Someday sections | Group Someday tasks into sections. | Task menu → "Move to section…"; bulk bar → Move to… |
| Today's Focus, My Day, Important, Pin | Flags that put a task on the Focus, My Day and Important lists or in a "Pinned" group at the top. | Row buttons, task panel, task menu → "Pin to top" |
| Due date | The deadline, with an optional time. | Task panel → Scheduling |
| Planned date | The day you plan to work on the task; it stays visible. | Task panel → Scheduling; `/planned:` |
| Start / defer date | Hides the task from Focus and Next Actions until that date. | Task panel → Scheduling |
| Start lead | Sets the start a fixed time before the due date. | Task panel → Scheduling |
| Review date | A tickler: the task shows in Review Due on that date. | Task panel → Scheduling |
| End date | Planned end of work, used by the Gantt view. | Task panel → Scheduling |
| Expiry date | The task goes to the Trash or is archived when the date passes. | Task panel → Expires; Settings → Data → Taskwarrior |
| Quick dates | One-click Today, Tomorrow, +2 days, +3 days, Next week, Next month, Clear. | Beside the date fields in the task panel |
| Type a date | Type "next fri 3pm" or "in 3 days" to set the due, planned or start date. | Task panel |
| When | Today, This Evening, Tomorrow, Anytime, Someday or a day sets the planned day. | Task panel → When |
| Suggested days | Shows how busy the next seven days are and marks the lightest. | Task panel; switch in Settings → General → Adding and planning |
| Default times | Dates set without a time get a default time, per due, start and planned. | Settings → Default times |
| Per-task time zone | Fix a task to a time zone or let it float with yours. | Task panel → Time zone |
| Due soon and overdue | Sets the due-soon window and whether past planned dates count as overdue. | Settings → General → Overdue and due soon |
| Reschedule overdue | Moves every overdue task to another day. | "Reschedule" on Today's Overdue group |
| Repeat | Daily, weekdays, weekly, monthly, yearly or custom rules by hour, day, week, month and year, with an end. | Task panel → Scheduling → Repeat; quick add ("every …") |
| Repeat schedule types | Fixed schedule, after completion, add interval to current dates, or defer another. | Task panel → Repeat |
| Skip, pause, detach, cancel series | Skip one occurrence, pause or resume the series, detach one occurrence, or end the series. | Task panel → Repeat; task menu |
| Repeat modes | Keep a done copy, move the same task's dates forward, or add each repeat on its date. | Task panel → Repeat mode |
| If you fall behind | Chooses what happens to missed occurrences. | Task panel → Time tracking section |
| Repeat: next copies | Skip or separate single coming dates, set what new copies get, recreate subtasks. | Task panel → "Repeat: next copies" |
| Occurrences ahead | Creates a number of future occurrences in advance. | Task panel |
| Special repeats | Forgetting-curve reviews (1, 2, 4, 7, 15, 30 days) or yearly on a lunar date. | Task panel → Special repeat |
| Recurring tasks page | Lists every repeating task with its rule and next date. | Sidebar → More → Recurring tasks |
| Reminders | Several absolute or relative reminders per task, with presets and a custom time. | Task panel → Scheduling → Reminders; `r:` token in the Trellis style |
| Automatic start and due reminders | Timed start, due and planned dates remind at their time; per-task mode and repeat after due. | Task panel → Reminders; Settings → Reminders |
| Date-only reminders | Dates without a time remind at a time you choose. | Settings → Reminders → Reminders for dates without a time |
| Reminder cards and snooze | A reminder shows Done, 10 min, 1 hour, Tomorrow and Open. | Top of the app; system notification when allowed |
| Notification history | Lists the reminders and digests that fired on this device. | The bell in the header |
| Turn off every reminder | Silences all reminders and keeps them for later. | Settings → Reminders → All reminders |
| E-mail reminders and digest | The sync server e-mails reminders and a daily digest (needs a Trellis Sync server that can send mail). | Settings → E-mail notifications |
| Subtasks | Nest tasks under a task, fold them, hide done ones, indent and outdent. | Tab / Shift+Tab on a row; task menu → "Make subtask of previous", "Outdent" |
| Sequential subtasks | Only the first open subtask is available. | Task panel → "Subtasks in order …" |
| Complete or trash with subtasks | Offers to complete or trash a task's subtasks with it; can complete a parent with its last subtask. | Notices on completing and deleting; Settings → Subtasks & reviews |
| Estimate roll-up | A parent row shows the sum of its open subtasks' estimates. | Task rows |
| Checklist | Simple steps inside a task, with a count, reorder by drag or keys, and a reset. | Task panel → Details → Checklist |
| Step assignee and due date | Each checklist step can have a person and a due date. | Button on the step in the task panel |
| Promote a step, or add a task to a checklist | A step becomes a task; an Inbox task becomes a step of another task. | "Promote to task" on a step; task menu → "Add to checklist…" |
| Markdown checklists in notes | Checkbox lines in notes show progress and can be checked, unchecked or cleared together. | Task notes |
| Contexts and tags | Add or remove contexts and tags; put them on hold or drop them. | Task panel → Basic; task menu → "Add context or tag"; Contexts & Tags page |
| Tag shortcut keys | One-key shortcuts to filter by a tag or to tag the highlighted task. | Settings → Tags & planning; keys `'` and `"` |
| People and delegation | Assign a task to a person; a "Waiting for" task shows who you are waiting on. | Task panel → Assigned to / Waiting on; People page |
| Priorities | Four priority styles, including your own named levels. | Task panel → Priority; Settings → General → Priorities |
| Energy, location, colour, progress | Extra fields on a task. | Task panel → Organization |
| Time estimate | Preset or custom minutes, or estimated pomodoros. | Task panel → Organization; Settings → General → Priorities → Time estimates |
| Can't be completed | A task without a checkbox, used as a header or note. | Task panel (Todoist style: title starting `* `) |
| Notes with Markdown | Notes in Markdown with a preview, or a rich-text editor with a formatting bar, tables and images. | Task panel → Details → Notes |
| Markdown in task names | Bold, italic, code, strikethrough and links in titles show formatted in lists. | Settings → Formatting in task names |
| Links to other tasks | Type `[[` or use "Link a task" to link a task in the notes. | Task notes |
| Links and files | Attach links and files; images preview and can be the cover. | Task panel → Links & files; drop files onto a task |
| Audio recordings | Record a voice note as an attachment. | Task panel → Record audio |
| Large attachments | Files over 5 MB stay on the device, or travel through a Trellis Sync server or Dropbox. | Settings → Data → Large attachments |
| Comments | Comments with editing, emoji reactions, @mentions and voice notes. | Task panel → Details → Comments |
| Activity | The list of a task's changes, filtered by All, Updates or Status. | Task panel → Activity |
| Relations | Related, blocking / blocked by, precedes / follows, duplicate of, parent / subtask, copied from. | Task panel → Relations |
| Blocked tasks | Tasks blocked by an open task wait on their own page and return when it is done. | Sidebar → More → Blocked |
| Duplicate | Copies a task (with its subtasks). | Task panel → More actions; task menu; button on completed rows |
| Merge into… | Merges one task into another and moves the merged one to the Trash. | Task menu → "Merge into…" |
| Time tracking | A timer per task with time today and in total; edit durations by hand. | Row play button, task panel → Time tracking, keys `Y` and `T` |
| Idle time and break reminders | Asks how to count time away; reminds you to take a break. | Settings → Time tracking |
| Focus timer | Pomodoro, Flowtime and Countdown timers, optionally linked to a task. | Timer button on the Focus list; task panel → Focus session |
| Row play button mode | The row play button starts plain tracking or a Pomodoro session. | Settings → Time tracking → Row play button |
| Worklog, timesheet and Finish day | Tracked time by period with an export, a weekly billable timesheet, and an end-of-day page. | Sidebar; switch: Settings → Choose how Trellis works → Features → Worklog and Finish day |
| Focus stats | Charts of focus time per day and per task; focus records can be added, edited and annotated. | Sidebar → More → Focus stats |
| Tracking on another device | Shows that a timer runs on another synced device, with "Track here" and "Stop" (needs sync). | Banner in the app |
| Habits | Click counters, stopwatches and repeating reminders with streaks, a month calendar and an archive. | Sidebar → More → Habits |
| Countdowns | Days until or since a date, optionally every year. | Sidebar → More → Countdowns |
| Templates | Save a task or project as a template and create copies with shifted dates. | Task panel → Save as template; Templates page; `/template:Name` |
| Template gallery | Ready-made project templates to use or copy. | Templates; switch in Settings → Choose how Trellis works → Features |
| Multi-select | Select tasks with `x`, Ctrl/Cmd-click, Shift-click, long-press, Ctrl/Cmd+A or the Select button. | Any task list |
| Bulk bar | Change status, project, tags, contexts, dates and estimate, complete, export CSV or trash the selection. | Appears with a selection |
| Bulk confirmation | Asks before changing more than a chosen number of tasks at once. | Settings → Bulk changes |
| Task menu | Open, rename, complete, focus, status, project, dates, priority, labels, subtask and repeat items, pin, copy, archive, cancel, trash. | Right-click, the row's Actions button, Shift+F10 |
| Inline rename | Rename a task in its row. | F2 or task menu → Rename; Settings → Keyboard → "F2 renames a task" |
| Drag to reorder | Drag rows, or move the highlighted task with Ctrl+Shift+↑/↓ and Ctrl+Alt+↑/↓. | Task lists in their default or manual order |
| Drag onto the sidebar | Drop tasks on a project, context, status list, My Day, Important, Today, Tomorrow, Upcoming or Calendar. | Sidebar |
| Quick Move | Type a list or project name to move the highlighted or selected tasks. | Key `m` |
| Swipe actions | Swipe right for Complete and Focus, left for Organize, Dates and Delete. | Task rows on a phone |
| Complete and reopen | Complete with the round button or `e`, with Undo; complete as of an earlier time or edit the completion time. | Rows, task panel → More actions |
| Completion sound | A chime on completing, optionally rising for tasks completed in a row. | Settings → Completion sound |
| Cancel and archive | Cancel a task or archive it; archived tasks are read-only until restored to the Inbox. | Task panel → More actions; task menu |
| Lifecycle | Auto-archive done tasks, delete archived tasks, and how long the Trash keeps items (90 days by default). | Settings → Data → Lifecycle |
| Trash | Deleted tasks stay in the Trash with the days left and a Restore button; select to restore or delete for good. | Trash page; task panel |
| Confirm before deleting | Delete buttons and keys ask a second time. | Settings → General → Deleting |
| Undo notices | Most changes show a notice with Undo. | Bottom notices; Settings → Keyboard → "Offer Undo after each change" |
| Multi-level undo and redo | Step back through the last 100 changes on this device and redo them. | Ctrl/Cmd+Z or `z`; Shift+Ctrl/Cmd+Z or Ctrl+Y |
| Undo history | Lists recent changes with "Undo to here" and "Redo". | Settings → Data → Show undo history; command palette |
| Urgency | A weighted score per open task, usable for sorting, filtering and an Urgent view. | Sidebar → Urgent; Settings → General → Urgency |
| Computed (virtual) tags | Filter words such as +OVERDUE, +BLOCKED or +ACTIVE that are worked out, not set. | Search and filters |
| Filter contexts | A named filter that narrows every list and gives new tasks its values. | Sidebar → Filter contexts; command palette |
| Global properties | Your own fields on every task, with defaults and row marks. | Settings → General → Global properties |
| Colour rules | Colour task rows by state, filter, word, tag or project. | Settings → Appearance → Colour rules |
| Short task numbers | Lists number their tasks so `#12` or `12-15` opens or selects them. | Settings → Data → Taskwarrior → "Short task numbers in lists" |
| Comments under titles | Shows a task's comments under its title in lists. | Settings → Data → Taskwarrior |
| Several timers | Track a second task alongside, or run a timer without a task; see the intervals. | Task panel → "Track alongside"; Active timers page |
| Reports, burndown, statistics | A Report view with chosen columns, "Burndown and history", "Statistics" and "Properties report". | Sidebar → Extras; switch: Features → Taskwarrior tools |
| User shortcuts | Bind Alt+1 … Alt+9 or any key to a command, plug-in command or script that changes the selected tasks. | Settings → Keyboard → User shortcuts |
| Task hooks | Plug-ins can check, change or refuse a task before it is saved. | Settings → Integrations → Hooks |

## Views and search

The built-in lists, filters, search, the command palette and the sidebar. Chapter: [guide/views-and-search.md](guide/views-and-search.md).

| Feature | What it does | Where |
|---|---|---|
| Sidebar groups | Pages are grouped (Lists, Smart lists, Projects, Organize, Work, Filters, Extras) with task counts, and each group folds. | Sidebar |
| Area filter | Filters every list except the Inbox to one area, or excludes an area. | Sidebar → the dot beside an area; keys `1`–`9`, `0` clears |
| Choose sidebar entries | Hide pages you do not use and pick which lists sit in Smart lists rather than Extras. | Settings → Appearance → **Show in sidebar**, **Sidebar lists** |
| Today lists choice | Show all three of Focus, My Day and Today in the sidebar, or only one. | Settings → Choose how Trellis works → **Today lists in the sidebar** |
| Start page | Choose the page Trellis opens on, including a saved filter. | Settings → General → **Start page**; **Set as home** on a saved filter |
| Fourth phone tab | Choose the page on the fourth tab of the phone tab bar. | Settings → Appearance → **Fourth tab on phones** |
| Inbox | Lists everything captured and not yet clarified, with items that came back from incubation. | Sidebar → **Inbox** (`g` then `i`) |
| Focus page | Shows Today's Focus (a limited list of chosen tasks), then today's tasks, next actions, reviews due and upcoming. | Sidebar → **Focus** (`g` then `f`) |
| Today's Focus limit | Caps how many tasks can be in Today's Focus (1 to 20). | Settings → Focus & review → **Today's Focus limit** |
| Focus only | Folds every section of the Focus page except Today's Focus. | Focus → **Focus only** |
| Saved Focus filters | Keeps the current filters, date range, sort and grouping of the Focus page under a name, shown as chips. | Focus → **Filters** → **Saved filters** |
| Next Actions | Lists every task you could do now, grouped by context by default. | Sidebar → Lists → **Next Actions** (`g` then `n`) |
| Waiting For | Lists delegated tasks by person, with follow-ups due first. | Sidebar → Lists → **Waiting For** |
| Someday / Maybe | Holds parked ideas in sections you can add, plus incubated items and parked projects. | Sidebar → Lists → **Someday / Maybe** |
| Reference | Lists notes that need no action, with its own search box. | Sidebar → Lists → **Reference** |
| My Day | A list you fill for today, with suggestions, that starts fresh every morning. | Sidebar → Smart lists → **My Day** |
| Today | Shows overdue tasks, tasks for today, planned tasks and this evening. | Sidebar → Smart lists → **Today** |
| Reschedule overdue | Moves every overdue task to today, tomorrow, next week or a chosen date, keeping each time of day. | Today → **Reschedule** on the **Overdue** heading |
| Tomorrow | Shows tasks due, planned or starting tomorrow. | Sidebar → Smart lists → **Tomorrow** |
| Upcoming | Shows one group per day for the next 7, 14 or 30 days or your own range, with calendar events and future repeats. | Sidebar → Smart lists → **Upcoming** |
| Day board | Shows Today or Upcoming as one column per day with a capacity line; drag cards between days. | Today / Upcoming → **Board** |
| Important | Lists starred tasks. | Sidebar → Smart lists → **Important** |
| Planned | Lists every open task with a date, in buckets from Earlier to Later. | Sidebar → Smart lists → **Planned** |
| All | Lists every open task grouped by project. | Sidebar → Smart lists → **All** |
| Anytime | Lists everything you could do now by project, with an Available / Remaining / First available switch. | Sidebar → **Anytime** |
| Forecast | Shows a 14-day strip with counts, and each day's events and due, planned, deferred and repeating tasks. | Sidebar → Smart lists → **Forecast** |
| Forecast tag | Shows the open tasks of one tag on today in Forecast. | Tag **Details** → **Forecast tag** |
| Projects outline | Shows every project with its action groups and actions. | Sidebar → Smart lists → **Projects outline** |
| Focus on projects | Limits every list except the Inbox to the areas and projects you tick, until you clear it. | Projects outline → **Focus…** |
| Due soon | Lists overdue tasks and tasks due within a window you set. | Sidebar → Extras → **Due soon** |
| Blocked | Lists tasks waiting on another open task. | Sidebar → Extras → **Blocked** |
| Urgent | Lists open tasks by urgency score, with weights you can change. | Sidebar → Extras → **Urgent**; Settings → General → Urgency |
| Shared filters | Filter a list by contexts, tags, energy, time available, project, area, priority and due date. | **Filters** button on Focus, Next Actions, Board, Today, Upcoming, projects, Search |
| Save as view | Makes a board in list layout from the current filters. | Today / Upcoming / project → **Filters** → **Save as view** |
| Sort and group | Sort a list by date, priority, estimate, title or urgency, group it, reverse it and set density. | **View** button on a list |
| Default list order | Sets the order lists use when no sort is chosen. | Settings → Choose how Trellis works → **Default list order** |
| Tag bar | Filters the list on screen to one tag, with optional one-key shortcuts per tag. | Row of tag chips above a list; `'` to jump |
| Print or email a list | Prints the current list or opens a mail draft with it as text. | **Print list** / **Email list** in a list's header |
| Status board | A kanban of all tasks with columns Inbox, Next, Waiting, Someday and Done; dragging changes status. | Sidebar → Organize → **Board** |
| Rule boards | Boards whose panels fill by rules on tags, project, done state, dates and time; dropping a task makes it match. | Sidebar → Extras → **Boards** |
| Eisenhower matrix | A preset board with Do, Schedule, Delegate and Eliminate panels from the tags urgent and important. | Boards → **Eisenhower matrix** |
| Kanban preset | A preset board with To Do, In Progress and Done panels. | Boards → **Kanban** |
| Planner | Shows 3 to 14 coming days side by side with an Unplanned tray and capacity per day; drag tasks to plan them. | Sidebar → Extras → **Planner** |
| Search | Finds tasks and projects by words in title, notes and comments, or by a filter query. | Search box in the top bar (`/`) |
| Search operators | Terms such as `status:`, `@context`, `tag:`, `project:`, `due:<=7d`, `-` and `OR`, or comparisons such as `priority >= 3 && dueDate < now+7d`. | Search box; saved filter query |
| Search filters panel | Narrows results by status, scope (tasks or projects), location, and whether done or archived tasks count. | Search → **Filters** |
| Search syntax style | Chooses what the short symbols (`#`, `+`, `@`) mean in search and filters. | Settings → Choose how Trellis works → **Search and filter syntax** |
| Trash in search | Shows matches from the Trash below the results, each with Restore. | Settings → Choose how Trellis works → **Show deleted tasks in search** |
| Saved filters | Keeps a query as a sidebar list with its own list, kanban, table and gantt views. | Sidebar → Filters → **New filter**; Search → **Save as filter** |
| Filter builder | Builds a filter query from rows of field, condition and value without typing. | New / edit filter dialog → **Filter builder** |
| Filter autocomplete | Suggests field names, operators, tags, projects and people while you type a filter query. | Filter query fields |
| Perspectives | Narrows a saved filter to available, remaining or first available tasks, and orders filters in the sidebar. | Saved filter page → availability switch, ↑ ↓ |
| Filter notifications | Notifies you when a task enters a saved filter, or with a daily summary, while the app is open. | Saved filter page → **Notify me** |
| Filters page | Lists every saved filter with its query, a colour and the favourite star. | Sidebar → Extras → **Filters** |
| Command palette | Runs commands, opens pages and finds tasks by typing; acts on the open task. | `Ctrl/Cmd+K` |
| Palette scoped search | A leading symbol searches only projects, labels, contexts, people or a priority, following the quick-add style. | Command palette |
| Quick Open | Jumps to a project, page, tag or perspective, with recent places first. | `Ctrl/Cmd+O` |
| Contexts & Tags page | Adds, renames, colours and deletes contexts and tags everywhere at once, and browses tasks by them. | Sidebar → Organize → **Contexts & Tags** |
| Context filter | Saves a selection of contexts or tags as a saved filter. | Contexts & Tags → **Save as Context filter** |
| Tag list and details | Shows a tag's tasks including nested tags, and sets its description, parent, favourite and Forecast tag. | A tag's page → **Details** |
| People | Keeps the names you delegate to, with a note, a link and their open tasks. | Sidebar → Extras → **People** |
| Trash | Holds deleted tasks and projects for a set number of days, with restore and delete forever. | Sidebar → Extras → **Trash**; Settings → Data → **Keep trash for (days)** |

## Review and calendar

The daily and weekly review, the planner, the calendar and focus. Chapter: [guide/review-and-calendar.md](guide/review-and-calendar.md).

| Feature | What it does | Where |
|---|---|---|
| Mind sweep | Shows trigger lists and sends everything you write, one item per line, to the Inbox. | Inbox → **Mind sweep** |
| Paste list | Turns pasted text or a .txt file into tasks, one per line, with a preview to check first. | Inbox → **Paste list** |
| Process inbox (clarify) | Walks through the Inbox one item at a time with guided questions: actionable, project, two minutes, delegate, organise. | Inbox → **Process inbox** |
| Clarify modes and steps | Chooses Guided or Quick clarify and which questions are asked. | Settings → Focus & review → **Clarify (process inbox)** |
| Incubate | Parks an item until a date, when it returns under Back to clarify. | Process inbox → **What is it?** |
| AI suggestion in clarify | Suggests how to file an Inbox item; needs an AI provider. | Process inbox |
| Next-action prompt | Asks for the next action, or shows a notice, when a project runs out of next actions. | Settings → Choose how Trellis works → **When a project runs out of next actions** |
| Review page | Shows the daily and weekly review cards, when each was last done, and counters of where your system stands. | Sidebar → Organize → **Review** |
| Daily review | A short wizard: today, Inbox, Waiting For, pick Today's Focus, complete. | Review → **Daily review** |
| Weekly review | A wizard over Inbox, stale items, calendar, Waiting For, optional contexts, projects and Someday / Maybe. | Review → **Weekly review** |
| Contexts step | Adds a step to the weekly review that checks each context's tasks. | Review → **Review contexts in the weekly review** |
| Stale items | Lists tasks untouched for 14 days or more and quiet projects, to keep, park, archive or break down. | Weekly review → Stale items |
| Weekly summary and reflection | Ends the weekly review with the week's numbers and an optional reflection drawn on a card you can share. | Weekly review → last step |
| Review reminders | Sends a morning briefing, an evening review reminder and a weekly review reminder. | Settings → Reminders |
| Project review | Brings each project back on its own review interval. | Sidebar → Extras → **Project review** |
| Check-ins | Now and then asks one short question that keeps the list up to date: all steps ticked, is it done? A timer left running? What of today got done while you were away? At most three a day unless you choose more. Off until you switch it on. | Settings → Focus → **Check-ins and rewards** |
| Check-ins for work outside Trellis | Desktop app: after you answer an e-mail, work on a document or leave a call, asks whether that was an update to a task (and which), a new task, or a two-minute task. Reads window titles of the kinds you choose, on your computer only. | Settings → Focus → **Check-ins and rewards** → **Work outside Trellis** |
| Rewards | A garden that grows with finished tasks, hidden rewards to come across, and treats of your own that turn up by surprise. Nothing is lost on a day off, and ticking and unticking gains nothing. Off until you switch it on. | Settings → Focus → **Check-ins and rewards**; sidebar → **Garden** |
| Coach | Suggests one task to do now with the reason, and starts a five-minute timer on it. Off until you switch Coaching mode on. | Sidebar → Extras → **Coach** |
| Decide on neglected tasks | Asks five questions of a task untouched for a month (still needed, what if never done, by when, right person, next action) and archives it, hands it off to someone else (the whole task becomes theirs), moves it to Waiting For (still yours, waiting for input), gives it a next action, or offers Someday only when the answers allow it. | Coach → **Decide on neglected tasks** |
| Energy and nudges | Offers a small task when your energy is low and the one you put off when it is high; suggests a break after fifty minutes of focus, closing the day in the evening and stopping at night. Can be switched off. | Coach; Focus page |
| Sharpen vague tasks | Finds one-word and vague task titles and asks what exactly you will do. | Coach → **Sharpen vague tasks** |
| Limits on the list and on work in progress | Reminds you when the list passes a size you set (one in, one out) and when more tasks are started than your limit; offers a started task before a new one. | Coach → **Your limits**; **Finish what is started** |
| Slack in the day plan | Plans 70% of your hours and leaves the rest for what comes up. | Coach → **Plan the day**; **Your limits** |
| Follow-up dates for Waiting For | Asks when you will check on each thing you are waiting for. | Coach → **Set follow-up dates** |
| Someday review | Brings back Someday tasks untouched for three months: keep, make active or let go. | Coach → **Review Someday** |
| What works for you | Shows whether your list is growing, how much of your day plans got done, and how often each coach technique was followed by a finished task. | Coach → **What your history says** |
| Picture it, then plan | Records the best outcome, the obstacle in you and an if-then plan on a task. | Coach → **Picture it, then plan** |
| One-minute reset | Guides six slow breaths, then a move away from the screen. | Coach → **One-minute reset** |
| Close the day | Shows what got done, moves what is left to tomorrow or off the plan, and sets tomorrow's first task. | Coach → **Close the day** |
| Unstick a task | Asks what is in the way of a task you keep putting off, then adds a first step and an if-then plan, or moves it to Waiting For or Someday. | Coach → **Unstick a task**; **I'm stuck on this** |
| Build a habit | Turns something you want to do regularly into a small action tied to a daily cue, saved as a habit. | Coach → **Build a habit** |
| Plan the day (coach) | Proposes a short list for today (1-3-5, six in order, or one frog and two more) and warns when it will not fit your hours. | Coach → **Plan the day** |
| Hand to AI | Shows which tasks an AI assistant could draft, which it can only prepare and which need you, and copies a prompt. Nothing is sent. | Coach → **Hand to AI** |
| Sort by importance | Asks whether each task matters and reads urgency from its date; sets the tags the Eisenhower board uses. | Coach → **Sort by importance** |
| The vital few | Helps pick the fifth of a list that carries most of the result and marks it important. | Coach → **The vital few** |
| Methods and quiz | Explains nineteen self-organisation and behaviour-change methods, with how well each is studied, and suggests three from a short quiz. | Coach → **The methods** |
| Agendas | Collects what to raise with a person or at a meeting until the next session. | Sidebar → Extras → **Agendas** |
| Agenda capture | Puts a task on an agenda through its context in quick add, or through Add to agenda… on any task. | Quick add; task menu → **Add to agenda…** |
| Agenda templates | Starts an agenda from built-in or your own sections and standing items. | Agendas → **Templates** |
| Finish meeting | Keeps a dated record of the session and rolls undiscussed items over to the next one. | Agenda → **Finish meeting** |
| Agenda minutes | Drafts minutes and actions from a transcript or recording; needs an AI provider. | Agenda → **Minutes and actions** |
| Calendar page | Shows deadlines, start dates, planned days, time blocks, repeats and subscribed events. | Sidebar → Organize → **Calendar** |
| Calendar modes | Month, Week (2 to 7 days), Day, Schedule (60-day list) and Year views. | Calendar toolbar |
| Time blocking | Shows timed tasks as blocks you can drag to move and resize, with keyboard equivalents. | Calendar → Week / Day |
| Plan next actions | Lists unscheduled actions for a day and schedules one in the earliest free slot or by dragging. | Calendar → **Plan** |
| Flow my day | Lays out today's unscheduled tasks in your free time. | Calendar → Week / Day → **Flow my day** |
| Future repeats | Shows coming occurrences of repeating tasks as previews. | Calendar, Upcoming, Forecast; Settings → Calendar |
| Week start | Sets the first day of the week to Monday, Sunday or Saturday. | Settings → Calendar → **Week starts on** |
| Week numbers | Shows ISO or regional week numbers in the calendar. | Settings → Calendar → **Week numbers** |
| Public holidays | Marks the holidays of a chosen country, and your own days off, in the calendar. | Settings → Calendar → **Show public holidays**, **Holiday calendar**, **Add a day off** |
| Lunar dates | Shows Chinese lunar dates, lunar festivals and solar terms in the calendar. | Settings → Calendar → **Show Chinese lunar dates** |
| Calendar subscriptions | Shows the events of an iCal URL or an imported .ics file, read-only, and counts them as busy time. | Settings → Calendar → **Calendar subscriptions (iCal URL)** |
| Calendar toggles | Shows or hides each subscribed calendar on the calendar page. | Calendar → **Calendars** chips |
| Make task from event | Copies an event's title, time, location and notes into a new task. | A calendar event → **Make task** |
| Work hours | Sets work start and end and a lunch break, used for capacity and free time. | Settings → Time tracking → **Work hours** |
| Capacity | Shows planned time against free time per day. | Calendar (Week / Day), Planner, day board |
| Focus timer | A Pomodoro, Flowtime or Countdown timer that can be linked to a task and tracks time on it. | Focus → **Timer** |
| Focus sound | Plays a ticking clock, white noise, brown noise or rain, optionally only during focus sessions. | Focus → **Focus sound** |
| Focus notes | A notes box for the task in focus that saves to the task. | Focus page |
| Focus statistics | Charts time spent in focus sessions by day and task, with a note per session. | Sidebar → Extras → **Focus stats** |
| Focus mode | Hides the sidebar so only the current page shows. | `Ctrl/Cmd+\` |
| Summary | A text report of tasks completed in a period, grouped by list or date, to copy, share or download; has a Features switch. | Sidebar → Smart lists → **Summary** |
| Progress | Shows done today against a daily goal, streak, totals, growth level and a 7-day chart. | Sidebar → Extras → **Progress** |
| Daily goal | Sets how many completed tasks a day count as the goal. | Settings → Focus & review → **Daily goal** |
| History | Lists finished tasks by day and month, archived tasks and completed projects, with restore. | Sidebar → Extras → **History** |
| Logbook timing | Chooses when completed items leave their lists: immediately, daily or manually. | Settings → General → **Logbook** |
| App icon badge | Shows a count (Today, Inbox, Overdue, Flagged …) on the installed app's icon. | Settings → Appearance |

## Projects

Projects and areas, sections, boards, tables, Gantt, properties and objects. Chapter: [guide/projects.md](guide/projects.md).

| Feature | What it does | Where |
|---|---|---|
| Projects | An outcome with its own page, tasks, colour, dates, tags and support notes. | Projects page → New project |
| Projects page | Lists every project by area with progress, next action, due and review dates and tags. | Projects page (All projects on a project page) |
| Project status filter | Switches the list between Active, Waiting, Someday and Archived, each with a count. | Projects page, top bar |
| Project search and tag filter | Filters project rows by name, tag or next action, or to one tag. | Projects page: Search projects, Tags |
| Reorder projects | Drag a project row to set its order inside an area. | Projects page |
| Priority projects | Stars up to five projects as priority projects. | Star button on a project row; project More menu |
| Favourite projects | Shows a project at the top of the sidebar. | Project dialog; project More menu |
| Project identifier | A short code that numbers the project's tasks, such as MOVE-1. | Project dialog → Identifier |
| No next action warning | Marks an active project that has no available next action. | Projects page row; chip on the project page |
| Single-action list | Marks a project as a holder for loose tasks that is never reported as stalled. | Project dialog |
| Areas | Group projects by part of life or work, with a name and colour. | Projects page → New area; area chip → Edit area |
| Nested areas | Puts an area inside another area, to any depth, with folding. | Area dialog → Inside |
| Area page | Shows an area's own to-dos, its projects and its pages, with quick add. | Click an area name in the sidebar |
| Duplicate area | Copies an area to start a similar one. | Area page → Duplicate area |
| Area filter | Limits lists to selected areas or excludes areas. | Filter button beside each area in the sidebar, or one switcher (Settings) |
| Delete area | Removes an area and keeps its projects under No area. | Area dialog → Delete area |
| Sub-projects | A project inside a parent project. | Project More menu → Create sub-project; Parent project in the dialog |
| Sidebar drag to reorder and nest | Drag projects in the sidebar to reorder them or make sub-projects, and drag areas to reorder. | Sidebar |
| Hide from sidebar | Keeps a project off the sidebar without archiving it. | Project page → Hide from sidebar |
| Project menu | Open, edit, add a task, star, favourite, complete, archive, duplicate, convert, trash. | Right-click a project in the sidebar or Projects page; ⋯ on a row |
| Complete project | Finishes a project, choosing what happens to open tasks, then shows a summary. | Project More menu → Complete project |
| Complete on last action | Completes a project when its last action is done. | Settings → General → Completing projects; project dialog |
| Cancel and reactivate project | Cancels a project with its open tasks, or reopens a finished one. | Project More menu |
| Archive project | Makes a project and its sub-projects read-only until unarchived. | Project More menu → Archive |
| Duplicate project | Copies a project with views, sections, tasks and sub-projects, with tasks reset. | Project More menu → Duplicate |
| Convert project to section | Moves a simple project's tasks into a new section of another project. | Project More menu → Convert to section… |
| Delete project | Moves a project and its sub-projects to the Trash, keeping or trashing its tasks. | Project More menu → Delete; setting "When a project is deleted" |
| Project header | Shows progress, status, area, parent, tags, dates and support notes. | Top of a project page |
| Project cover | A colour, gradient or image banner across the top of a project. | Project More menu → Add cover… |
| Flow modes | Parallel, sequential across sections, sequential within sections, or per section. | Project dialog; list view toolbar |
| Sections | Split a project's list into named groups that can be moved, renamed and deleted. | List view → + Add section |
| New heading shortcut | Adds a heading above the highlighted task or at the end of the project. | Alt+Shift+N in a project |
| Section notes | Notes kept on a section. | Section heading |
| Archive heading | Completes a section's tasks and moves it to History; it can be unarchived. | Section heading; "Archived sections" at the bottom of the project |
| Convert heading to project | Turns a heading and its tasks into a project. | Section heading |
| Columns layout | Shows a project's sections side by side on this device. | List view toolbar → Columns |
| Views | Several views per project or saved filter, each with its own filter. | Tabs on a project page; Views button |
| Manage views | Add, rename, filter, reorder, duplicate and delete views. | Views button; project More menu → Manage views |
| View filter | Limits a view to tasks that match a filter query, including property values. | Views dialog → filter field |
| List view | Tasks under sections with sorting, references and a completed toggle. | Project page → List |
| List sorting | Sorts by manual order, title, dates, priority, % done, created or updated. | List view → Sort |
| Group by | Groups a list, board or table by a field or a property. | View toolbar → Group by |
| Kanban view | Cards in columns with drag and drop. | Project page → Kanban |
| Kanban columns | Add, rename, move, collapse, colour and delete columns. | Column menu (⋯); + Add a column |
| WIP limit | Caps the number of cards in a column. | Column menu → WIP limit |
| Done and default columns | Completes cards moved into the done column and sends new tasks to the default column. | Column menu |
| Section columns | Uses the project's sections as board columns. | Board → Columns: Status / Sections |
| Filter-based buckets | Fills each board column from its own filter. | Column menu → Filter-based buckets |
| Card properties and cover | Chooses the fields shown on cards and the card cover image. | Board or gallery toolbar → Card properties |
| Table view | A grid of tasks with editable cells and keyboard navigation. | Project page → Table |
| Table columns | Show, hide, reorder, resize and wrap columns. | Table toolbar → Columns; drag headers |
| Table sorting | Sorts by one or several columns. | Click a column header; Shift-click for a second sort |
| Column calculations | Counts, sums, averages, percentages and earliest or latest dates per column. | Bottom row of the table → Calculate |
| Export a view | Saves the view as CSV, XLSX or another format. | Table toolbar → Export CSV, Export XLSX, Export… |
| Gantt view | Dated tasks as draggable bars with dependency arrows and conflict marks. | Project page → Gantt |
| Gantt zoom and range | Sets day, week or month zoom, the date range and whether undated tasks show. | Gantt toolbar |
| Gantt keyboard | Moves and resizes a focused bar with arrow keys. | Gantt view |
| Calendar view | A month grid of the project's tasks, with drag to plan. | Project filter bar → Calendar; Views dialog |
| Calendar date property | Chooses which date places tasks and hides weekends. | Calendar view → Date property, Hide weekends |
| Gallery view | Tasks as cards in a grid with covers. | Views dialog → Gallery |
| Feed view | Tasks as posts, newest first, with a post box. | Views dialog → Feed |
| Form view | A form that adds a task to the project, with chosen questions. | Views dialog → Form; Edit form |
| Form logic | Shows a question only when an earlier answer matches. | Form view → Edit form → Logic |
| Chart view | A bar, pie or line chart of counts, sums or averages by group. | Views dialog → Chart |
| Custom properties | Your own fields on every task of a project. | View toolbar → Properties; + in a table header |
| Property types | Text, number, select, multi-select, date, date range, checkbox, URL, email, phone, checklist, person, relation, object, files, rollup, formula, rating, progress bar, auto-number, button, duration and system types. | Properties dialog → Property type |
| Number formats | Plain, thousands separator, percent or currency, with decimal places. | Properties dialog → property settings |
| Select options | Named, coloured, reorderable options. | Properties dialog → property settings |
| Relation property | Links a task to tasks in any project or one project. | Properties dialog |
| Rollup property | Calculates over the tasks a relation links to. | Properties dialog |
| Formula property | Works a value out from other fields with operators and functions. | Properties dialog → Formulas |
| Button property | A button on each row that marks done, sets a date, assigns, duplicates or opens. | Properties dialog |
| Change property type | Converts the values that fit when a property's type changes. | Properties dialog |
| Project comments | Notes for the whole project. | Project page → Comments |
| Project bookmarks | A bar of web and email links on the project. | Project page → Bookmarks |
| File and command bookmarks | Bookmarks that open a file or run a command after confirmation (desktop app only), on the computer where you added them and on computers you linked to it. | Project page → Bookmarks → Add file or command |
| Project templates | Saves a project with sections, tasks and dates, and creates copies with shifted dates. | Project More menu → Save as template; Templates page; New project → From template… |
| Template gallery | Ready-made project templates. | Templates page; switch in Settings → Choose how Trellis works → Features → Template gallery |
| Milestones | Dated markers in a project with their own progress, drawn as diamonds. | Project page → Project settings → Milestones; Milestone field in task details |
| Timeline | Projects and dated tasks across time with day, week and month zoom. | Sidebar → Timeline |
| Activity | A feed of everything added, completed, changed and deleted. | Activity page; switch in Settings → Choose how Trellis works → Features → Activity |
| Workspaces | Separate sets of projects, areas and tasks. | Settings → Data → Workspaces; picker at the top of the sidebar |
| Move between workspaces | Moves a project and its tasks to another workspace. | Project page → Workspace menu |
| Search all workspaces | Widens search to every workspace. | Search page and command palette toggle |
| Workspace sync and settings | Gives a workspace its own sync target, credentials or settings. | Settings → Data → Workspace sync and settings |
| Object types | Every page, task, project and file has a type; you can add your own. | Sidebar → Objects → Types; command palette → New object type |
| Library | Lists all objects, types and properties. | Sidebar → Objects → All objects |
| Change type | Changes an object's type. | Type chip under an object's title |
| Property library | Properties shared by projects and types, added per object or per type. | Library → Properties; Add property on an object |
| Featured properties and description | Shows chosen properties or a description under an object's title. | Object header |
| Object templates | Saves an object as a template of its type. | Page More menu → Use as template; type page |
| Default object type | The type that Ctrl+N and New object create. | Settings → General → Default object type |
| Object views | Grid, list, gallery, Kanban, calendar, timeline and graph views with filters and sorts. | Type pages, Library, queries and collections |
| Queries | Live lists of objects by type and conditions; can be turned into a collection. | Command palette → New query (set) |
| Sidebar widgets | Pins a type, query, page or collection in the sidebar as a link, list, compact list or tree. | Add to sidebar as a widget; Edit widgets under Objects |
| Date pages | Lists what was created, edited, due and mentioned on a day. | Command palette → Today's date page |
| Related objects | Lists what an object links to and what links to it. | Command palette → Related objects |
| Graph of all objects | Shows objects as nodes with links, relations and collection membership. | Sidebar → Objects → Graph |
| Set as homepage | Makes an object, query or type page the page Trellis opens on. | Page More menu; command palette |
| Files library | Lists every attachment as a File object with preview, usage and properties. | Sidebar → Objects → Files |
| PDF pages and highlights | Goes to a PDF page, links to it and keeps quoted passages with page numbers. | A PDF's file page → Pages and highlights |

## Team planning

Work items, states, cycles, modules, intake, dashboards, analytics and rules. Chapter: [guide/team-planning.md](guide/team-planning.md).

| Feature | What it does | Where |
|---|---|---|
| Work item keys | Each task of a project with an identifier has a key such as WEB-12 that can be copied. | Key chip at the top of the task panel; command palette "Copy task ID" |
| Copy a git branch name | Copies a branch name built from the task's key and title, which pull requests are matched by. | Link button beside the key chip in the task panel |
| Keys as links and "Mentioned in" | A key typed in notes or a comment becomes a link, and the named task lists where it is mentioned. | Task notes and comments; "Mentioned in" section of the task panel |
| Workflow states | A project's own states in five groups (Backlog, Unstarted, Started, Completed, Cancelled), tied to the task status. | Project settings → States → "Use workflow states"; "State" in the task panel's Planning section |
| Custom states | Add, rename, recolour, reorder, delete states and choose the default one. | Project settings → States |
| Workflow rules | Says which state may follow which and which moves need a comment. | Project settings → Workflow rules |
| Work item types | Types such as Bug or Story with an icon, their own properties and required properties. | Project settings → Work item types; "Type" in the task panel |
| States per type | Limits which of the project's states each work item type uses. | Project settings → States per type |
| Estimates | Points, categories or hours per project, from templates or your own 2 to 6 values. | Project settings → Estimates; "Estimate" in the task panel |
| Cycles | Time-boxed sprints for all projects or one project, with drafts, archive and delete. | Sidebar → Cycles (g c); "New cycle" (n c) |
| Cycles on a schedule | Keeps a set number of upcoming cycles ready, with a length, start weekday and gap. | Cycles page → "Create cycles on a schedule" |
| Plan this cycle | Backlog and cycle side by side with running task and point totals; move by button or dragging. | Cycle page → "Plan this cycle" |
| Cycle roll-over | Moves unfinished tasks to the next cycle, automatically or with a transfer button. | Cycles page → "Move unfinished tasks to the next cycle automatically"; cycle page → "Transfer n incomplete tasks" |
| Burndown | Ideal and actual remaining work per day, in tasks or points, with a scope line when tasks were added late. | Cycle page → Burndown |
| Cycle scope report | Counts tasks planned at the start, added later, removed, completed, open and carried over. | Cycle page → Scope (shown when the scope changed) |
| Velocity | What finished cycles completed, with the average of the last three. | Cycles page → Completed group → Velocity card |
| Capacity hint | Compares a cycle's plan with what recent cycles completed and says when it is more than usual. | Cycle page → Progress card; planning panel |
| Cycle and module breakdown | Done and total by assignees, labels or states, by count or estimate points. | Cycle or module page → Breakdown panel |
| Views on cycle and module pages | List, board, table, Gantt and calendar views of a cycle's or module's tasks. | Cycle or module page → view tabs, "Add a view…" |
| Modules | Groups of tasks for a feature, with status, dates, lead, members and links; a task can be in several. | Sidebar → Modules (g m); "New module" (n m); "Modules" in the task panel |
| Releases | Marks a module as released and writes Markdown release notes from its tasks. | Module page → Release block |
| Milestones | Dated markers in a project with their own progress, drawn as diamonds on the Gantt and Timeline. | Project settings → Milestones; "Milestone" in the task panel |
| Epics | A built-in type whose progress rolls up from its sub-items. | Task panel → Type → Epic; sidebar → Epics |
| Initiatives | Goals above projects and epics with status, lead, dates and rolled-up progress. | Sidebar → Initiatives → "New initiative" |
| Initiative targets | A measurable target (number, money, yes / no or linked work) with progress. | Initiative page → Target → "Set a target" |
| Display menu | Group by, sub-group by, order by, show empty groups, show sub-work items and display properties, saved per view. | Display button on project, saved-filter, cycle and module views |
| Filters menu | Chips for state, state group, priority, assignees, labels, cycle, module and estimate, "My items" and date ranges. | Filters button on the same views |
| Saved views from filters | Saves the applied filters as a view of the project or as a workspace view. | Filters menu → "Save as view" / "Save as workspace view" |
| Planning columns and bulk edit | State, Assignees, Points, Cycle, Modules, Parent, Sub-items and Type columns, and bulk changes for selected tasks. | Table views; the bulk bar when tasks are selected |
| History queries | `was:` and `changed:` words in filter and search queries, answered from a task's change log. | Filter and search queries |
| Board column actions | Sort a column once, move all its cards, archive all its cards, and see its points total. | Column menu on a board with its own columns |
| Votes | A vote button on tasks and sorting a view by votes. | Task panel; sort menu of a project view → Votes |
| Intake triage | Snooze, mark as duplicate or decline a task in the Inbox. | Task panel → Intake section (Inbox tasks) |
| Public intake form | A web form whose answers arrive in the Inbox; needs a sync server and the Publishing feature. | Project → Share → "An intake form: answers arrive in the Inbox" |
| Similar tasks while adding | Lists up to three open tasks with similar titles under quick add. | Quick-add field → "Similar tasks:" |
| Extra relation kinds | Starts before/after, Finishes before/after, Implements/Implemented by. | Relations in the task panel |
| Dependency-driven dates | Lag days between linked tasks, date conflicts, "Move after it", and moving followers with a task. | Task panel → Dependencies; Gantt toolbar → "Move the tasks that follow too" |
| Unblocked notices | A task freed by a completed blocker gets a notification. | Sidebar → Notifications |
| Baselines | A snapshot of planned dates shown as a strip under each Gantt bar with the difference in days. | Project Gantt toolbar → "Set baseline" / "Update baseline" / "Clear baseline" |
| Critical path and slack | Outlines tasks with no slack and draws each other task's slack. | Project Gantt toolbar → "Critical path" |
| Link by dragging on the Gantt | Drag a bar's handle onto another bar to make it precede that task. | Round handle after a Gantt bar |
| Gantt image and print | Saves the Gantt as an SVG file or prints it alone. | Project Gantt toolbar → "Save as image", "Print" |
| Analytics tiles and bar chart | Counts by state group and a bar chart with a chosen X axis, by task count or points. | Sidebar → Analytics (g a) |
| Custom analytics | Stacked bars with a segment, a table, and CSV and XLSX export; needs "Home, analytics and dashboards". | Analytics → Custom analytics |
| Cumulative flow | Tasks per state group at the end of each day over 14, 30 or 90 days. | Analytics → Cumulative flow |
| Workload | Open work per assignee per week in hours, points or tasks, against a weekly capacity. | Analytics → Workload |
| Time in each state | Time a task sat in each state, with lead time and cycle time. | Task panel → "Time in each state" |
| Completed on time | Says whether a completed task met its due date. | Task panel of a completed task |
| Response targets | Hours a task of each priority may stay open, with a countdown and a row chip. | Project settings → Response targets; task panel |
| Home | A page of widgets: assigned to me, created by me, cycle progress, recent, stickies, your work, quick links, dashboard charts, status updates. | Sidebar → Home → "Customize", "Add a widget" (Settings → Choose how Trellis works → Features → "Home, analytics and dashboards") |
| Your work | Your assigned, created and subscribed tasks with counts, charts and recent activity; also for another person. | Sidebar → Your work → "Work of" |
| Dashboards | Named pages of resizable widgets, including charts of a project or saved filter. | Sidebar → Dashboards → "New dashboard", "Customize" |
| Stickies | Quick coloured notes that are not tasks. | Sidebar → Stickies → "Add sticky" |
| Status updates | On track, at risk or off track updates on cycles and projects, with reactions and comments. | Cycle page → Updates; Project settings → Updates → "Post update…" |
| Project details and project dependencies | Lead, health, priority and "starts after" links between projects, a table of projects and Timeline lines. | Project settings → Details; Projects page → "Table" |
| Default assignee and self-assign | Assigns new tasks to a person, and a task to you when you start it. | Project settings → Assignment |
| Stale-task automations | Archives done tasks and closes open tasks not updated for a set number of months. | Project settings → Automations |
| Per-project features | Turns Cycles, Modules, Intake and Pages off for one project. | Project settings → Features |
| Approvals | Send a task for approval, then approve, send back, reject or withdraw, with a history. | Task menu → "Ask for approval"; task panel → Approval |
| Rule builder | When / if / then rules per project with triggers, conditions and actions. | Project settings → Rules → "New rule" |
| Pull request links | Links GitHub pull requests and GitLab merge requests that name a task key, and moves the task's state. | Project settings → Pull requests; "Pull requests" chips in the task panel |
| Commit links | Shows commits whose message names the task's key. | Task panel → Commits |
| Several assignees and reactions | More than one person on a task, and emoji reactions on the task. | Task panel → Assignees |
| Subscribe and Notifications inbox | Follow a task and see its changes, with unread, snoozed and archived tabs. | Task panel → "Subscribe"; sidebar → Notifications |
| Notification preferences | Chooses which events show in the app and which the sync server e-mails. | Settings → Notifications |
| Drafts | Keeps a half-written task for later and publishes it when ready. | "Save as draft" beside quick add; sidebar → Drafts |
| Copy to another project | Copies a task into another project and links the copy to the original. | Task panel → Planning → "Copy to another project…" |
| One task in several projects | Shows one task in other projects beside its home project. | Task panel → "Also in" |
| Merge tasks | Moves a task's content and relations into another task and sends it to Trash. | Task menu → "Merge into…" |
| Comment replies, quotes and saved replies | One-level threads on comments, quoting, and reusable replies. | Comments in the task panel → "Reply", "Quote" |
| Comments on a picture | Comments pinned to a point on an image attachment. | Comments button on an image attachment in the task panel |
| Step assignee and due date | An assignee and a due date on a checklist step. | Button on each checklist step in the task panel |
| Project labels | A project's own list of labels. | Project settings → Labels |
| One tag per group | A task takes only one of the tags nested under a group tag. | Tag details dialog |
| Project pages | Pages that belong to a project. | Project settings → Updates → "Pages (n)", "New page in this project" |
| Shortcut sheet | Opens the list of keyboard shortcuts. | Ctrl or Cmd + / |

## Pages

Documents: the block editor, the page tree, templates, history, comments and suggestions. Chapter: [guide/pages.md](guide/pages.md).

| Feature | What it does | Where |
|---|---|---|
| Pages and sub-pages | Make documents and nest them to any depth. | Sidebar → Pages group (plus buttons); page tool row → Add a sub-page; slash command Sub-page |
| Page tree | Shows every page as a tree you can open, close and rearrange by dragging. | Sidebar → Pages group; the Pages list |
| Recent | Lists the pages, task pages, projects and filters you opened last on this device. | Sidebar → Recent |
| Move a page | Puts a page under another parent or at the top level. | Drag in the sidebar tree; page More → Move to… |
| Move to another workspace | Moves a page to another workspace when you have several. | Page More → Workspace |
| Duplicate a page | Makes a copy of the page. | Page More → Duplicate |
| Turn a block into a sub-page | Makes a sub-page from a block and leaves a link in its place. | Page More → Turn a block into a sub-page |
| Hide from lists | Takes a page out of the sidebar, the Pages list and search until shown again. | Page More → Hide from lists; Pages list → Show hidden pages |
| Archive a page | Puts a page and the pages below it away without deleting them, and restores them later. | Page More → Archive, Archived pages… |
| Task as a page | Opens a task as a full page with its notes as the text. | Open as full page on a task |
| Page icon | Gives a page an emoji or an uploaded image as its icon. | Add icon above the title; page More → Change icon |
| Page cover | Gives a page a colour, gradient or image cover that can be repositioned. | Add cover above the title; page More → Change cover |
| Favourite pages | Lists starred pages first in the sidebar. | Page tool row → Favourite |
| Full width | Widens a page; a setting chooses the width of new pages. | Page tool row → Full width; Settings → Editor |
| Lock page | Makes a page read-only until unlocked. | Page tool row → Lock page |
| Page status | Marks a page Draft, In progress or Ready with a chip under the title. | Page More → Page status… |
| Block editor | Edits page text as blocks stored as Markdown, with a floating format toolbar. | Any page |
| Slash commands | Inserts any block type from a searchable menu. | Type / in a page |
| Markdown typing shortcuts | Turns typed marks such as #, -, [] or ``` into blocks. | Start of a line in a page |
| Editor keyboard shortcuts | Formats text, moves blocks and turns blocks into other kinds from the keyboard. | In a page (Ctrl+B, Ctrl+K, Ctrl+Alt+0 to 9 and others) |
| Block menu | Turns into, duplicates, deletes, moves, colours and aligns one block, or copies a link to it. | Click a block's grip |
| Block selection | Selects whole blocks to copy, cut, move, colour, duplicate or delete together. | Esc in a page, or drag from the margin |
| Turn a list into a database | Makes a project from a selected list and shows it in the page as a table. | Block selection bar → Turn into database |
| Find and replace | Finds text in the page and replaces it. | Ctrl+F and Ctrl+H in a page |
| Paste as link, mention or card | Chooses how a pasted web address is shown. | Paste a web address in a page |
| Headings and lists | Six heading levels, bulleted, numbered and to-do lists. | Slash menu; typing shortcuts |
| Callouts | A boxed note with an icon and colour. | Slash command Callout |
| Toggles | Lines and headings that show or hide what is under them. | Slash commands Toggle list, Toggle heading 1 to 3 |
| Fold headings and lists | Folds any heading or list in place on this device. | Block menu → Fold; page More → Fold all |
| Tables | Tables with header row and column, numbered rows, alignment, sorting, cell colours, column widths and drag to reorder. | Slash command Table; the table toolbar |
| Merge and split cells | Merges a cell with the one to the right or below and splits it again. | Table toolbar |
| Code blocks | Code with a language list, built-in highlighting, copy, line numbers, wrapping and an HTML preview. | Slash command Code block; Settings → Editor |
| Maths | Block and inline formulas written in LaTeX. | Slash commands Math equation, Inline formula |
| Mermaid diagrams | Draws a diagram from Mermaid text. | Slash command Mermaid diagram |
| Graphviz diagrams and charts | Draws DOT graphs and bar, line or pie charts on the device. | Slash commands Graphviz diagram, Chart; table block menu → Chart from table |
| Drawings | A small drawing canvas with pen, shapes, arrow, text and eraser. | Slash command Drawing; Edit drawing |
| Kroki diagrams | Sends other diagram languages to a Kroki server you run yourself. | Settings → Diagrams |
| Images and galleries | Pictures by address or upload, with alignment, width and caption. | Slash commands Image, Photo gallery |
| Image viewer | Shows a page's pictures large, one after another. | Double-click a picture in a page |
| Files, video, audio and PDF | Puts a file, video, audio clip or PDF in the text (up to 2 MB when uploaded). | Slash commands File, Video, Audio, PDF |
| Embeds | Shows YouTube, Vimeo, Loom, Figma, maps, Spotify, CodePen and GitHub content, loaded only on a click. | Slash command Embed |
| Link preview cards | Shows a web address as a card; a sync server adds title, description and picture. | Slash command Link preview |
| Columns | Lays blocks out in two, three or four columns. | Slash commands 2 columns, 3 columns, 4 columns |
| Dates and reminders in text | Inserts a date chip or a reminder. | Type @ in a page; slash command Date or reminder |
| Emoji picker | Inserts an emoji. | Type : in a page; slash command Emoji |
| Outline (table of contents) | Lists the page's headings and jumps to them. | Page tool row → Outline; slash command Outline |
| Linked view | Shows a project or saved filter live inside a page. | Page tool row → Linked view; slash command Linked view |
| Status chips | Small coloured labels inside a line of text. | Slash command Status |
| Decisions | Decision lines with a state, listed per page tree or for every page. | Slash command Decision; page More → Decisions… |
| Buttons | A button that makes a page from a template, adds a task or sets the page status. | Slash command Button |
| News block | Shows a page's sub-pages as dated posts, newest first. | Slash command News |
| Property in the text | Shows a property of the page or task inside the text. | Slash command Property |
| Page properties | Shows properties, type and description under the title. | Row under the title → Add property; page More |
| Page information | Shows created, updated, editors, words and links of a page. | Info in the row under the title |
| Word count and reading time | Shows the word count and, from 100 words, the minutes to read. | Foot of the page More menu; under the title |
| Markdown source mode | Edits the whole page as raw Markdown. | Page More → Edit as Markdown source |
| Copy as Markdown | Copies the page's Markdown to the clipboard. | Page More → Copy as Markdown |
| Links between pages | Links pages, headings and blocks with a picker; links follow renames. | Type [[ in a page; page tool row → Link to page |
| Page cards, embeds and peek | Shows a linked page inline, as a card or embedded, or opens it in a side panel. | Hover a page link; Ctrl+click a link |
| Link hover preview | Shows the start of a linked page on hover or focus. | Hover a page link |
| Copy link to page or block | Copies an address that opens the page at that block. | Page More → Copy link to page; block menu → Copy link to block |
| Backlinks and Links panel | Lists what links to the page and what it links to. | Linked from and Links under the page text |
| Unlinked mentions | Finds pages that name this page without linking and links them. | Unlinked mentions under the page text |
| Merge pages | Adds a page's text, sub-pages and links to another page and trashes the first. | Page More → Merge into… |
| Random page | Opens any other page. | Page More → Open a random page; command palette |
| Block bookmarks | Remembers places inside pages, kept in groups. | Block menu → Bookmark; page More → Bookmarks; command palette |
| Mentions page | Lists @ mentions with unread and archived filters. | Mentions page |
| Page templates | Keeps templates as pages and makes new pages from them. | Settings → Templates and daily notes; command palette → New page from a template; slash command Template |
| Template variables | Fills in date, time, title, ID and the caret position when a template is used. | In a template's text |
| Template for sub-pages | Starts every new page under a page from a chosen template. | Page More → Template for new sub-pages… |
| Daily notes | Opens one page per day, listing that day's planned and completed tasks. | Today's note in the Pages group; command palette; Alt+Shift+J |
| Tags on pages | Tags pages, with a page, colour and rename per tag. | Tags row under the title |
| Folders | Holds docs, collections and sub-folders. | Sidebar → Folders and collections; page More → Move to folder… |
| Collections | Hand-made lists of docs, optionally filled by rules. | Sidebar → Folders and collections; page More → Add to collection… |
| All docs | Lists every page with filters, grouping, sorting, list or grid display, saved views and bulk actions. | Sidebar → All docs |
| Tag cloud | Shows every tag sized by use. | All docs → Tag cloud |
| Version history | Saves versions as you edit and lets you compare, name, keep, delete and restore them. | Page More → Version history; Settings → Choose how Trellis works → Features → Page history |
| Line-by-line history | Shows each line with the version that first had it. | Version history → Line by line |
| Comments on pages | Comment threads on selected text with replies, mentions and resolve. | Select text → Comment (Ctrl+Alt+M); Comments in the tool row; Settings → Choose how Trellis works → Features → Comments on pages |
| Suggested edits | Proposes changes beside the page for review, accepted or rejected one by one. | Page More → Suggest edits; the Suggested edits chip |
| Page verification | Marks a page as checked by someone until a date, then asks for a review. | Page More → Verify this page… |
| Watch a page | Puts synced edits to a page, or its sub-pages too, in Notifications. | Page More → Watch this page |
| Language versions | Links pages that are versions of one page in other languages. | Page More → Language versions… |
| Present as slides | Shows a page as full-window slides cut at dividers and top headings. | Page More → Present |
| Send by e-mail | Opens your mail program with the page as the message. | Page More → Send by e-mail |
| Likes | A heart in the page header adds or removes your name and shows the count. | Page header → ♥ |
| Pages without sub-pages | Makes a page a leaf: new pages land beside it and none can be moved into it. | Page More → Do not allow sub-pages |
| Edit one section | Edits a heading and its text as Markdown in a dialog. | A heading's block menu → Edit section as Markdown |
| HTML export with sub-pages | Saves a page and its sub-pages as linked standalone HTML files in a ZIP. | Page More → Export with sub-pages as HTML (.zip) |
| CSV file as pages | A .csv file imported on its own becomes a page with one sub-page per row. | Page More → Import Markdown or Notion here |
| Check web links | Asks each web address in a page whether it answers. | Page More → Check web links… |
| Print or save as PDF | Prints the page. | Page More → Print or save as PDF |
| Page export and import entries | Exports a page as Markdown, ZIP, PNG or other formats and imports Markdown or Notion files. | Page More; Import in the Pages group |
| Trash for pages | Keeps deleted pages with their sub-pages for a number of days, to restore or delete for good. | Page More → Move to Trash; Trash → Pages |

## Slip box

Linked notes: note kinds, links, the graph, sources and citations, note search. Chapter: [guide/slip-box.md](guide/slip-box.md).

| Feature | What it does | Where |
|---|---|---|
| Slip box (Zettelkasten mode) | Adds a slip box of short linked notes with IDs, types, backlinks, a graph and an inbox; can be set per workspace. | Settings → General → Zettelkasten; sidebar group Slip box |
| Slip box tools switch | Decides whether the extra slip-box views and tools are made ready in the background. | Settings → Choose how Trellis works → Features → Slip box tools |
| Note types | Marks each note as Fleeting, Literature, Permanent or Structure. | Type menu in a note's head |
| Literature source fields | Records the author, source title, year, URL and page of a literature note. | Under the head of a literature note |
| Note IDs | Gives every note a timestamp, Folgezettel or custom-pattern ID that links can use. | Settings → General → Zettelkasten → Note IDs |
| Copy and change note ID | Copies a note's ID or link, or changes the ID and updates links that use it. | Buttons beside the ID in a note's head |
| New note and omnibar | Makes a fleeting note, or opens or creates the note whose title you type and press Enter on. | Slip box → New note (Alt+Shift+Z); Notes tab search field |
| Add to slip box | Turns an ordinary page into a slip-box note. | Button on a page while the slip box is on |
| Sequences and branches | Continues a note's sequence or starts a branch under it, and shows the tree. | Note tools; Slip box → Sequences |
| Note links | Links notes by ID, title or alias, to a heading, or embeds a note. | Type [[ in a note; note tools → Link a note |
| Links follow renames | Rewrites links by title when a note is renamed. | Note title field |
| Backlinks and outgoing links | Lists the notes that link to a note, with context, and the notes it links to. | Panel below a note |
| Unlinked mentions | Finds notes that name this note without linking it and links them with one click. | Panel below a note |
| Orphan notice | Says when a note has no links in or out. | Panel below a note; Slip box → Review |
| Tags and tag tree | Reads #tag and #topic/subtopic in notes, offers them as you type, and lists them with counts. | In a note; Slip box → Tags |
| Aliases | Gives a note other names that links resolve to. | Panel below a note |
| Properties | Adds your own typed fields to notes. | Under a note's head → Add property |
| Word count and limit | Shows a live word count and warns past a soft limit. | Note head; Settings → General → Zettelkasten |
| Word goal | Sets a writing target for one note and shows progress. | Note head → Word goal |
| Notes list | Lists notes with type and tag filters, sorting and paging. | Slip box → Notes |
| Inbox processing | Walks through fleeting notes to turn each into another type, skip it or let it go. | Slip box → Process inbox (Alt+Shift+I) |
| Review lists | Shows notes without outgoing links, the oldest unrevisited notes and orphans. | Slip box → Review |
| Random note | Opens a note at random. | Slip box header and sidebar; Alt+Shift+R |
| Table and card views | Shows notes as a table or cards with chosen columns, filters, sorting and editable properties. | Slip box → Table |
| Register | Lists every tag as a keyword with pinned entry notes. | Slip box → Register |
| Statistics | Shows totals, words written per day, a streak and a daily goal. | Slip box → Statistics |
| Graph | Draws notes and links, with filters, colours by type, tag or search groups, and layout controls. | Slip box → Graph (Alt+Shift+G) |
| Local graph | Shows the graph around one note to a depth of 1 to 5 links. | Note tools → Local graph |
| Graph time-lapse | Plays back how the graph grew, with play, pause and a slider. | Time-lapse button on the graph |
| Split selection into new note | Moves selected text to a new note and leaves a link. | Note tools |
| Merge notes | Merges another note into this one and points its links here. | Note tools |
| Make a task from a line | Turns a line of a note into an Inbox task that links back to the note. | Note tools |
| Extract heading | Makes the section under a heading a note of its own and leaves a link. | Note head; beside a heading; command palette |
| Source mode | Shows a note or page as plain Markdown to edit. | Note head → Source; page More menu → Edit as Markdown source |
| Focus mode | Hides the app around a note, with typewriter scrolling. | Note head → Focus mode; command palette |
| Compile a manuscript | Joins a note and the notes it links to, or ticked notes, into one document or page. | Note head → Compile; Slip box → Table |
| Export a note | Saves one note as Markdown, Word, a web page or PDF. | Note head → Export |
| Footnotes | Numbers [^id] references and lists their text after the note. | In any note or page |
| Query blocks | Shows live search results under a code block with the language query. | In any note or page |
| Slip-box notes on a whiteboard | Puts notes on a board as cards, with arrows for their links. | Whiteboard top bar → Add slip-box notes |
| Note templates | Starts new notes of each type from a template with variables. | Settings → General → Templates and daily notes |
| Today's note | Opens the daily note for today. | Command palette; Alt+Shift+J; Pages group in the sidebar |
| Bibliography | Keeps references imported from BibTeX or CSL JSON and makes literature notes from them. | Slip box → Notes → Bibliography; command palette |
| Citations | Cites references with [@key], shows them in a style and lists References under the page. | Type [@ in a note or page |
| Export with citations | Saves a page with rendered citations as Markdown, PDF or Word. | References section under a page |
| Citation styles | Chooses APA, Chicago, IEEE or Harvard, or loads a CSL style or locale file. | Settings → General → Citations and Citation styles |
| Slip-box search | Searches notes with words, phrases, NOT, OR, tags, types, titles, IDs, dates, scopes and regular expressions. | Slip box → Notes search field; ? for Search syntax |
| Saved searches | Stores a search by name, as a chip in the slip box and optionally pinned to the sidebar. | Save search; sidebar group Saved searches |
| Import a slip box | Imports Markdown files or a folder with IDs, front matter, tags, links and attachments. | Settings → General → Zettelkasten → Import Markdown folder |
| Export slip box | Saves every note as an "ID Title.md" file in a ZIP. | Settings → General → Zettelkasten → Export slip box (.zip) |
| Live folder of Markdown files | Keeps notes and .md files in a folder in step both ways (Chrome, Edge or the desktop app). | Settings → General → Zettelkasten |
| CSS snippets | Applies your own CSS to notes or the whole app on this device. | Settings → Appearance → CSS snippets |

## Whiteboards

Boards with shapes, notes, connectors, frames, mind maps and export. Chapter: [guide/whiteboards.md](guide/whiteboards.md).

| Feature | What it does | Where |
|---|---|---|
| Whiteboards | A page you draw on: shapes, sticky notes, text, connectors, pen strokes, mind maps, notes, pictures and frames. | Sidebar → More → Whiteboards; switch "Whiteboards" in Settings → Choose how Trellis works → Features |
| New whiteboard | Makes a new page in Edgeless mode and opens it. | Whiteboards list, command palette |
| Page / Edgeless switch | Shows a page as text or as its board; the first switch puts the page's text on the board as a note. | Page tool row; top left of a board |
| Whiteboards list | Lists every board with its element count and last change. | Sidebar → More → Whiteboards; command palette |
| Board theme | Makes one board follow the app's theme, or always light or dark. | Board top bar |
| Select and lasso tools | Select by click, rectangle or a free-form loop; Shift adds to the selection. | Board tool bar (V, L) |
| Hand tool and panning | Moves around the board by drag, Space and drag, the middle button, wheel or two fingers. | Board tool bar (H) |
| Shapes | Draws rectangles, rounded rectangles, ellipses, triangles and diamonds, each with optional text. | Board tool bar (S) |
| Text | Places plain text anywhere on the board. | Board tool bar (T); double-click empty space |
| Sticky notes | Coloured squares with text, in eight colours. | Board tool bar |
| Notes | Cards of formatted text written with the page editor. | Board tool bar (N) |
| Pages on a board | Puts another page on the board as a card or as an editable note. | Board top bar → Add a page to the board |
| Pen and highlighter | Freehand strokes in a choice of colours and widths. | Board tool bar (P, Shift+P) |
| Eraser | Deletes the unlocked elements it is dragged over, as one undo step. | Board tool bar (E) |
| Connectors | Lines that stay attached to elements, straight, elbow or curved, with arrowheads and a label. | Board tool bar (C); inspector |
| Quick connect | Arrows around a selected element add a connected copy, or draw a connector by dragging. | Around a selected shape, sticky note, note or text |
| Frames | Named areas that carry what lies in them and serve as slides and PDF pages. | Board tool bar (F); context menu → Put in a new frame |
| Frame navigator | Lists frames in presentation order, jumps to one, reorders them and presents from one. | Board top bar → Frame navigator |
| Mind maps | Topic trees laid out for you, built with Tab and Enter, with four layouts and four styles. | Board tool bar (M); inspector |
| Mind map from an outline | Builds a mind map from an indented list, typed or pasted; a map can be copied back as a list. | Board context menu; inspector → Outline |
| Pictures on a board | Adds PNG, JPEG, GIF or WebP pictures by file picker, drop or paste. | Board tool bar → Image |
| Web embeds | Adds a card for a link from an allowed provider; nothing loads until you click it. | Board top bar → Embed a web page |
| Board templates | Inserts a Kanban board, flowchart, mind map or retrospective, or a template you saved from a selection. | Board top bar → Templates; context menu → Save as template |
| Inspector and styles | Sets fill, stroke and text colour, stroke width and style, font, size and alignment for the selection. | Appears above a selection on the board |
| Align and distribute | Lines up or evenly spaces the selected elements. | Inspector; board context menu |
| Layer order | Brings elements forward or sends them back. | Inspector → Layer order; ] and [ |
| Group and ungroup | Makes several elements select and move as one. | Inspector; context menu; Ctrl+G, Ctrl+Shift+G |
| Lock | Stops an element being moved, edited or deleted. | Inspector; context menu; Ctrl+Shift+L |
| Grid and snapping | Snaps moves to other elements' edges, and to a grid when it is on. | Board top bar → Grid and snapping to it |
| Zoom and minimap | Zooms from 10% to 6,400%, fits the board or selection, and jumps by a click in the minimap. | Board zoom bar; top bar → Minimap |
| Board keyboard shortcuts | Tool keys, nudge and resize by arrow keys, copy, paste, duplicate, undo, zoom and present. | Any board with the focus |
| Board undo and redo | Undoes or redoes up to 200 board changes while the board is open. | Board top bar; Ctrl+Z, Ctrl+Shift+Z |
| Present frames as slides | Shows frames full screen one at a time, with a laser pointer. | Board top bar; F5 or Alt+P; command palette |
| Links to board elements | A link in a page opens the board at one element or frame. | Board context menu → Copy link to element; page slash menu → Link to whiteboard frame |
| Frame picture | A live picture of a board frame inside a page. | Page slash menu → Frame picture |
| Notes order and Page mode | Sets the order a board's notes are read in Page mode, hides a note there, or splits a note. | Board top bar → Page order; context menu of a note |
| Board export | Saves the board, a frame or the selection as PNG, SVG or PDF. | Board top bar → Export |
| JSON Canvas export and import | Saves a board as a .canvas file and makes a new board from one. | Board top bar → Export → Board as JSON Canvas; Pages → Import |
| Share a board | Publishes a board as a picture. | Board top bar → Share (needs the Publishing feature) |
| Live pointers on a board | Shows other members' pointers and selections on a board in a shared space. | Any board of a page in a shared space |
| AI on a board | Summarises selected text, expands a mind map topic, turns sticky notes into a list, or makes pictures. | Board context menu (needs AI set up) |
| Read-only boards | The board of a locked or trashed page can be viewed, exported and presented but not changed. | Any board of a locked page |

## Sync and devices

Sync options, the sync passphrase, pairing devices, accounts and backups. Chapter: [guide/sync-and-devices.md](guide/sync-and-devices.md).

| Feature | What it does | Where |
|---|---|---|
| Local-first storage | Your data is saved on the device (or in your Claude account on claude.ai) and works without sync or a network. | Sync status label: "Saved on this device", "Saved in this browser", "Synced to your account" |
| Trellis Sync server sync | Syncs through a self-hosted Trellis Sync server with an address and access token. | Settings → Sync → "Sync with" → "Trellis Sync Server (direct)" (web) or "Trellis Sync Server (self-hosted)" (apps) |
| Sync server through a claude.ai connector | Lets the page on claude.ai sync with your server through a custom connector named "Trellis Sync". | Settings → Sync → "Trellis Sync server (via claude.ai connector)" |
| Backup server address | Switches to a standby server when the main one stops answering, and back again later. | Settings → Sync → "Backup server address (optional)" |
| Google Drive sync | Keeps sync files in a "Trellis Sync" folder in your Drive, by Google sign-in in the apps or the Drive connector on claude.ai. | Settings → Sync → "Google Drive" / "Google Drive (claude.ai connector)" |
| WebDAV / Nextcloud sync | Syncs through a WebDAV folder with a user name and app password. | Settings → Sync → "WebDAV" / "WebDAV / Nextcloud" |
| Dropbox and OneDrive sync | Syncs through your Dropbox or OneDrive after a sign-in with your own app key or client ID. | Settings → Sync → "Dropbox" / "OneDrive" |
| Synced-folder sync | Writes one file per device into a folder that another program keeps in sync. | Settings → Sync → "Folder (Dropbox, iCloud Drive, OneDrive…)" (desktop) or "Folder on this computer (Chrome / Edge)" |
| Allow insecure connections (HTTP) | Lets this device use a plain http:// sync address on any host, with a warning while it is on. | Settings → Sync → "Allow insecure connections (HTTP)" |
| End-to-end encryption by default | Holds the first sync to a destination on another machine until you set a sync passphrase or confirm going without. | The dialog "Protect your sync with end-to-end encryption" at the first sync |
| "Not end-to-end encrypted" marker | Shows, and cannot be hidden, while a remote destination is synced without end-to-end encryption; selecting it turns encryption on. | Next to the sync status and in Settings → Sync |
| Sync passphrase | Encrypts everything written to the sync destination on the device, with strength rules and a generator for new passphrases. | Settings → Sync → Encryption → "Turn on encryption" |
| 12-word recovery phrase | Generates 12 words to use as the sync passphrase and restores with them on any device. | Settings → Sync → Encryption → "Generate a 12-word recovery phrase" / "Use your recovery phrase" |
| Remember on this device | Keeps the derived sync key on this device so you need not unlock after reopening. | Settings → Sync → Encryption → "Remember on this device" |
| Change sync passphrase | Sets a new passphrase from the next sync on; older keys are kept read-only until "Forget old keys". | Settings → Sync → "Change sync passphrase" |
| Sync now and automatic sync | Syncs on demand, every 5 minutes while open, when you return to the app and shortly after edits in the web page. | Settings → Sync → "Sync now", "Sync automatically while open" |
| Sync when the page opens (claude.ai) | Syncs as soon as the page opens, every 15 minutes, and retries failed syncs with growing pauses. | Settings → Sync → "Automatic sync on this page" |
| Live updates | With a Trellis Sync server, changes from your other devices arrive within seconds. | Settings → Sync → "Live updates" |
| Live upload | Sends your edits to the sync server about 1.5 seconds after you stop typing. | Settings → Sync → "Live upload" → "Upload changes right away" |
| Choose which settings sync | Picks which groups of settings this device sends and takes from your other devices. | Settings → Sync → "Choose which settings sync" |
| Sync status and history | Shows the last sync, what it added, updated and removed, conflicts resolved, and the last 10 runs. | Settings → Sync → "Last synced", "Last result", "Sync history" |
| Last confirmed writes | Lists the newest change from each device that was verified end to end and warns when a device stays silent. | Settings → Sync → "Last confirmed writes" |
| Automatic merging | Merges edits from two devices field by field, list item by list item and paragraph by paragraph, with no conflict dialogs. | Automatic at every sync |
| Sync-move file check | Lists attached files that cannot follow before sync moves to another destination. | The dialog "Some files can't move with sync" when you change the destination |
| Add a device by approval | A device that is already set up approves a new one with an 8-digit code, a comparison code and its app lock PIN or passkey. | New device: Settings → Sync → "Add this device with another device…"; approving device: Settings → Sync → Devices → "Add a device…" |
| Phrase sign-in | Lets your 12 recovery words and the server address set up a new device; off by default. | Settings → Sync → "Turn on phrase sign-in…" / "Sign in with a recovery phrase" |
| Device list | Lists your devices with rename, remove, sign out and recent activity. | Settings → Sync → Devices |
| Erase removed devices | A removed device erases its Trellis data the next time it connects. | Settings → Sync → Devices → "Erase removed devices" |
| Tokens not tied to a device | Lists and revokes tokens and addresses that removing a device does not revoke. | Settings → Sync → Devices → "Not tied to a device" |
| Server identity | Shows the sync server's fingerprint and stops syncing if the server's key changes until you check it. | Settings → Sync → "Server identity" |
| Hosted accounts | On a server with accounts: sign up, sign in by passphrase or passkey, reset the passphrase, add this device, manage passkeys and organisations. | Settings → Sync → Account |
| Direct sync between devices (Labs) | Syncs straight between your own devices, paired by a code or QR code, with optional automatic and local-network connections. | Settings → Sync → "Sync directly between devices (Labs)" → "Devices and pairing" |
| Restored-server recovery | After the sync server was restored from a backup, lets this device accept the older copy, merge and re-upload. | Settings → Sync → "The server was restored: use its copy…" |
| Re-join shared spaces | After restoring with the recovery phrase, re-joins the shared spaces your other devices were in. | Shared spaces screen → "Re-join shared spaces from your other devices" |
| Manual backup and restore | Saves a JSON backup file and restores one by replacing or merging, with undo. | Settings → Data → "Export backup (JSON)" / "Restore from backup" |
| Export everything (ZIP) | Saves one ZIP with the full backup and every attached file, and restores from it. | Settings → Data → "Export everything (ZIP)" |
| Automatic backups | Saves a full copy on this device on a schedule, keeps the newest ones, and can also write them to a folder. | Settings → Data → "Automatic backups" |
| Recovery snapshots | Keeps the last 5 snapshots, taken before imports, restores, bulk deletes and clean-ups. | Settings → Data → "Recovery snapshots" |

## Sharing

Shared spaces and roles, live co-editing, publishing to a public link. Chapter: [guide/sharing.md](guide/sharing.md).

| Feature | What it does | Where |
|---|---|---|
| Shared spaces (Labs) | A workspace of its own that several people work in through a Trellis Sync server. | Settings → Sync → "Shared spaces (Labs)" → "Turn on shared spaces (experimental)" |
| Create a space | Makes a space on your sync server with you as owner, end-to-end encrypted or not. | Shared spaces screen → "Create a space" |
| Invite links | Makes a link with a role, an expiry, a number of uses and joining at once or after approval. | Space screen ("Manage") → "Invite" → "Make an invite link" |
| Invite by e-mail | Opens your mail program with an invite link that waits for approval. | Space screen ("Manage") → "Invite" → "Send by e-mail" |
| Join with an invite link | Shows the space's name, server and role before you join under a name you choose. | Open the link, or shared spaces screen → "Join with an invite link" |
| Approve people waiting | Lets in or declines people who joined with an approval link. | Space screen → "Waiting to join" → "Let in" / "Decline" |
| Roles | Owner, Admin, Editor, Commenter, Viewer and Guest decide what each member may do. | Space screen → "Members" |
| Project roles | Gives a member a different role on one project of a space. | Space screen → "Project roles…" (spaces that are not end-to-end encrypted) |
| Restricted and hidden projects | Hides a project from members without a role on it, or from one member. | "Project roles…" → "Restricted: …" / "No access (hidden)" |
| Share one page with a guest or member | Gives a member more access to one page or invites a guest who sees only that page. | Page More menu → "Share and publish…" → "People with access" |
| Guest on a project | Lets a guest view, comment on or add tasks to one project. | Space screen → "Project roles…" |
| Shared with me | Lists the pages and projects shared with you as a member or guest. | "Shared with me" |
| Share a project into a space | Copies a project with its sub-projects and tasks into a shared space and trashes or keeps the personal one. | Project menu or command palette → "Share this project…" |
| End-to-end encrypted spaces | Only members' devices hold the space key; the server stores sealed data and members are checked by fingerprint. | "End-to-end encrypted: …" when creating a space |
| Encrypt an existing space | The owner turns on end-to-end encryption; the server deletes its readable copy. | Space screen → "Turn on end-to-end encryption…" |
| Live co-editing | Several people typing in the same paragraph of a page or task notes all keep their text. | Automatic in a shared space while the live connection is up |
| Presence and cursors | Shows who else has an item open, their cursors in the editor and their pointers on a whiteboard. | In an open page, task or whiteboard of a shared space |
| Assignees and mentions | Assigns tasks to members and notifies a member mentioned with @. | Task panel; type @ in pages, tasks, comments and chat |
| Space chat | One chat per space with replies, reactions, mentions and notification choices. | "Chat" in a shared space; "Discuss in chat" in a task |
| Person pages | Each member has a page listing what is assigned to them and where they are mentioned. | In the space's pages; select a mention in the chat |
| Last edited by | Shows who created and who last edited an item. | Page Info panel; the "Last edited by" property |
| Audit log | Lists joins, approvals, role changes and removals with who did them. | Space screen → "Audit log" (owner and admins) |
| Leave, remove, transfer | Leave a space, remove a member, or hand ownership to another member. | Space screen → "Leave the space", "Remove", "Transfer ownership" |
| Remove a space from this device | Deletes the items of a space you are no longer in from this device. | Space screen → "Remove from this device" |
| Publish a page | Puts a read-only copy of a page at a public link, with an optional expiry. | Page More menu → "Share and publish…" → "Publish to the web" |
| Publish a page with sub-pages | Publishes a page and the pages under it as one public page with a contents list. | Share dialog → "What to share" → "With sub-pages" |
| Publish a whiteboard | Publishes the board of a page. | Share dialog → "What to share" → "Edgeless" |
| Publish a view | Publishes the tasks of a project or saved-filter view as a table, list or kanban. | Project or saved-filter header → "Share" → "This view as a public page" |
| Visitor votes and comments | Lets visitors of a published view vote and comment, with approval and moderation. | Share dialog of a view → "Public page" |
| Public intake form | Publishes a form whose answers arrive as Inbox tasks. | Project header → "Share" → "An intake form: answers arrive in the Inbox" |
| Fetch form answers | Collects waiting form answers in an end-to-end encrypted library. | Settings → Sync → "Published to the web" → "Fetch form answers" |
| Custom address | Adds a readable address to a published item beside its random link. | Share dialog → "Custom address" → "Save address" |
| New link | Replaces a published item's address; the old one stops working. | Share dialog → "New link" |
| Unpublish | Removes the public copy; the link stops at once. | Share dialog → "Unpublish"; Settings → Sync → "Published to the web" |
| Auto-update of published items | Republishes an item a few seconds after you change it; "Update now" does it at once. | Automatic; Share dialog → "Update now" |
| Published items list | Lists everything you published with views, expiry, open and unpublish. | Settings → Sync → "Published to the web" → "Show published items" |
| Publishing feature switch | Turns the publishing dialogs on or off. | Settings → Choose how Trellis works → Features → "Publishing" |
| Export as standalone HTML | Saves a page or view as one self-contained web file with no scripts. | Share dialog → "Export as standalone HTML" |
| Send by e-mail | Opens your mail program with the page's title, text and public link, if any. | Page More menu → "Send by e-mail" |
| Copy link | Copies a link that opens a page, block, task or whiteboard element in Trellis. | Page More menu → "Copy link to page"; block menu; task panel and menu; whiteboard element menu |

## Privacy and security

What stays on the device, the app lock, encryption, tokens, deleting your data. Chapter: [guide/privacy-and-security.md](guide/privacy-and-security.md).

| Feature | What it does | Where |
|---|---|---|
| Data stays on the device | Nothing leaves the device until you turn on sync, sharing, an integration or AI. | Everywhere; sync status label |
| Encrypted storage of secrets | Passwords, tokens and keys are stored encrypted in the browser or in the system keychain and never synced, backed up or exported. | Automatic |
| Held-back remote images | Images from other sites wait for a click in AI answers, shared-space notes and tasks added by a link. | The placeholder "Image from … (not loaded). Load it" |
| Reviewed diagnostic report | Shows the diagnostic report before you copy or save it; nothing is sent. | Settings → About → "Copy diagnostic report" |
| App lock | Asks for a PIN or passphrase when Trellis opens, after inactivity and when hidden; a privacy screen, not encryption. | Settings → General → "App lock" |
| Lock now | Locks every open tab at once. | Settings → General → "App lock" → "Lock now"; command palette; Ctrl+Shift+L |
| Private notifications while locked | Notifications show only "You have a reminder." while an app lock is set. | Automatic with an app lock |
| Wrong-attempt back-off | After three wrong attempts, waits that double up to one hour. | The lock screen |
| Passkey unlock | Unlocks with a fingerprint, face or device PIN beside the PIN or passphrase. | Settings → General → "App lock" → "Add a passkey"; lock screen → "Use passkey" |
| Forgot it? | Erases everything Trellis keeps on this device when the PIN or passphrase is forgotten. | Lock screen → "Forgot it?" → "Erase and start over" |
| Encrypt this device's data | Stores tasks, projects, pages, settings, history, large files and automatic backups encrypted with the lock passphrase. | Settings → General → "App lock" → "Encrypt this device's data" |
| Passkey opens encrypted data | Lets the lock's passkey open this device's encrypted data where the browser supports it. | Settings → General → "App lock" → "Let the passkey open it" |
| Sync passphrase (end-to-end encryption) | Encrypts synced data on the device so the destination cannot read it or change it unnoticed. | Settings → Sync → Encryption |
| "Not end-to-end encrypted" marker | Says plainly when a remote sync destination or a shared space can be read by whoever runs it. | Next to the sync status; Settings → Sync; a space's screen |
| Encrypted shared spaces | Keeps a shared space's items, comments and chat sealed from the server. | "End-to-end encrypted: …" when creating a space |
| Publish warning for encrypted data | Requires a tick before an unencrypted public copy of an item is uploaded from an encrypted library or space. | Share dialog |
| Safe rendering of untrusted text | Removes scripts, frames, event handlers and unsafe links from notes, comments, imports and AI answers. | Automatic |
| Redaction of secrets | Hides known passwords, tokens and keys from on-screen messages and the debug log. | Automatic |
| API tokens | Creates tokens with Read, Write or Capture permission, an optional project limit and an expiry, and revokes them. | Settings → Sync → "API tokens" |
| Connector permissions for AI assistants | The sync server limits a connector secret to read, capture or write and to chosen projects, and records every call. | Made on the sync server; used from claude.ai Settings → Connectors |
| Sandbox (sample data) | Opens Trellis with fictional data that is never saved, synced, reminded or exported. | Settings → Data → "Sandbox (sample data)" → "Open sandbox…" |
| Plug-in sandbox | Runs each plug-in in a closed frame with access to tasks only through the plug-in interface. | Automatic for plug-ins |
| Remove and erase a device | Removes a device from another one; it erases its Trellis data when it next connects. | Settings → Sync → Devices → "Remove" |
| Download my data | On a server with accounts, saves a ZIP of your account, devices, library, spaces and audit entries. | Settings → Sync → Account → "Download my data" |
| Delete my account | On a server with accounts, deletes the account and its data after a waiting period you can cancel. | Settings → Sync → Account → "Delete my account" |
| Report a vulnerability | Security problems are reported privately. | SECURITY.md in the repository root |

## Import and export

Every file format Trellis reads and writes, and the full backup. Chapter: [guide/import-export.md](guide/import-export.md).

| Feature | What it does | Where |
|---|---|---|
| Import preview and undo | Every task import shows counts, the field mapping and warnings before anything is added, and can be undone afterwards. | Any importer in Settings → Data |
| Re-import without copies | Importing the same file again skips, or updates, tasks it brought in before. | Import preview → Tasks imported before |
| Todoist import | Reads a backup ZIP or per-project CSV exports as tasks and projects. | Settings → Data → Import and export → Todoist CSV or ZIP |
| TickTick import | Reads a backup CSV or ZIP: folders, lists, columns, checklists, repeats and reminders. | Settings → Data → Import and export → TickTick CSV or ZIP |
| Mindwtr import and export | Reads and writes Mindwtr CSV. | Settings → Data → Import and export |
| DGT GTD import | Reads a JSON or ZIP export with folders, projects, contexts, tags and repeats. | Settings → Data → Import and export → DGT GTD (JSON or ZIP) |
| Generic CSV import | Maps the columns of any CSV or TSV file to task fields, with delimiter and date order detected. | Settings → Data → Import and export → Other CSV… |
| Jira, Linear or Asana import | Turns a CSV or JSON export into a project with workflow states after you map statuses, priorities, labels and people. | Settings → Data → Import and export → Jira, Linear or Asana |
| More importers | Vikunja, Trello, Microsoft To Do, Outlook Tasks, ClickUp, WeKan, Planka, Apple Reminders, Taskwarrior, TaskPaper and Obsidian task files. | Settings → Data → More importers |
| Planka server import | Reads boards straight from your Planka server; the address and key are not stored. | Settings → Data → More importers → Import from a Planka server |
| Import by signing in | Imports Trello boards and Microsoft To Do lists after signing in, with the same preview and undo. | Settings → Data → Import by signing in |
| OpenProject, OmniFocus and OmniPlan files | Imports their CSV or JSON exports and exports tasks as OpenProject CSV. | Settings → Integrations → Integrations (Jira, OpenProject, Omni apps) |
| Import pages | Markdown, text, HTML, Word (.docx), OpenDocument (.odt), Notion exports, Obsidian vault ZIPs, Evernote (.enex) and JSON Canvas files become pages. | Settings → Data → Pages: import and export; Import on the Pages screen; a page's More menu |
| Evernote, Google Keep and Confluence import | Notes and space exports become pages with their pictures, tags and links. | Settings → Data → Bear, OneNote, CSV, export and clipper |
| Bear and OneNote import | Bear backups and OneNote pages saved as .mht or .docx become pages. | Settings → Data → Bear, OneNote, CSV, export and clipper |
| CSV as a collection | Each row of a CSV becomes an object in a new collection, with a property per column. | Settings → Data → Bear, OneNote, CSV, export and clipper → CSV |
| Task export formats | TaskPaper, printable HTML, Todoist CSV, a Todoist template of one project and a spreadsheet of every task. | Settings → Data → Export formats |
| TaskNotes export | One Markdown file per task in a ZIP, for the Obsidian TaskNotes plugin. | Settings → Data → Export as TaskNotes |
| Page export | Markdown, ZIP with sub-pages, PDF, print, standalone HTML and PNG. | A page's More menu |
| Office documents | Pages, tasks, projects and database views as .odt, .docx, .odp, .ods and .xlsx; PDF, Word and PowerPoint through LibreOffice where available. | Export… in a page's More menu, a task's full page, a project's menu and a database view |
| Whole-workspace Markdown export | The open workspace as Markdown files with front matter, links and attached files in a ZIP. | Settings → Data → Bear, OneNote, CSV, export and clipper → Export (ZIP) |
| Backup file | Saves every workspace's tasks, projects, areas, settings and pages as one JSON file. | Settings → Data → Export backup (JSON) |
| Restore from backup | Checks a backup file, then replaces your data or merges it in, with undo. | Settings → Data → Restore from backup |
| Export everything (ZIP) | The backup together with every attached file, and its restore. | Settings → Data → Export everything (ZIP) |
| Automatic backups | Saves a full copy on this device on a schedule, keeps the newest ones, and can also copy them to a folder. | Settings → Data → Automatic backups |
| Recovery snapshots | A snapshot is taken before every import, restore, bulk delete and archive clean-up; the last 5 are kept. | Settings → Data → Recovery snapshots |
| Settings file | Exports your preferences as JSON and imports them with a preview and undo. | Settings → Data → Settings file |
| Shortcut map file | Exports and imports your keyboard shortcut map. | Settings → Keyboard → Shortcut map file |
| Files library | Lists every attached file with search, preview, tags and where it is used. | Files in the sidebar |
| Large attachments | Files over 5 MB stay on the device where they were attached, up to a limit you set. | Settings → Data → Large attachments |
| Attachment clean-up | Removes attachment files nothing uses any more. | Settings → Data → Recovery snapshots → Clean up attachments |

## Integrations

Calendars, Google and Microsoft, trackers, capture, the API, the command line, the connector. Chapter: [guide/integrations.md](guide/integrations.md).

| Feature | What it does | Where |
|---|---|---|
| Calendar subscriptions | Shows other calendars read-only from an iCal address or an .ics file, refreshed every 30 minutes. | Settings → Calendar → Calendar subscriptions (iCal URL) |
| External calendar colours and areas | Sets a colour for each calendar, splits feeds by category and limits them to areas. | Settings → Calendar → External calendars: areas, categories and colours |
| Google Calendar overlay | Shows your Google Calendar events read-only, through the claude.ai connector. | Settings → Calendar → Google Calendar |
| Two-way calendar sync | Keeps dated tasks of chosen projects in step with a Google or Outlook calendar. | Settings → Calendar → Two-way calendar sync |
| Calendar feed of your tasks | Gives a private iCal address other calendar apps can subscribe to; needs a sync server. | Settings → Integrations → Email to Trellis → Calendar feed (iCal) |
| CalDAV access | Lets Reminders, Thunderbird, DAVx5 and Tasks.org use your tasks through the sync server. | A CalDAV account in the other app |
| Google Tasks sync | Keeps chosen Google Tasks lists in step with projects, two-way or import only. | Settings → Integrations → Google Tasks sync |
| Task sources | Brings issues and tasks assigned to you (GitHub, GitLab, Gitea, Redmine, Jira, OpenProject, Azure DevOps, Linear, ClickUp, Trello, Nextcloud Deck, Microsoft To Do, Outlook flagged mail, Planner and more) in as linked tasks. | Settings → Integrations → Issues and Microsoft 365 tasks |
| Microsoft Planner defaults | Sets the plan and bucket for new Planner tasks and lists what is assigned to you. | Settings → Integrations → Microsoft Planner: new tasks; Assigned to me |
| Worklog upload | Sends tracked time to the issue a task came from, as a comment or a time entry. | Settings → Integrations → Worklog upload to issues |
| Jira through claude.ai | Pulls Jira issues in and sends updates, comments and closing back through the Atlassian connector. | Jira in the sidebar |
| Pull request links | Links GitHub pull requests and GitLab merge requests to items and lets their state move the item. | A project's settings → Pull requests |
| Nextcloud and CalDAV accounts | Syncs tasks and calendars, links files, keeps backups and posts chat reminders through the sync server. | Settings → Integrations → Nextcloud, CalDAV and chat notifications |
| Microsoft 365 and Google Workspace | Connects an organisation account to the sync server for calendar, file links, starred Gmail and chat digests. | Settings → Integrations → Microsoft 365 and Google Workspace |
| OmniProject | Shows work assigned to you in the tools behind an OmniProject hub as linked tasks. | Settings → Integrations → OmniProject (Jira, ServiceNow, SAP …) |
| Gmail capture | Turns e-mails with a chosen Gmail label into Inbox tasks, through the claude.ai connector. | Settings → Integrations → Email capture |
| Email to Trellis | Gives a private capture address an inbound-mail service posts e-mails to; needs a sync server. | Settings → Integrations → Email to Trellis |
| Email capture (IMAP) | The sync server watches one mail folder and adds each new message to the Inbox. | Settings → Integrations → Email capture (IMAP) |
| URL scheme and link providers | trellis:// links from other apps add or show items once you have paired the app. | Settings → Integrations → URL scheme |
| Bookmarklet | A bookmark that opens Trellis with a task filled in from the page you are on. | Settings → Integrations → Bookmarklet |
| Web clipper | A bookmark that saves the selection or article of a web page as a page. | Settings → Data → Bear, OneNote, CSV, export and clipper → Clip to Trellis |
| Share to Trellis | The installed web app and the mobile apps receive text, links and files shared from other apps. | The share menu of the other app |
| Local API (desktop) | Lets scripts on the same computer use your tasks with a token; off by default. | Settings → Integrations → Local API |
| Outgoing webhooks | Tells other services when a task is created, changed, completed or deleted. | Settings → Integrations → Automation (Zapier, Make, IFTTT, Slack) |
| Incoming webhook | A private address other services post to in order to create tasks. | Settings → Integrations → Automation → New tasks from other apps |
| Slack | A daily digest, reminders, Send to Slack on a task, and adding tasks from Slack. | Settings → Integrations → Automation; Slack: reminders, capture and sending tasks |
| API tokens | Tokens with read, write or capture permission, an optional project limit and an expiry, for the REST API. | Settings → Sync → API tokens |
| Command line | The trellis command reads and changes tasks from a terminal through the sync server. | A terminal |
| MCP connector | Lets AI assistants list, search, capture, add, edit and trash tasks, and create projects with sections, through the sync server or a local helper; each assistant gets its own access (capture only, read only, or read and write). | Set up on the sync server |
| claude.ai connectors | Google Calendar, Gmail, Google Drive and Atlassian connectors of your Claude account, used by the claude.ai page. | claude.ai Settings → Connectors |
| Obsidian vault | Watches a vault folder, imports its tasks and writes completions back to the notes. | Settings → Integrations → Obsidian vault (watch and write back) |
| Plug-ins | Sandboxed plug-ins with their own commands, a catalogue of examples and sharing between your devices. | Settings → Integrations → Plugins and the other plug-in sections |

## AI

Providers and keys, what is sent and when, each AI command, turning AI off. Chapter: [guide/ai.md](guide/ai.md).

| Feature | What it does | Where |
|---|---|---|
| AI provider | Uses Claude inside claude.ai, or your own Anthropic, OpenAI-compatible or Gemini endpoint elsewhere. | Settings → AI → AI provider; in the apps, Settings → Sync → AI with your own key |
| Key storage | Your API key is encrypted on the device and never synced or put in backups. | Settings → AI → AI provider |
| AI writer | Continues, improves, fixes, shortens, lengthens, summarises, explains, translates or changes the tone of a note, or answers a request. | The AI button on a note, Ctrl+J, or /ai at the start of a line |
| Action items from text | Finds tasks in a note and adds them as subtasks, project tasks or Inbox tasks. | AI writer → Turn into action items |
| AI chat | Answers questions about your tasks, projects and pages, with the items it used shown as links. | AI chat in the sidebar under Extras |
| Chat sources | Limits the chat to chosen projects, loose tasks, reference notes or pages. | AI chat → Sources |
| Saved chats | Keeps chats on this device to continue, rename or delete. | AI chat → Saved chats |
| Make changes (review first) | The chat proposes new and changed tasks, projects and pages as a list you apply or drop. | AI chat → Make changes (review first) |
| Suggest steps | Proposes three to seven checklist steps for a task. | The Checklist heading of a task |
| Suggest while typing | Suggests contexts, tags and a time estimate as you type in quick add or a task title; off by default. | Settings → AI → AI assistant |
| Sort a pasted list | Splits pasted text into tasks. | Inbox → Paste list → Sort it out with AI |
| Clarify with AI | Proposes a next action, contexts and tags for an inbox item. | Clarify (process inbox) |
| Review suggestions | Proposes what to do with each stale task in the weekly review. | Weekly review → Suggest with AI |
| AI overview in search | Writes a short overview of the search results. | Above search results |
| AI properties | Property types that hold an AI summary or translation of a task. | A database view's properties |
| Meeting notes | Turns a pasted, dictated or transcribed transcript into notes and action items. | A task → Meeting notes and transcript |
| Ask AI about a page | A side panel that answers from the page and the context you add, and inserts the answer. | Ask AI in the page tools |
| Extra chat context | Adds pages, tags, collections, a file, an attachment or a workspace summary to a page question. | Ask AI → Add context; Files and workspace |
| Describe image, explain code | Captions a picture and explains or checks a code block. | The block's menu on a page |
| Mind map and slides | Makes a mind map or a slide deck from a page, on the page or on a whiteboard. | A page's More menu |
| Generate and restyle pictures | Makes a picture from a description or restyles one; needs an OpenAI-compatible endpoint with images. | A picture's menu, the whiteboard menu, AI writer → Generate image |
| Touch up and filters | Adjusts and filters a picture on your device, with optional AI-suggested settings. | A picture's menu on a page |
| Whiteboard AI | Brainstorms onto the board, turns a selection into tasks, or turns a sketch into an HTML mock-up. | A whiteboard's menu |
| Starter space | Builds types, properties, sample objects, projects and pages from a short description, for review. | Library types screen; command palette |
| Dictation | A microphone in quick add and notes, on the device where possible. | Quick add and notes |
| Ramble | Records you talking, transcribes it and splits it into tasks to check. | The Ramble button in quick add |
| Voice capture settings | Chooses provider or offline transcription, the speech model, language and whether to keep recordings. | Settings → AI → Voice capture |
| Turn AI off | One switch hides every AI button and screen; another hides only the page tools. | Settings → Choose how Trellis works → Features → AI; Page AI tools |

## Settings and accessibility

Settings, feature switches, languages, themes, shortcuts, apps, accessibility. Chapter: [guide/settings-and-accessibility.md](guide/settings-and-accessibility.md).

| Feature | What it does | Where |
|---|---|---|
| Settings page | One page with categories (General, Choose how Trellis works, Appearance, Quick add, Focus & review, Reminders, Time tracking, Calendar, Sync, Integrations, AI, Data, Keyboard, About); changes save as you make them. | Sidebar → Settings; Settings button in the top bar |
| Settings search | Finds a setting by name and jumps to it. | Search settings box on the Settings page; Ctrl+K and the setting's name |
| Your choices | One screen for behaviours where task tools differ, grouped by area, with a filter box and Reset to default per choice. | Settings → Choose how Trellis works → Your choices |
| Start from a tool | Shows what would change to work like a chosen tool and applies the changes you leave ticked. | Settings → Choose how Trellis works → Your choices → Start from a tool → Show what would change |
| Presets | Applies a whole set of settings in one step with one Undo; saves, renames, deletes, exports and imports your own presets; Trellis defaults resets. | Settings → Choose how Trellis works → Presets |
| Feature switches | One switch per optional part of Trellis (20 of them, such as AI, Whiteboards, Publishing, Importers); off hides the feature and takes effect at the next start. | Settings → Choose how Trellis works → Your choices → Features |
| Interface language | 30 languages, or Automatic to follow the device; untranslated text falls back to English. | Settings → Appearance → Appearance and language → Language |
| Right-to-left layout | Arabic, Persian and Hebrew mirror the whole layout. | Follows the chosen language |
| Time zone | Uses this device's zone or one you choose for today, overdue, quick-add dates and reminders. | Settings → Appearance → Language and region → Time zone |
| First day of the week | Automatic from the language, or Monday, Sunday or Saturday. | Settings → Appearance → Language and region; Settings → Calendar |
| Date format | System or a fixed date format. | Settings → General → Date format |
| Calendar system | Shows dates in another calendar system; dates are still stored as Gregorian. | Settings → General → Calendar system |
| Time format | Follow the language, 12-hour or 24-hour. | Settings → Appearance → Time format and task rows |
| Show task age | Shows how long ago an open task was added. | Settings → Appearance → Time format and task rows |
| Colour theme | System, Light or Dark, saved per device. | Settings → Appearance → Theme |
| Palette | Default, E-Ink, Nord, Dracula, Gruvbox, Sepia or OLED black, per device. | Settings → Appearance → Theme → Palette |
| Icon weight | Thin, regular or thick icons, per device. | Settings → Appearance → Theme → Icon weight |
| Accent colour and list tint | Chooses the accent colour and an optional tint behind lists, per device. | Settings → Appearance → Colours |
| List density | Comfortable, Compact, Condensed or Spacious rows. | Settings → Appearance → Appearance and language; Ctrl+Shift+C cycles |
| Look and feel | Presets that change layout, spacing, colours and where the task panel opens to match a tool you know, plus a Notes look for the slip box. | Settings → Appearance → Look and feel |
| Font and text size | Font family (including a font installed on the device) and text size from 85 % to 135 %, per device. | Settings → Appearance → Font and theme file |
| Theme file | Exports your theme as a JSON file and imports one. | Settings → Appearance → Font and theme file → Export theme (JSON) / Import theme… |
| Customise theme | A colour picker for each part of the theme, light and dark, with Reset colours. | Settings → Appearance → Customise theme |
| List backgrounds | A colour, pattern or photo per list or project. | Palette button in a list's header; a project's menu |
| Sidebar entries | Shows or hides each sidebar entry on this device. | Settings → Appearance → Show in sidebar |
| Sidebar lists | Chooses which lists sit in the Smart lists group. | Settings → Appearance → Show in sidebar → Sidebar lists |
| Fourth tab on phones | Chooses the view in the tab between Capture and More. | Settings → Appearance → Show in sidebar → Fourth tab on phones |
| Shortcut presets | Standard, Vim, Emacs, Todoist, Things, Super Productivity, Vikunja, Plane and Microsoft To Do key sets. | Settings → Keyboard → Keyboard shortcuts → Shortcut preset |
| Customise shortcuts | Rebinds single keys on top of the preset, with conflict and browser-reserved warnings; your keys sync. | Settings → Keyboard → Customise shortcuts |
| Undo notice switch | Turns the Undo notice after each change on or off for this device. | Settings → Keyboard → Undo |
| F2 rename mode | Renames a task in its row or in the task editor. | Settings → Keyboard → Rename |
| Reminder defaults | Whether timed start, due and planned dates remind you, and whether a chime plays. | Settings → Reminders → Reminders |
| Reminders for dates without a time | Reminds at a set time on the day of a date-only start or due date. | Settings → Reminders → Reminders for dates without a time |
| Daily and weekly briefings | Morning briefing, evening review and weekly review reminders at times you set. | Settings → Reminders → Reminders |
| Turn off every reminder | Silences all reminders without deleting them. | Settings → Reminders → All reminders |
| Add reminders to Google Calendar | Creates calendar events for new and changed reminders. | Settings → Reminders → Reminders |
| Notifications with Trellis closed | The sync server sends due reminders as push notifications with Complete and Snooze; needs the installed web app and a Trellis Sync server. | Settings → Reminders → Notifications with Trellis closed |
| Installed app list | Lists each device feature of the installed web app and whether this browser has it. | Settings → About → Installed app |
| Share to Trellis (web app) | Shared text, links and files open a review dialog and become one Inbox task with attachments; needs a supporting browser. | The system share sheet, after installing the web app |
| Open files with Trellis | Opens .md, .txt, .ics, .csv, .json and .taskpaper files in the matching import preview; installed web app on desktop Chrome or Edge. | The system's Open with menu |
| App icon shortcuts | Quick add, mind sweep, weekly review, calendar, search and new page from the app icon. | Right-click or touch and hold the installed app's icon |
| Notification actions | Done and Snooze 10 min on reminder notifications in the installed web app. | On the notification |
| Background refresh | Refreshes calendar subscriptions and sync in the background and sends offline changes when back online, where the browser allows. | Automatic in the installed web app |
| App icon badge | Shows a count on the installed app's icon. | Settings → Appearance → App icon badge |
| Storage on this device | Shows whether the browser keeps Trellis's data when space is low, how much is used, and asks it to keep the data. | Settings → Data → Storage on this device |
| Floating windows | Floats the focus timer, a task's notes or a sticky note in a small always-on-top window; desktop Chrome or Edge. | Float buttons on the timer, a task's notes and a sticky |
| Widgets | Today and Quick add widgets; installed web app in Edge on Windows 11. | The Windows Widgets board |
| System notifications (apps) | Hands the next 14 days of reminders to the system, with a test button. | Settings → Sync → App: notifications, capture and more |
| Launch at login | Starts the desktop app in the tray so reminders fire after a restart. | Settings → Sync → App: notifications, capture and more (desktop) |
| Global quick capture | A system-wide shortcut opens a small capture window; the shortcut can be changed. | Ctrl+Shift+Space (Cmd+Shift+Space); Settings → Sync → App: notifications, capture and more (desktop) |
| Tray menu | Open Trellis, Quick capture and Quit Trellis. | The tray icon (desktop) |
| Window options | Close button behaviour, tray icon on or off, and system or built-in window frame. | Settings → General → Window (desktop) |
| Local capture endpoint | Lets scripts on the same computer add tasks with a token; off by default. | Settings → Sync → App: notifications, capture and more (desktop) |
| Calendar feeds (apps) | Shows read-only events from other calendars beside tasks, refreshed every 30 minutes. | Settings → Sync → App: notifications, capture and more (desktop and mobile) |
| Share to Trellis (Android) | Sharing text or a link from another app opens the capture sheet filled in. | The Android share sheet |
| Push tasks to a device calendar | Shows dated tasks in a calendar on the device, where the device allows it. | Settings → Calendar → Push tasks to a device calendar |
| Links that open things | trellis:// links open a list, project, area, task or view, or fill the capture sheet. | From other apps, shortcuts and scripts |
| Link providers | Pairs an app so its links may add tasks: for 7, 30, 90 or 365 days, asking each time or silently; add-only, per device, revocable. | Settings → Integrations → URL scheme → Link providers |
| URL token | Lets links change existing items; can be copied, replaced or turned off. | Settings → Integrations → URL scheme |
| Settings file | Exports preferences as trellis-settings.json and imports one with a preview and one Undo; holds no data or secrets. | Settings → Data → Settings file → Export settings / Import settings |
| Skip link and landmarks | The first Tab reaches Skip to main content; each page has one main region and one top-level heading. | Every page |
| Keyboard access | Every control is reachable with Tab with a visible focus ring; dialogs keep focus inside and return it on close. | Everywhere |
| Screen-reader support | Task lists, dialogs, notices and sync status changes are named and announced. | Everywhere |
| Reduced motion and zoom | Honours the system's reduced-motion setting; pages do not scroll sideways at 200 % and 400 % zoom. | Follows the system and browser |
| About | Shows the version, where tasks are kept and the task count, with links to back up and report a problem. | Settings → About |
| Diagnostic report | Copies or saves a report without task text, names or secrets; nothing is sent. | Settings → About → Copy diagnostic report / Save as file |
| Update check | Asks the release page whether a newer version exists; desktop and mobile apps, needs a network connection. The web app links to the release page instead. | Settings → About → Check for updates |
