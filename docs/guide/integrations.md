# Integrations

This chapter covers how Trellis works with other services: calendars, issue trackers, e-mail, chat, automation
services, scripts and AI assistants. Each section says what the integration does, what it needs and where you set
it up. Moving files in and out is in [import-export.md](import-export.md). Keeping your own devices in step is in
[sync-and-devices.md](sync-and-devices.md).

## What each integration needs

Trellis runs in several places, and they can reach different things:

- **The claude.ai page** cannot contact other sites itself. It works through the connectors of your Claude account
  (Google Calendar, Gmail, Google Drive, Atlassian for Jira) and, if you run one, a Trellis Sync server.
- **The web page you open yourself, the installed web app and the desktop and mobile apps** can sign in to
  services directly. Some services refuse requests from a web page; Trellis then says so and suggests the apps or a
  sync server.
- **A Trellis Sync server** is an optional server you or your organisation runs. Many integrations below run on it,
  so they keep working while Trellis is closed. Connect it in Settings → Sync. Running one is covered in
  [../OPERATIONS.md](../OPERATIONS.md).

| Integration | Needs | Set up in |
|---|---|---|
| Calendar subscriptions (read other calendars) | Nothing; a network connection | Settings → Calendar |
| Google Calendar overlay | claude.ai with the Google Calendar connector | Settings → Calendar → Google Calendar |
| Two-way calendar sync | claude.ai connector, or your own Google or Microsoft sign-in | Settings → Calendar |
| Calendar feed of your tasks | Sync server | Settings → Integrations → Email to Trellis |
| CalDAV (Reminders, Thunderbird and others) | Sync server | In the calendar app |
| Google Tasks sync | Your own Google sign-in; not on claude.ai | Settings → Integrations |
| Issues and Microsoft 365 tasks | A token or sign-in per source; a sync server on web pages | Settings → Integrations |
| Jira (two-way) | claude.ai with the Atlassian connector | The Jira screen |
| Nextcloud and other CalDAV accounts | Sync server | Settings → Integrations |
| Microsoft 365 and Google Workspace | Sync server set up by its owner | Settings → Integrations |
| OmniProject | Sync server | Settings → Integrations |
| Gmail capture | claude.ai with the Gmail connector | Settings → Integrations → Email capture |
| Email to Trellis | Sync server and an inbound-mail service | Settings → Integrations |
| Email capture (IMAP) | Sync server | Settings → Integrations |
| Webhooks, Slack | Sync server | Settings → Integrations → Automation |
| API tokens and REST API | Sync server | Settings → Sync → API tokens |
| Command line | Sync server | A terminal |
| AI assistants (MCP) | Sync server, or the local helper | On the server |
| Links from other apps (`trellis://`) | Nothing | Settings → Integrations → URL scheme |
| Obsidian vault | A browser that can open folders | Settings → Integrations |

## Calendars

### Subscribe to a calendar

Settings → Calendar → **Calendar subscriptions (iCal URL)**. Paste a **Name** and an **iCal URL** (an address
starting with `https://` or `webcal://` from Google, Outlook, iCloud, Fastmail and others) and press **Subscribe**,
or use **Import .ics file**.

Events show read-only in Calendar, Today, Upcoming and the Planner, and their time counts as busy. Subscriptions
refresh every 30 minutes while Trellis is open. Each one has **Refresh** and **Remove**.

Settings → Calendar → **External calendars: areas, categories and colours** sets a colour for each calendar and the
areas it shows in. A feed whose events carry categories can be split into one calendar per category.

Good to know: some calendar servers refuse requests from a browser, and the claude.ai page cannot reach other
sites. Trellis then asks you to download the `.ics` file and import it. In the desktop and mobile apps the same
feature is under Settings → Sync → App: notifications, capture and more → **Calendar feeds**
([../native.md](../native.md)).

### Show Google Calendar (claude.ai)

Settings → Calendar → **Google Calendar** → **Show Google Calendar**. Inside claude.ai, with the Google Calendar
connector, your events appear read-only in the calendar views and open in Google Calendar when clicked.
**Refresh** loads them again.

