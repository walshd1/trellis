# Getting started

This chapter covers what Trellis is, where it runs, what you see the first time you open it, how to add your first
task, and the handful of tools you will use everywhere: the sandbox, the command palette, the keyboard help and undo.
It ends with a list of the other chapters.

## What Trellis is

Trellis is a task manager built around the "getting things done" way of working: capture everything into an Inbox,
decide what each item is, organise it into lists and projects, review regularly, and do the work. Around that core it
also has projects with several views, team planning, pages and notes, a slip box, whiteboards, time tracking, sync
and sharing.

Trellis is local-first. Your data is kept on your device, the app works without a connection, and nothing is sent
anywhere unless you turn on a sync option or an integration.

Good to know:

- Trellis is in beta. Export a backup now and then (Settings → Data → **Export backup (JSON)**).
- Many of the larger features are optional. You can switch them off in Settings → Choose how Trellis works →
  Features; see [settings-and-accessibility.md](settings-and-accessibility.md).

## The four places it runs

The same app runs in four places. What you see is the same; what differs is where the data is kept and which device
features are available.

| Where | What you get | Where your tasks are kept |
|---|---|---|
| A page in claude.ai | A private page in your Claude account, with connectors for Google Calendar, Gmail, Drive and Jira | In your Claude account ("Synced to your account") |
| Installed web app | Runs in any modern browser, works offline after the first visit, can be installed from the browser | In the browser on that device |
| Desktop app (Windows, macOS, Linux) | Offline storage, system notifications, a tray icon and a global quick-capture shortcut | On the computer |
| Mobile app (Android, iPhone, iPad) | Offline storage, notifications scheduled with the system, sharing from other apps into Trellis | On the phone or tablet |

How to install each one (the browser's install button, the desktop installers, the Android package and the iOS
options) is in [../native.md](../native.md).

Good to know:

- The claude.ai page cannot show notifications while it is closed, and the installed web app can only do so through
  your own sync server. The desktop and mobile apps schedule reminders on the device.
- A few features need a particular place: the tray, the global shortcut and launch at login need the desktop app;
  AI features on the claude.ai page use Claude, and the apps use a provider and key you enter yourself (see
  [ai.md](ai.md)).

## First run

The first time Trellis opens with nothing in it, three things help you start:

- **The quick tour.** A short walk through the main screen starts by itself, once per device: Capture, Lists,
  Sidebar, Task details, Search, Settings and Help. Use **Next** and **Back**, or **Skip tour** to leave it. You can
  run it again from the keyboard help (**Quick tour**) or from the command palette.
- **The empty-lists box.** While you have no tasks and no projects, the main lists show "Your lists are empty." with
  two buttons. **Load example tasks** adds a small set of examples to your own lists. **Start with a Getting Started
  project** creates a project called "Getting Started" whose tasks walk you through capturing, processing the Inbox,
  picking today's focus and setting dates.
- **The start page.** Trellis opens on **Focus**. You can choose another start page in Settings → General → Start
  page (**Open this view when Trellis starts**): Focus, Inbox, Next Actions, My Day, Today or Calendar.

Good to know:

- Example tasks are ordinary tasks tagged `example`. Remove them all at once with Settings → Data → **Remove example
  tasks** (press it a second time to confirm). To try things without touching your own lists at all, use the sandbox
  described below.
- If you open the plain web page without being signed in, a notice says tasks are saved in this browser only. You can
  hide the notice with its close button.

## The layout

### On a computer

| Part | What it holds |
|---|---|
| Sidebar (left) | **Add task**, then Inbox and Focus, then foldable groups: **Lists** (Next Actions, Waiting For, Someday / Maybe, Reference, Projects), **Smart lists** (such as Today, Upcoming, My Day and Important), **Projects** (grouped by area, favourites first), **Organize** (Contexts & Tags, Calendar, Board, Review), **Filters** (your saved filters) and **Extras** (everything else, folded at first). **Settings** is at the bottom. |
| Top bar | The search box ("Search or filter"), the storage and sync status, the **?** button for keyboard shortcuts and the Settings button. |
| Main view | The page heading, the quick-add bar on pages that take new tasks, the list toolbar, and the list or page itself. |
| Task panel | Opens when you click a task (or press Enter on the highlighted one). It holds the task's dates, checklist, notes, reminders, repeats and more. Esc closes it. |

Click a group's label in the sidebar to fold or unfold it. The small buttons beside **Projects** create a new area or
a new project, and the one beside **Filters** creates a new filter. A **Work** group appears once a project uses
workflow states.

You can hide sidebar entries you do not use, choose which lists sit under Smart lists, and change the whole look and
layout; see [settings-and-accessibility.md](settings-and-accessibility.md). Depending on the look you choose, the
task panel opens beside the list, as a centred window, or in the row itself.

