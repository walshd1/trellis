# Google Tasks two-way sync

Settings → Integrations → *Google Tasks sync* keeps the Google Tasks lists you pick in step with Trellis. Each list maps to a
Trellis project (or to the Inbox): tasks added, edited, completed or deleted on either side carry over, subtasks stay
subtasks and the order follows. It runs in the plain web page, the installed web app, the self-hosted web app and the desktop
and mobile apps, with the same Google sign-in as [two-way calendar sync](google-calendar.md). It does not run on claude.ai:
the Google connectors there don't cover Google Tasks.

## 1. Set up the Google side

Use the OAuth client from [google-calendar.md](google-calendar.md) (or create one as described there, step 1), then in the
same Google Cloud project:

1. **APIs & Services → Library** → **Google Tasks API** → **Enable**.
2. **OAuth consent screen → Data access / Scopes** → add `https://www.googleapis.com/auth/tasks` (*create, edit, organise and
   delete all your tasks*). It is a *sensitive* scope: the same rules about *Test users* and verification apply as for the
   Calendar scope.

On the web page the token exchange needs your Trellis Sync server, exactly as for the calendar (section 3 of
google-calendar.md: `TRELLIS_SYNC_GOOGLE_CLIENT_ID`, `TRELLIS_SYNC_GOOGLE_CLIENT_SECRET`, and *Exchange sign-in codes through
my Trellis Sync server*). Nothing changes on the server for Tasks.

## 2. Sign in and choose lists

1. Settings → Integrations → *Google Tasks sync* → **Sync with Google Tasks**.
2. Paste the client ID if it is not there yet and **Sign in with Google**. If you already signed in for calendar sync, the
   section says your sign-in covers Google Calendar only and offers **Allow Google Tasks**: Google asks once more, for the
   Tasks scope only, and keeps the calendar permission (`include_granted_scopes`). Calendar sync keeps working whether or not
   you allow it; Trellis never asks for the Tasks scope until you turn Tasks sync on.
3. **Load my task lists**, switch on the lists to sync and pick where each goes: *Inbox*, an existing project, or *New project
   “list name”* (made on the next sync).
4. Choose the **Direction**: *Two-way* (default) or *Import only (never change Google Tasks)*.
5. **Sync now**. Turn on **Sync automatically** to sync every 15 minutes and about 20 seconds after you change a synced task,
   while Trellis is open.

## What syncs

| Trellis | Google Tasks |
|---|---|
| Title | Title |
| Notes | Notes (up to 8,192 characters; longer notes are cut in Google only) |
| Done | Completed (completing a repeating task makes its next copy, which then syncs as a new task) |
| Due date | Due (Google keeps a date only; a Trellis time of day stays as it is, also when the date changes in Google) |
| Subtask of | Parent (Google nests one level: a deeper Trellis subtask sits under its top synced ancestor there) |
| Manual order | Position |

Everything Google Tasks has no field for (tags, contexts, priority, start and planned dates, reminders, estimates,
attachments, comments, …) stays in Trellis and is never cleared by a sync.

- **New tasks.** Open tasks in a synced list's project (for a list mapped to the Inbox: Inbox tasks without a project) go to
  Google. New open Google tasks come into the project or Inbox; completed Google tasks are not imported.
- **Deletes.** Moving a synced task to Trash deletes it in Google (its subtasks there move to the top level first, as Google
  would delete them with it); deleting a task in Google moves it to Trellis Trash. In import-only mode nothing is deleted in
  Google. Deleting a *project* whose tasks are also in Google Tasks asks first, and can leave them in Google. When the project
  a list syncs with is deleted or archived, the list's new tasks wait until you choose another project for it. A list too long
  to read whole (over 10,000 tasks) stops with an error and changes nothing.
- **Conflicts.** When both sides changed since the last sync, the newer change wins (Google's last-updated time against the
  task's) and the other version is written to the task's activity ("Google Tasks version (lost the conflict): …" or "Trellis
  version (lost the conflict): …"). A task edited in Trellis after it was deleted in Google is put back in Google.
- **Incremental.** After the first sync Trellis asks Google only for tasks changed since the last one (`updatedMin`, with
  deleted and hidden tasks included), with a full listing once a day.
- A task moved in Trellis to another project stays linked to its list. Changing a list's target starts that list over with a
  full listing (linked tasks keep their link).

## Privacy and tokens

The sign-in is the calendar's: tokens stay on the device (the page's encrypted vault, or the system keychain in the apps)
and never sync; the sync server, when it exchanges codes, keeps no Google token. Which lists sync and where they go is a
setting of this device. The link between a task and its Google task travels with the task, so another device that turns on
Google Tasks sync for the same account recognises the tasks instead of importing them twice.

## Troubleshooting

| Message | Fix |
|---|---|
| "Google Tasks says this token can't do that" | The sign-in lacks the Tasks scope: press **Allow Google Tasks**. Check the scope is on the consent screen. |
| "Sign in with Google and allow Google Tasks first." | Sign in from the Google Tasks section (or allow Tasks there). |
| Sign-in works but no lists | Enable the Google Tasks API in the same Cloud project, then **Load my task lists**. |
| `client_secret is missing` | Web page: set up the token exchange on your Trellis Sync server (google-calendar.md, section 3). |