### Two-way calendar sync

Settings → Calendar → **Two-way calendar sync**. This is the feature **Two-way calendar sync** in Settings → Choose
how Trellis works → Features.

Tasks with a date in the projects you choose become calendar events. Move or rename the event and the task
follows; change the task and the event follows. When both changed, the newest change wins. Completing or deleting
a task removes its event.

| Setting | What it does |
|---|---|
| **Calendar** | **Google Calendar (claude.ai connector)**, **Google Calendar (sign in with Google)** or **Outlook / Microsoft 365 (apps)** |
| **Calendar ID (empty = main calendar)** | Which calendar to use |
| **Projects that sync** | The projects whose dated tasks become events, and **Tasks without a project** |
| **Turn new events in this calendar into tasks** | Use a calendar of its own for this, or every meeting becomes a task |
| **Sync automatically** | Every 15 minutes and shortly after you change a synced task, while Trellis is open |
| **Sync now** | Runs a sync and reports what changed |

Outside claude.ai, Google needs an OAuth client of your own; the steps are in
[../google-calendar.md](../google-calendar.md). The Outlook choice uses the Microsoft account from Settings →
Integrations.

### Publish your tasks as a calendar feed

Settings → Integrations → Email to Trellis → **Calendar feed (iCal)** → **Copy my feed address**. Subscribe to that
address in Google Calendar, Outlook or Apple Calendar to see your dated tasks there. It needs a sync server. The
address is shown once; creating a new one turns the old one off, and **Turn off** stops it.

### CalDAV: Reminders, Thunderbird, DAVx5, Tasks.org

A sync server is also a CalDAV server for tasks. In the calendar or reminders app, add a CalDAV account with your
server's address (ending in `/dav/` for apps that do not discover it) and your sync token as the password. Each
project appears as a task list, and tasks without a project appear in a list called "Trellis".

### Google Tasks

Settings → Integrations → **Google Tasks sync** keeps the Google Tasks lists you pick in step with Trellis: titles,
notes, done, due dates, subtasks and order.

1. Turn on **Sync with Google Tasks** and sign in with Google (the same sign-in as two-way calendar sync; press
   **Allow Google Tasks** if asked).
2. Press **Load my task lists** and choose, for each list, the project it goes into (or the Inbox, or a new
   project).
3. Choose the **Direction**: **Two-way** or **Import only (never change Google Tasks)**.

It syncs every 15 minutes and shortly after you change a synced task, while Trellis is open. It does not run on
claude.ai. Details: [../google-tasks.md](../google-tasks.md).

Good to know:

- Encrypting your sync data stops the server-side calendar feed, capture and search, because the server can no
  longer read your tasks.
- The desktop and mobile apps may also offer **Push tasks to a device calendar** in Settings → Calendar.

## Issue trackers and task sources

### Issues and Microsoft 365 tasks

Settings → Integrations → **Issues and Microsoft 365 tasks** brings work assigned to you elsewhere into Trellis.
Each item becomes a task with a link back. Changes and closing carry over on every sync, and when both sides
changed, the newest change wins.

Choose a **Source**, give it what it asks for, optionally a **Project in Trellis**, and press **Add source**, then
**Sync now**.

| Source | Needs |
|---|---|
| GitHub issues assigned to me, GitLab issues assigned to me | A personal access token; a server address for GitHub Enterprise or self-managed GitLab |
| Microsoft To Do, Flagged email (Outlook), Microsoft Planner | The Microsoft account in Settings → Integrations |
| Gitea issues, Redmine issues | The server address and a token |
| Jira issues | Your site address, account e-mail and an API token |
| OpenProject work packages | Its address and an API key |
| Azure DevOps work items | Your organisation's address and a personal access token |
| Linear issues | A personal API key |
| ClickUp tasks, Trello cards, Nextcloud Deck cards | A token (Trello: API key and token; Deck: Nextcloud address, login name and an app password) |
| YouTrack, Bugzilla, Pagure, Taiga, Phabricator, Todoist, Kanboard, Shortcut, Trac | A token or API key, and the address of a self-hosted server |

