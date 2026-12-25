# Settings and accessibility

This chapter covers the Settings pages and what each one holds, switching features on and off, languages, themes and
appearance, keyboard shortcuts, notification and reminder settings, what is particular to the installed web app, the
desktop app and the mobile apps, links that open or add things in Trellis, the settings file, accessibility, and the
About page with its update check.

## Opening and finding settings

Open Settings from the bottom of the sidebar or the Settings button in the top bar. On a phone, open **More** and
choose **Settings**.

Settings is one page with a list of categories. Pick a category to see its sections; on a narrow screen,
**All settings** goes back to the list. Changes save as you make them: there is no Save button.

To find a setting by name:

- Type in the **Search settings** box on the Settings page.
- Or press Ctrl+K (Cmd+K on a Mac) and type the setting's name. Matching settings are marked "Setting" with the
  category they are in; Enter opens that place.

Some sections appear only where they apply: the desktop window options appear only in the desktop app, and a section
that belongs to a feature you have switched off is hidden.

## The Settings categories

| Category | What it holds |
|---|---|
| General | **Start page** (the view Trellis opens on), **Priorities** (show priorities, time estimates, the priority style or your own levels), **Contexts, tags and people** (links to the pages where you manage them), **Date format**, **Calendar system**, **Defaults**, **Adding and planning**, **Smart lists and completion**, **Starred tasks**, **Logbook**, **Templates and daily notes** and **Zettelkasten**. In the desktop app also **Window**. |
| Choose how Trellis works | **Your choices**: one screen for behaviours where task tools differ, including the **Features** switches. **Presets**: whole sets of settings you can apply or save. |
| Appearance | **Theme**, **Appearance and language** (list density and language), **Language and region**, **Look and feel**, **Colours**, **Font and theme file**, **Customise theme**, **List backgrounds**, **Time format and task rows**, **App icon badge** and **Show in sidebar**. |
| Quick add | The quick-add **Syntax style**, **Detect natural dates**, **Clean up date text**, the default due time, and options for the add bar. See [tasks.md](tasks.md). |
| Focus & review | **Focus** (the Today's Focus limit and what Today and the Daily Review include), **Clarify (process inbox)**, **Daily goal** and **Task editor layout**. See [review-and-calendar.md](review-and-calendar.md). |
| Reminders | When reminders fire, the chime, daily and weekly briefings, and notifications while Trellis is closed. See "Notifications and reminders" below. |
| Time tracking | **Pomodoro** (the focus timer and its work and break lengths), **Time tracking**, and sounds. See [tasks.md](tasks.md). |
| Calendar | **Calendar** (first day of the week, future occurrences of repeating tasks), **Google Calendar**, **Calendar subscriptions (iCal URL)**, **Holidays and workdays** and calendar sync. See [review-and-calendar.md](review-and-calendar.md) and [integrations.md](integrations.md). |
| Sync | Where Trellis syncs, your devices, the sync passphrase, which settings sync, and shared spaces. In the apps also **App: notifications, capture and more**. See [sync-and-devices.md](sync-and-devices.md) and [sharing.md](sharing.md). |
| Integrations | Connections to other tools, e-mail capture, automation and the **URL scheme**. See [integrations.md](integrations.md). |
| AI | The AI settings. This category is hidden while the AI feature is switched off. See [ai.md](ai.md). |
| Data | **Data** (backup, restore, example tasks), **Import and export**, **Lifecycle** (archiving, Trash and retention), **Settings file**, **Automatic backups**, **Recovery snapshots**, **Undo history**, **Sandbox (sample data)** and, in the installed web app, **Storage on this device**. See [import-export.md](import-export.md). |
| Keyboard | **Keyboard shortcuts** (the preset), **Customise shortcuts**, **Undo** and **Rename**. |
| About | The version, where your tasks are kept, diagnostics, the update check and, in the installed web app, **Installed app**. |

## Choose how Trellis works

Task tools disagree on many small behaviours: what a plain date means, where a new task goes, what counts as overdue.
Settings → Choose how Trellis works → **Your choices** gathers those in one screen so you can pick your way.

- The choices are grouped: Features, Quick add, Inbox and today, Tasks and dates, Repeats, Projects, Lists and
  sorting, Review, Notes, Keyboard, and Time and reminders.
- Type in **Filter choices** to narrow the list. Under each choice, Trellis lists which tools use which option.
- **Reset to default** appears beside a choice you have changed. A note says when a choice is for this device only.
- **Start from a tool**: pick a tool and press **Show what would change**. A dialog titled "Work like …" lists each
  change with a tick box. Untick what you want to keep, then press **Apply these choices**.

### Presets

Settings → Choose how Trellis works → **Presets** applies a whole set of settings in one step, or keeps your own.

- Built-in presets make Trellis work like another app; **Trellis defaults** resets everything.
- **Save current settings as a preset** keeps your set-up under **Your presets**. You can rename, delete, export and
  import your presets.
- Applying a preset offers one Undo for everything it changed.

Good to know:

- A preset never carries tasks, notes, passwords, keys, accounts or sync settings. A preset file that holds such
  things is refused.
- Your choices and your presets follow you to your other devices. They never go into a shared space.

## Switching features on and off

Settings → Choose how Trellis works → Your choices → **Features** has one switch for each optional part of Trellis.
Switching a part off hides its pages, buttons and commands, and stops its code from loading. Each row shows roughly
how large the feature is.

| Switch | What it controls |
|---|---|
| AI | The AI writer, AI chat, copilot, AI fields, the AI overview in search, dictation, Ramble and voice capture. Off hides every AI button and page, and the Page AI tools too. |
| Page AI tools | Ask AI beside a page, describe pictures, explain code, make mind maps and slides. |
| Whiteboards | Drawing on pages. Your boards still sync while this is off. |
| Comments on pages | Commenting on selected text. Comments from others still sync and notify you while this is off. |
| Page history | Browsing, comparing and restoring earlier versions of a page. Versions are still saved while this is off. |
| Publishing | Sharing pages, views and forms on the web. Items already published keep updating while this is off. |
| Office documents | Saving pages, tasks and tables as Word, Excel and OpenDocument files. |
| Slip box tools | Extra slip box views and tools. Until you set it, it follows the Zettelkasten switch. |
| Template gallery | Ready-made projects. |
| Summary | The Summary report. Off also hides the Progress charts and the Finish day celebration. |
| Worklog and Finish day | The Worklog and Finish day pages and the worklog export. The timer and tracked time keep working. |
| Activity | The list of everything added, completed, changed and deleted. |
| Home, analytics and dashboards | Home with widgets, Your work, dashboards and custom analytics charts. |
| Nearby (places on tags) | Lists tasks whose tag has a place near you, while Trellis is open. Off unless you turn it on. |
| Taskwarrior tools | Reports, burndown and history, timer and statistics pages, user shortcuts 1–9. |
| Two-way calendar sync | Keeping dated tasks in step with a Google or Outlook calendar. Linked tasks keep their events while this is off. |
| Jira and Omni apps | Sync with Jira; import and export of OpenProject, OmniFocus and OmniPlan files. |
| Obsidian vault | Watching an Obsidian vault folder and writing completions back. |
| Plug-ins | Running plug-ins. Installed plug-ins stay on this device while this is off. |
| Importers and export formats | Importing from other apps and the extra export formats. Backups keep working while this is off. |

Good to know:

- Turning a feature off takes effect the next time Trellis starts. Turning one on takes effect at once. The table
  says what keeps working in the background while a feature is off.
- All features are on at first except Nearby, and Slip box tools, which follows the Zettelkasten switch.

## Languages and region

Trellis has 30 interface languages: English, Spanish, German, French, Brazilian Portuguese, Arabic, Italian, Dutch,
Polish, Japanese, Simplified Chinese, Korean, Russian, Turkish, Persian, Traditional Chinese, Hindi, Vietnamese,
Ukrainian, Czech, Swedish, Danish, Hungarian, Indonesian, Thai, Greek, Romanian, Hebrew, Bulgarian and Finnish.

Choose one in Settings → Appearance → Appearance and language → **Language**. **Automatic** follows your browser or
device. English is built in; another language is loaded the first time you choose it. Where a text has no translation
yet, Trellis shows the English.

Arabic, Persian and Hebrew are written right to left. Choosing one of them mirrors the whole layout: the sidebar moves
to the right, the task panel opens on the left, and the arrow keys in the calendar follow the reading direction.

Settings → Appearance → **Language and region** holds:

| Setting | What it does |
|---|---|
| **Time zone** | "This device" or a zone you choose. Today, overdue dates, quick-add dates and reminders follow it. A task due at 9:00 stays due at 9:00 when you change the zone. |
| **First day of the week** | Automatic (from the language), Monday, Sunday or Saturday. |

Related settings elsewhere:

- Settings → General → **Date format**: System, or a fixed format such as 2026-11-19, 19/11/2026, 11/19/2026 or
  19 Nov 2026.
- Settings → General → **Calendar system**: shows dates in another calendar your browser supports (for example
  Persian, Islamic, Hebrew, Buddhist, Japanese, Indian or Chinese). It only changes how dates look; dates are still
  typed, saved and exported as Gregorian.
- Settings → Appearance → Time format and task rows → **Time format**: follow the language, 12-hour or 24-hour.

## Themes and appearance

All of these are in Settings → Appearance.

| Section | What you can set |
|---|---|
| **Theme** | **Colour theme**: System (follows your device), Light or Dark. **Palette**: Default, E-Ink, Nord, Dracula, Gruvbox, Sepia or OLED black. |
| **Colours** | **Accent colour** (green, blue, purple, pink, red, orange, teal or slate) and **Tint the list background**. |
| **Appearance and language** | **List density**: Comfortable, Compact, Condensed (one line per task) or Spacious. Ctrl+Shift+C (Cmd+Shift+C on a Mac) cycles through them. |
| **Look and feel** | A preset that changes layout, spacing, colours and where the task panel opens, to match a tool you know: Trellis, Mindwtr-style, Todoist-style, Microsoft To Do-style, AppFlowy-style, TickTick-style, Things-style, OmniFocus-style, Plane-style, Super Productivity-style or Vikunja-style. Picking one offers the matching quick-add style and shortcut preset. **Notes look (slip box)** restyles the slip box only. |
| **Font and theme file** | **Font family** (Theme default, System, Serif, Rounded, Monospace, Extra readable, or a font installed on this device), **Text size** (85 % to 135 %), **Export theme (JSON)** and **Import theme…**. |
| **Customise theme** | A colour picker for each part of the theme, for light and for dark. **Reset colours** puts them back. Your colours travel with an exported theme file. |
| **List backgrounds** | Every list and project can have its own colour, pattern or photo. Set it from the palette button in the list's header, or a project's menu. |
| **Time format and task rows** | The time format, and **Show task age** ("12 days old") on open tasks. |
| **Show in sidebar** | A switch for each sidebar entry, **Fourth tab on phones**, and **Sidebar lists** (which lists sit in the Smart lists group; the others stay in Extras). Inbox and Projects always stay. |

Good to know:

- The theme, palette, accent colour, font, text size, hidden sidebar entries and uploaded background photos are saved
  on this device only. List density and language follow you to your other devices.
- A look-and-feel preset changes how Trellis looks and where things open, not your data. Hidden views still open
  from search and links.

## Keyboard shortcuts

### Presets

Settings → Keyboard → Keyboard shortcuts → **Shortcut preset** chooses the set of keys:

| Preset | Notes |
|---|---|
| Standard | The keys listed in [getting-started.md](getting-started.md). |
| Vim | `x` is done, `dd` deletes, `e` edits, `yy` copies the title, `yi` the title and notes, `h` / `l` move between the sidebar and the list. |
| Emacs | Alt+N / Alt+P move, Ctrl+D done, Ctrl+K delete, Alt+S Today's Focus, Alt+A add, Ctrl+S search, Alt+X commands, Ctrl+G cancel, Ctrl+/ undo, Ctrl+C then `i` / `n` / `f` go to Inbox / Next / Focus. |
| Todoist, Things, Super Productivity, Vikunja, Plane, Microsoft To Do | Keys modelled on those apps' published shortcuts. Keys a preset does not define work as in Standard. |

**Show all shortcuts** (also `?`) opens the sheet for the preset you chose. Changing the preset may offer the
behaviours that go with it, under "Work like …"; nothing changes unless you apply them.

### Changing single keys

Settings → Keyboard → **Customise shortcuts** lists the actions you can rebind: adding a task, search, the command
palette, moving up and down, open, complete, select, Today's Focus, Important, My Day, duplicate, delete, rename,
Quick Move, undo, sync, focus mode, list density, new project, and the "Go to" actions.

Press **Change** beside an action, then press the key or key combination (Esc cancels). **Remove** leaves the action
without a key. **Reset** puts one key back; **Reset all keys** puts them all back.

Good to know:

- Your keys sit on top of the preset and sync to your other devices. The keyboard help lists them under "Your keys".
- Two-key sequences (`g i`, `s n` and the like) cannot be changed. If your key is already used, Trellis marks the
  actions "Same key as …"; your choice wins.
- Browsers keep some keys for themselves (Ctrl+N, Ctrl+T, Ctrl+W, Ctrl+1 to 9). Trellis marks them; they work in
  the desktop app. The Things and Microsoft To Do presets use Alt versions in a browser.

Settings → Keyboard also has **Undo** (**Offer Undo after each change**: off hides the Undo notice on this device)
and **Rename** (**F2 renames a task**: "In its row" or "In the task editor").

## Notifications and reminders

Settings → Reminders holds:

| Setting | What it does |
|---|---|
| **Remind at a timed start**, **Remind at a timed due date**, **Remind at a timed planned date** | Whether a task with a time on that date reminds you at that time. Start and due are on at first; planned is off. |
| **Play a chime** | A sound with each reminder. |
| **Add reminders to Google Calendar** | New and changed reminders create calendar events. **Sync existing reminders** adds the ones you already have. |
| **Morning briefing**, **Evening review** | A daily reminder at the time you set. Leave empty for none. |
| **Weekly review reminder**, **Weekly reminder time** | A reminder on the weekday and time you choose. |
| **Reminders for dates without a time** | A start or due date without a time reminds you at **Remind at** on its day, for **Start dates**, **Due dates** or both. Leave the time empty to turn this off. |
| **All reminders** → **Turn off every reminder** | No reminder fires while this is on, including those set on tasks. Your reminders are kept for when you turn it off. |
| **Notifications with Trellis closed** | In the installed web app with a Trellis Sync server: **Turn on for this device** registers the device so the server sends due reminders as push notifications, with Complete and Snooze buttons. **Send a test notification** checks it; **Show devices** lists the devices that get them. |
| **E-mail notifications** | Notifications by e-mail; see [integrations.md](integrations.md). |

Reminders on a single task (how long before, repeats, snoozing) are described in [tasks.md](tasks.md).

Good to know:

- While Trellis is open, reminders appear inside it as alerts. The claude.ai page cannot notify you while it is
  closed.
- An installed web app cannot schedule notifications by itself while it is closed. Use **Notifications with Trellis
  closed** with your own sync server, or the desktop or mobile app.
- In the desktop and mobile apps, system notifications are set in Settings → Sync → **App: notifications, capture and
  more**, described below.

## The installed web app, desktop and mobile

### Installed web app

Install Trellis from your browser's menu (Install, Add to Dock, or Add to Home Screen); see
[../native.md](../native.md). After the first visit it opens without a connection.

Settings → About → **Installed app** lists each device feature, whether your browser has it ("On", "Available",
"After you install Trellis", "Not in this browser") and which browsers support it. Nothing needs switching on.

| Feature | Notes |
|---|---|
| Share text, links, images, PDFs and text files to Trellis | A review dialog opens first; **Add** makes one Inbox task with the files attached. |
| Open `.md`, `.txt`, `.ics`, `.csv`, `.json` and `.taskpaper` files with Trellis | The matching importer's preview opens; nothing is imported until you confirm. |
| App icon shortcuts | Quick add, mind sweep, weekly review, calendar, search and new page. |
| **Done** and **Snooze 10 min** on reminder notifications | An action taken after Trellis closed is applied when it next opens. |
| Background refresh | Calendar subscriptions and a sync round are refreshed in the background, and changes made offline are sent when the connection is back, where the browser allows it. |
| Count on the app icon | Settings → Appearance → App icon badge → **Badge count on the app icon**. |
| Title bar with search | The app's name and a search box in the window's title bar, on desktop browsers that support it. |
| Floating windows | The focus timer, a task's notes or a sticky note in a small window that stays on top. |
| Pick people from your contacts | For the task panel's Waiting on and Assigned to fields. |
| Widgets | Today (what is due) and Quick add, on Windows 11 with Edge. They show nothing while App lock is on. |
| Keeping your data | Settings → Data → Storage on this device shows whether the browser keeps Trellis's data when space runs low, how much is used, and **Ask to keep Trellis's data**. |

### Desktop app

Settings → Sync → **App: notifications, capture and more** holds the desktop options:

| Setting | What it does |
|---|---|
| **Show reminders as system notifications** | Reminders for the next 14 days are handed to the system. **Send a test notification** checks it. |
| **Launch at login** | Trellis starts in the tray so reminders fire after a restart. |
| **Global shortcut** | Opens a small quick-capture window from anywhere. It is Ctrl+Shift+Space (Cmd+Shift+Space on a Mac) unless you change it. **Open quick capture** opens the window now. |
| **Local capture endpoint for scripts** | Off by default. Lets scripts on this computer add tasks; it listens on this computer only and needs a token. |
| **Calendar feeds** | Shows events from other calendars beside your tasks. Paste a calendar's secret iCal address and press **Add feed**. Feeds are read-only and refresh every 30 minutes. |
| **AI with your own key** | Off by default; see [ai.md](ai.md). |

Settings → General → **Window** holds:

| Setting | Choices |
|---|---|
| **Close button** | Keep running in the tray, Quit, or Ask each time. |
| **Show tray icon** | When off, closing the window quits Trellis. |
| **Window frame** | System or Built-in. Takes effect after a restart. |

The tray menu has **Open Trellis**, **Quick capture** and **Quit Trellis**. Closing the window keeps Trellis running
in the tray unless you chose otherwise, so reminders keep firing. Desktop notifications have no buttons; open Trellis
to use the reminder's own actions.

The desktop app can also sync through a folder that another service keeps in step, and has a local API for scripts
(Settings → Integrations → Local API); see [sync-and-devices.md](sync-and-devices.md) and
[integrations.md](integrations.md).

### Mobile apps

Settings → Sync → **App: notifications, capture and more** holds the same notification, calendar feed and AI options
as on desktop, without the tray, the global shortcut and the capture endpoint.

- Notifications are scheduled with the system, so they fire while Trellis is closed.
- On Android you can share text or a link from another app to Trellis. The capture sheet opens with the shared text;
  nothing is added until you press **Add**.
- Where the device allows it, Settings → Calendar → **Push tasks to a device calendar** shows your dated tasks in a
  calendar on the device. More on capture from other apps is in [../native.md](../native.md).

## Links that open or add things (URL actions)

Other apps, shortcuts and scripts can open Trellis with a `trellis://` link. In the installed web app the same links
work as `web+trellis:` links.

| Link | What it does | Needs |
|---|---|---|
| `trellis://show?id=today` | Opens a built-in list, a project by name or id, an area or a task. | Nothing |
| `trellis://open?id=<task id>` | Opens a task. | Nothing |
| `trellis://go?route=<view>` | Goes to a view. | Nothing |
| `trellis://share?text=…` | Opens the capture sheet filled with the text. You press **Add**. | Nothing |
| `trellis://add?text=…` (also `add-project`, `json`, `paste`) | Adds tasks or a project. | A paired app's token, or your URL token |
| `trellis://update?id=…` | Changes an existing task or project. | Your URL token |
| `trellis://pair?client=<name>` | Asks you to allow an app to add tasks. | Your answer |

No link adds anything until you allow the app that sends it.

**To pair an app:** open Settings → Integrations → URL scheme → **Link providers**, type the app's name and press
**Pair an app**; or let the app open a `pair` link. Trellis asks "Allow … to add tasks?". Choose how long to
**Allow for** (7, 30, 90 or 365 days) and what happens **When it sends a task**: **Ask each time (shows the task
first)** or **Add silently**. The token is shown once to copy into the app, or sent straight back to the app.

**To let links change items:** in the same section press **Allow links to change items (create a token)**. **Copy
token**, **New token** and **Turn off updates** manage it.

Good to know:

- A paired app can only add. It cannot read, change, complete or delete anything. The Link providers list shows
  each app with its mode, pairing date, expiry, last use and tasks added, with **Revoke** and **Revoke all**.
- Pairing is per device: tokens are kept on this device only and are never synced, exported or backed up. At most
  30 adding links a minute for each app, and 50 items in one link.
- Every link is checked strictly; anything unexpected in it refuses the whole link.
- Recipes for Apple Shortcuts, launchers and a bookmarklet are in [../native.md](../native.md).

## The settings file

The settings file, `trellis-settings.json`, holds your preferences: how Trellis looks and behaves, not what is in it.
Use it to keep a copy of your set-up, edit it by hand, or carry it to another device.

- **Export:** Settings → Data → Settings file → **Export settings**.
- **Import:** Settings → Data → Settings file → **Import settings**, choose the file, read the preview, then press
  **Apply**.

The preview shows where the file came from, each setting that would change with its value now and after import, and
anything skipped or ignored. After applying, one **Undo** (the notice's button, or Ctrl+Z) puts every changed setting
back.

Good to know:

- The file never holds tasks, projects, notes, people, passwords, tokens, API keys, sync or server addresses, the app
  lock PIN, encryption keys or the recovery phrase. Use a backup to move your data.
- It holds both the preferences that follow you between devices and the look and layout choices of the device it came
  from. Importing applies both to this device. Your own presets travel in it too.
- A value Trellis does not accept is skipped and listed; the rest still applies. Unknown settings are ignored. Files
  over 1 MB and files that are not valid JSON are refused.

The format and the rules for editing it by hand are in [../settings-file.md](../settings-file.md).

## Accessibility

Trellis aims to meet WCAG 2.2 level AA. The project's own notes, including known gaps and a screen-reader checklist,
are in [../ACCESSIBILITY.md](../ACCESSIBILITY.md).

**Keyboard**

- The first Tab on a page reaches "Skip to main content". Every control can be reached with Tab and shows a visible
  focus ring.
- `j` / `k` move through task rows and the highlighted row has the real keyboard focus, so a screen reader follows it.
  Esc leaves the list.
- Dialogs, the capture sheet and the task panel take focus when they open, keep Tab inside, and give focus back to
  where you were when they close. Arrow keys, Home and End move between tabs.
- In the calendar's month view, the arrow keys move by day and week, Home and End go to the start and end of the
  week, and PageUp and PageDown change month.
- On a whiteboard, Tab selects the next shape, the arrow keys move it and Alt with the arrow keys resizes it.
- Things usually done by dragging have another way: the task panel has pickers for a task's board column, status and
  dates.

**Screen readers**

- Each page has one main region and one top-level heading. Dialogs are named after their heading.
- Task lists are announced as lists with their name and item count; subtasks announce their level.
- Notices are read without moving focus, and changes in sync status are announced. Settings switches are checkboxes
  with a name and a checked state.

**Seeing and motion**

- Light and dark themes, a palette choice including E-Ink and OLED black, an "Extra readable" font, and text size up
  to 135 %.
- Text in colours you choose (tags, priorities) is adjusted to stay readable on its background.
- Buttons and switches are at least 24 by 24 pixels. At 200 % and 400 % zoom, pages do not scroll sideways.
- With your system's reduced-motion setting on, nothing slides or fades.

Good to know:

- In outline views, Tab on a focused task row indents it. Press Esc first to leave the list, then Tab moves on.
- Tab on a whiteboard cycles through its shapes. Press Esc (twice if something is selected) to leave the board.
  Connectors cannot be resized with the keyboard, and rotating a shape needs a pointer.
- For a moment after start-up, dialogs work without the focus handling described above.

## About and updates

Settings → About shows:

| Item | What it is |
|---|---|
| **Version** | The version of Trellis you are running. |
| **Your tasks** | Where they are kept: "Synced to your account", "Saved on this device" or "Saved in this browser". |
| **Open and done tasks** | How many tasks you have. |
| **Show all shortcuts** | Opens the keyboard help. |
| **Copy diagnostic report**, **Save as file** | A report for a bug report: app version, settings, sync status, storage and recent errors, without task text, names or secrets. You see it first, and nothing is sent. |
| **Back up your data** | Goes to Settings → Data. |
| **Report a problem** | Opens the project's issue page in your browser. |
| **Check for updates** | In the desktop and mobile apps: asks the project's release page whether a newer version exists, then says "You have the latest version" or "Version … is available" with a **Get it** link. Needs a network connection. |
| **Releases and updates** | In the web app, in place of the check: a link to the release page. |

The update check runs only when you press the button. It tells you about a newer version; it does not install it.