Press Ctrl+\ (Cmd+\ on a Mac) for focus mode, which hides the sidebar. Press it again, or Esc, to bring it back.

### On a phone

On a narrow screen the sidebar becomes a sheet and a tab bar sits at the bottom:

| Tab | What it does |
|---|---|
| Inbox | Opens the Inbox; a badge shows how many items wait there. |
| Focus | Opens Focus. |
| Capture | Opens the capture sheet for a new task. |
| Review | Opens Review. A dot shows when a weekly review is due. You can put another view in this place (Settings → Appearance → Show in sidebar → **Fourth tab on phones**). |
| More | Opens the full list of views (the sidebar). |

The search box is behind the search button in the top bar. Reminder alerts stack under one header with a count, folded
at first, so they do not cover the list.

## Adding your first task

There are two ways to add a task, and both understand the same shorthand.

**The quick-add bar** is at the top of most lists.

1. Click it, or press `a`, `o` or `q`.
2. Type the task. As you type, chips under the bar show what Trellis understood: the date, the project, tags and so
   on.
3. Press Enter.

| Key | What happens |
|---|---|
| Enter | Adds the task. |
| Shift+Enter | Adds it and keeps the destination, ready for the next one. |
| Ctrl+Enter (Cmd+Enter on a Mac) | Adds it and opens it in the task panel. |

A task added from a list takes that list's defaults: one added in Today is due today, one added in Waiting For is a
waiting item, one added in Important is starred. Tasks added in the Inbox stay there until you sort them.

**The capture sheet** opens from **Add task** in the sidebar or the **Capture** tab on a phone. Type the task; the
sheet shows "Goes to:" and the place the task will land. **Add** saves it, **Cancel** closes the sheet, and the same
three Enter keys work. Type or paste several lines to add one task per line; those go to the Inbox.

### Quick-add shorthand

With the default style you can write, for example:

`Call Sam @phone #errands +Groceries /due:friday`

| You type | It sets |
|---|---|
| `@phone` | A context |
| `#errands` | A tag |
| `+Groceries` | An existing project |
| `!Home` | An area |
| `%Robin` | The person it is assigned to |
| `/due:friday` or a date at the very end | The due date |
| `/start:monday` | The start date |
| `/priority:high` | The priority |
| `/note:text` | The description |

Press the **?** button at the end of the quick-add bar for the full list in your current style. Trellis has six
styles (Mindwtr, Trellis, Vikunja, Todoist, TickTick and Super Productivity); choose one in Settings → Quick add. The
full syntax is in [tasks.md](tasks.md).

Good to know:

- Paste several lines into the quick-add bar to add one task per line.
- Words like "tomorrow" or "next fri 3pm" set a date and are removed from the title. Both behaviours can be switched
  off in Settings → Quick add (**Detect natural dates**, **Clean up date text**).

## The sandbox

The sandbox fills Trellis with fictional tasks, projects, areas, repeats, checklists, people and pages so you can try
things, record a video or take screenshots without touching your own data.

1. Open Settings → Data → Sandbox (sample data) and press **Open sandbox…**.
2. Confirm with **Open sandbox**. Trellis goes to the Inbox and shows a "Sandbox" banner across the top.
3. Edit anything you like. **Reset** in the banner brings the samples back.
4. **Exit** in the banner (or reloading the page) returns to your own library.

Good to know:

- Nothing you do in the sandbox is saved, synced, reminded or exported, and your own library stays as it is.
- Sync and integrations that reach outside are off while the sandbox is open.
- The sandbox cannot be opened while a sync is running; try again a moment later.
- The sandbox keeps your language, appearance, quick-add style and priority style so it looks like your Trellis.

## The command palette

The command palette is the fastest way to go somewhere or run a command.

1. Press Ctrl+K (Cmd+K on a Mac).
2. Type a few letters of a command, a page or a task.
3. Use the up and down arrows to move, Enter to run, Esc to close.

| Group | What you find there |
|---|---|
| Navigate | Every list and page, your projects and saved filters, and settings that match what you typed (marked "Setting"). |
| Create | New task, New project, New filter and other "new" commands. |
| Contextual | With a task open: set its status or priority, add it to Today's Focus, move it to a project, copy its ID. |
| Commands and Help | Other commands, such as **Undo history** and **Quick tour**. |
| Tasks | Tasks whose title matches; Enter opens the task. |

Views you have hidden from the sidebar still open from search and links.

## Keyboard help

Press `?` or click the **?** button in the top bar (on a phone it is not shown; the keys below are for a keyboard).
The sheet lists the shortcuts of your current preset, then the quick-add keys and shorthand for your style, and any
keys you have changed yourself under "Your keys". The **Quick tour** button is at the top of the sheet.