Options:

- **Completing the task closes it there** writes completions back to the source.
- **Sync through my Trellis Sync server** lets the server fetch the sources. A web page cannot reach most of these
  services directly; tokens you add are then sent to your server once and kept there.
- **Sync sources every 30 minutes while Trellis is open**.

For Microsoft Planner, Settings → Integrations → **Microsoft Planner: new tasks** sets the default plan and bucket,
and the **Assigned to me** list shows Planner tasks assigned to you.

### Worklog upload

Settings → Integrations → **Worklog upload to issues**. Time you track on tasks that came from GitHub, GitLab or
Gitea issues goes up as a comment on the issue; on Redmine it becomes a time entry. Each day's time is uploaded
once, and more time later uploads only the difference. Press **Upload tracked time**.

### Jira through claude.ai

The **Jira** screen in the sidebar pulls your Jira issues into Trellis and sends updates back. It works through the
Atlassian connector of your Claude account, so open Trellis in claude.ai with that connector added. You choose the
projects to sync and can change the search that picks the issues. On a linked task you can refresh it, send your
changes, add a comment, and close the issue; completing a linked task offers to close it in Jira.

This belongs to the feature **Jira and Omni apps** (Features, on by default). Outside claude.ai, use the Jira task
source above.

### Pull requests

In a project's settings, **Pull requests** links GitHub pull requests and GitLab merge requests to items. A request
that names an item by its identifier in its title, description or branch is linked to it, and its state (open,
merged, closed) can move the item. The token stays on this device.

### Nextcloud and other CalDAV accounts

Settings → Integrations → **Nextcloud, CalDAV and chat notifications**. Your sync server can sync tasks and
calendars with Nextcloud or any CalDAV server, link Nextcloud files to tasks, keep a daily backup in Nextcloud and
post reminders to Nextcloud Talk or a Matrix room. Passwords and tokens stay on the server.

1. Press **Load from the sync server**.
2. Type your **Nextcloud address** and press **Sign in with Nextcloud**, then approve Trellis in the window that
   opens. For another server use **Other CalDAV account** with its address, user name and password.
3. For each calendar and task list choose **Off**, **Tasks (two-way)** or **Calendar events (two-way)**, and the
   project it belongs to.

It cannot be managed from the claude.ai page. Details: [../integrations/nextcloud.md](../integrations/nextcloud.md)
and, for openDesk and La Suite numérique,
[../integrations/opendesk-lasuite.md](../integrations/opendesk-lasuite.md).

### Microsoft 365 and Google Workspace through the server

Settings → Integrations → **Microsoft 365 and Google Workspace** connects your organisation's account to the sync
server once, so it works on every device. After the server's owner has set it up you can:

- put tasks with due dates on your Outlook calendar and follow changes made there;
- link OneDrive, SharePoint and Google Drive files to tasks (**Link a cloud file**);
- have Microsoft To Do changes arrive at once instead of at the next sync;
- turn starred Gmail into Inbox tasks, checked every 5 minutes;
- post reminders and a daily digest to Microsoft Teams or Google Chat.

When you press Connect, Trellis shows a six-digit code and opens the sign-in page, which asks for that code first. The
code proves the page was opened from your own app. Never type a code that someone else sent you: that would connect
your account to their library.

Setup for the owner: [../integrations/microsoft-365.md](../integrations/microsoft-365.md) and
[../integrations/google-workspace.md](../integrations/google-workspace.md).

### OmniProject

Settings → Integrations → **OmniProject (Jira, ServiceNow, SAP …)**. OmniProject is a hub over other project tools.
Connect it once and the work assigned to you there shows up as linked tasks. Trellis keeps only the title, status,
due date and link. Details: [../integrations/omniproject.md](../integrations/omniproject.md).

## E-mail to task

| Way | What it does | Needs |
|---|---|---|
| **Email capture** (Gmail) | Label e-mails in Gmail, then press **Import labelled emails**. Each thread becomes one Inbox task with the sender, date, the start of the message and a link back. **Remove the label after importing** is off by default. | claude.ai with the Gmail connector |
| **Email to Trellis** | **Copy my capture URL** and give it to an inbound-mail service (Mailgun, Postmark, Cloudflare Email Workers, SendGrid). Each e-mail becomes an Inbox task: the subject is the title, the text goes into the notes and the sender is added as a "From:" line. Attachments are ignored. | Sync server |
| **Email capture (IMAP)** | The server checks one mail folder and adds each new message to your Inbox. It never deletes, moves or marks mail. Use an app password. | Sync server |

All three are in Settings → Integrations. A page can also be sent the other way: **Send by e-mail** in a page's
More menu.

Good to know: anyone who knows your capture URL, or who can put mail in the watched folder, can add tasks. The
capture URL is shown once; **Turn off** revokes it.

## Capture from other apps

### Links and the URL scheme

Settings → Integrations → **URL scheme**. Links such as `trellis://add`, `trellis://show?id=today` and
`trellis://json?data=[…]` let other apps open Trellis and add or show things.

- No link adds anything until you allow the app that sends it. Under **Link providers** type the app's name and
  press **Pair an app**, or let the app ask with a pairing link. You choose how long the pairing lasts and whether
  Trellis asks each time or adds silently. A paired app can only add; it cannot read, change or delete.
- Links that change existing items need your **URL token**. Turn it on with **Allow links to change items (create
  a token)**; **New token** replaces it and **Turn off updates** removes it.
- Every link is checked strictly, and anything unexpected refuses the whole link.

Recipes for Apple Shortcuts, Raycast, Alfred and Tasker are in [../native.md](../native.md).

### Bookmarklets and the web clipper

- Settings → Integrations → **Bookmarklet**: drag **Save to Trellis** to your bookmarks bar. On any page, click it
  to open Trellis with a new task filled in from the page title, its address and the selected text. Press Enter to
  add it to the Inbox.
- Settings → Data → Bear, OneNote, CSV, export and clipper: drag **Clip to Trellis** to your bookmarks bar. Click it
  on any page and the selection, or the article, becomes a page in Trellis. A dialog lets you set the title, type
  and collection first. Pictures from the web page are not loaded until you click them.

### Sharing and shortcuts

- The installed web app can receive text, links, images, PDFs and text files shared from other apps, and can open
  `.md`, `.txt`, `.ics`, `.csv`, `.json` and `.taskpaper` files.
- The desktop app has a global quick-capture shortcut and a tray entry; the Android app has a share target and a
  Quick Settings tile. See [../native.md](../native.md).
- The desktop app can offer a **Local API** (Settings → Integrations) for scripts on the same computer. It is off
  by default, listens only on that computer and needs the token shown there.

## Automation: webhooks, Zapier, Make, IFTTT and Slack

Settings → Integrations → **Automation (Zapier, Make, IFTTT, Slack)**. It needs a sync server and is set up from
the installed web app or the apps, not from the claude.ai page. Press **Load automation settings from the server**
first.

- **When something happens in Trellis**: add a **Webhook address** and pick the events (Task created, Task
  changed, Task completed, Task deleted). Deliveries are signed and retried. The signing secret is shown once.
  **Send test** checks the address.
- **New tasks from other apps**: **Create incoming address** gives a private address, shown once. Send it a POST
  with a `title` (read like quick add) and, if you like, `notes`, `due` and `project`.
- **Slack daily digest**: paste a **Slack incoming-webhook address**, set the **Time** and turn on **Post overdue
  and due-today tasks every day**. **Post now** sends one at once.

Settings → Integrations → **Slack: reminders, capture and sending tasks** adds **Post reminders to Slack when they
come due**, **Send to Slack** in each task's menu, and **Add tasks from Slack** with a slash command or message
shortcut of your own Slack app.

Recipes for each service: [../automation.md](../automation.md).

## API tokens and the REST API

Settings → Sync → **API tokens**. Tokens let scripts, shortcuts and other apps use your tasks through your sync
server.