The Standard preset's main keys:

| Key | What it does |
|---|---|
| `/` | Search |
| Ctrl+K | Command palette |
| `?` | Keyboard help |
| `g i`, `g n`, `g f` | Go to Inbox, Next Actions, Focus |
| `a`, `o` or `q` | Add a task |
| `j` / `k` or the arrow keys | Move the highlight down or up |
| Enter | Open the highlighted task |
| F2 | Rename |
| `e` | Done or not done |
| `x` | Select for bulk actions |
| `S` | Toggle Today's Focus |
| `#` | Delete (move to Trash) |
| `m` | Quick Move to a list or project |
| `z` or Ctrl+Z | Undo |
| `s i`, `s n`, `s w`, `s s`, `s d`, `s a` | Set status: inbox, next, waiting, someday, done, archived |
| `1`–`9`, `0` | Filter by area, clear the filter |
| Ctrl+\ | Focus mode (hide the sidebar) |
| Ctrl+Alt+S | Sync now |
| Shift+F10 | Task menu |
| Esc | Close or clear |

Other presets (Vim, Emacs and presets that follow other apps) and changing single keys are covered in
[settings-and-accessibility.md](settings-and-accessibility.md).

## Undo

Almost every change can be undone.

- **The notice.** After a change, a notice appears with an **Undo** button.
- **The keyboard.** Ctrl+Z (Cmd+Z on a Mac) or `z` steps back one action at a time, outside text fields.
  Shift+Ctrl+Z or Ctrl+Y redoes.
- **The undo history.** Settings → Data → Undo history → **Show undo history**, or "Undo history" in the command
  palette, lists your recent actions with what each changed, and offers **Undo to here** and Redo.

Good to know:

- Trellis keeps your last 100 changes on this device. The history is not synced to other devices.
- An undo is saved as a new edit, so it syncs like any other change. If a field has changed again since (here or on
  another device), undo leaves that field as it is and tells you.
- Restoring a backup clears the undo history.
- You can turn the Undo notice off for this device in Settings → Keyboard → Undo (**Offer Undo after each
  change**). Ctrl+Z, `z` and the undo history still work.
- Deleted tasks go to Trash first, so they can also be restored from there.

## Where your data is kept

The status in the top bar says where your tasks are:

| Status | Meaning |
|---|---|
| "Synced to your account" | The claude.ai page: tasks are kept in your Claude account. |
| "Saved on this device" | The installed web app, desktop app or mobile app: tasks are kept on this device. |
| "Saved in this browser" | The plain web page: tasks are kept in this browser only. |

Settings → About shows the same under **Your tasks**, with the app version and the number of tasks.

Good to know:

- Without sync, nothing leaves the device. There is no analytics, tracking or crash reporting.
- To use Trellis on several devices, choose a sync option in Settings → Sync; see
  [sync-and-devices.md](sync-and-devices.md). Sync options that leave the device are end-to-end encrypted by default.
- A browser may clear a site's data when the device runs low on space. In the installed web app, Settings → Data →
  Storage on this device shows whether the browser has agreed to keep Trellis's data, and lets you ask it to.
- Back up with Settings → Data → **Export backup (JSON)**, and restore with **Restore from backup**; see
  [import-export.md](import-export.md).

## Where next

| Chapter | What it covers |
|---|---|
| [tasks.md](tasks.md) | Tasks in full: quick add, dates, repeats, reminders, checklists, the task panel |
| [views-and-search.md](views-and-search.md) | The lists and views, sorting and grouping, search and saved filters |
| [review-and-calendar.md](review-and-calendar.md) | Processing the Inbox, daily and weekly review, the calendar |
| [projects.md](projects.md) | Projects, areas, sections and project views |
| [team-planning.md](team-planning.md) | Workflow states, cycles, modules and other team planning tools |
| [pages.md](pages.md) | Pages and notes |
| [slip-box.md](slip-box.md) | The slip box (Zettelkasten) |
| [whiteboards.md](whiteboards.md) | Whiteboards |
| [sync-and-devices.md](sync-and-devices.md) | Sync options and your devices |
| [sharing.md](sharing.md) | Shared spaces and publishing |
| [privacy-and-security.md](privacy-and-security.md) | App lock, encryption and what leaves your device |
| [import-export.md](import-export.md) | Backups, importing from other apps, export formats |
| [integrations.md](integrations.md) | Calendars, e-mail, automation and other connections |
| [ai.md](ai.md) | AI features and voice capture |
| [settings-and-accessibility.md](settings-and-accessibility.md) | Settings, languages, themes, shortcuts, the apps and accessibility |