1. Give the token a **Name**.
2. Choose its **Permissions**: **Read**, **Write** or **Capture** (only add to the Inbox).
3. Optionally **Limit to projects** and set when it **Expires**.
4. Press **Create token** and copy it. It is not shown again.

The list shows when each token was created and last used; **Revoke** stops it at once. The API itself is described
in [../api/README.md](../api/README.md); the server's owner has to switch the public API on.

## Command line

`trellis` reads and changes your tasks from a terminal and has a full-screen view (`trellis tui`). It talks to your
sync server, needs Node 24 or later, and works over SSH. See [../cli.md](../cli.md).

## AI assistants (MCP connector)

A sync server offers an MCP endpoint, so an AI assistant can list, search and read your tasks and, if you allow
it, capture and change them. With write access an assistant can add a task with notes, dates, tags and a checklist,
edit it, move it to Trash, and create a project with its sections. Nothing an assistant does removes a task for
good: a deleted task is in Trash and can be restored.

Three levels of access, from least to most:

| Access | What the assistant can do |
|---|---|
| capture | Add tasks to your Inbox. It cannot read anything. |
| read | List, search and read tasks and projects. It cannot change anything. |
| read and write | Everything above, and change tasks and projects. |

No assistant has access until you make a secret for it, and you can revoke each one on its own. What an assistant
reads becomes part of your conversation with it, and the company behind that assistant stores it under its own
terms.

- **Named secrets** give each assistant its own access: read, capture or write, optionally limited to some projects
  and with an expiry. Every tool call is recorded in the server's audit log. Secrets are created with the server's
  API, not in the app; see [../OPERATIONS.md](../OPERATIONS.md).
- **The claude.ai page** can also use the server through a custom connector named "Trellis Sync", which is one of
  the ways to sync there ([sync-and-devices.md](sync-and-devices.md)).
- **A local helper** for desktop AI clients works on a sync folder, a backup file or the server. It is read-only
  unless started with write access.

Good to know: the MCP endpoint, like the REST API and capture, stops working while your sync data is end-to-end
encrypted.

## claude.ai connectors

When Trellis runs as a page in your Claude account it can use these connectors of that account. Add them in
claude.ai's Settings → Connectors and allow the page to use them when asked.

| Connector | Used for |
|---|---|
| Google Calendar | The read-only overlay and two-way calendar sync |
| Gmail | Email capture from a label |
| Google Drive | A place to sync ([sync-and-devices.md](sync-and-devices.md)) |
| Atlassian | Jira |
| Trellis Sync (custom) | Your own sync server |

Google Tasks sync, Trello and Microsoft sign-ins, and automation settings are not available on the claude.ai page.

## Obsidian vault

Settings → Integrations → **Obsidian vault (watch and write back)**. This is the feature **Obsidian vault**
(Features).

Press **Choose vault folder…**. Trellis imports the vault's checkboxes and TaskNotes files, re-reads notes that
change, and removes the tasks of deleted notes. With **Write completions back to the vault** on, completing or
reopening one of those tasks changes only that checkbox (or the TaskNotes status) in the note. If the line cannot
be found exactly once, nothing is written.

It needs a browser that can open folders (Chrome or Edge, or the installed app built on them). Elsewhere, import
the vault again when it changes ([import-export.md](import-export.md)).

## Plug-ins

Settings → Integrations has several plug-in sections: **Plugins**, **Plug-in catalogue**, **Install plug-ins**,
**Plug-in commands** and **Plug-in sharing and API**. This is the feature **Plug-ins** (Features).

- Plug-ins run in a sandbox and only after you turn on **Allow plugins on this device**.
- The catalogue holds example plug-ins that come with Trellis. Each is installed with **Review and install**, after
  you have read its code.
- A plug-in's commands appear in the command palette (Ctrl+K), in the plug-in commands list and, when the plug-in
  asks for it, in a task's right-click menu. You can give a command a keyboard shortcut.
- A shared plug-in travels to your other devices through sync, but nothing runs there until someone allows it on
  that device.
