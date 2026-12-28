# Sharing

Trellis has several ways to let other people see or work on your things. A shared space is a workspace that several
people edit together through a Trellis Sync server. Publishing puts a read-only copy of one page, view or form at a
public link. You can also send a page by e-mail or copy a link to an item. This chapter covers all of them, and says
for each one who can read what.

## Which way to share

| You want to | Use | Needs |
|---|---|---|
| Work on projects and pages with other people | A shared space | A Trellis Sync server |
| Let one person see a single page of a space | A guest invite for that page | A shared space that is not end-to-end encrypted |
| Show a page, a whiteboard or a task view to anyone with a link | Publish to the web | A Trellis Sync server |
| Collect requests from people outside | A published intake form | A Trellis Sync server |
| Hand someone a file | "Export as standalone HTML" | Nothing |
| Send a page's text | "Send by e-mail" | A mail program on your device |
| Point a colleague at an item you both have | "Copy link" | The other person already has access |

## Shared spaces (Labs)

A shared space is a workspace of its own that syncs through a Trellis Sync server. Nothing from your personal
workspaces goes there unless you put it there. Shared spaces are experimental ("Labs").

### Turning them on

1. Set up a Trellis Sync server in Settings → Sync first: a space is created on your server. See
   [sync-and-devices.md](sync-and-devices.md).
2. In Settings → Sync → "Shared spaces (Labs)" turn on "Turn on shared spaces (experimental)".
3. Select "Create or join a space".

The section then lists the spaces on this device, each with your role, "Manage" and "Sync now".

### Creating a space

In the shared spaces screen, under "Create a space", type a "Space name" and select "Create". You become its owner.
The space appears as a workspace of its own.

"End-to-end encrypted: the server stores only sealed data (Labs)" decides how the space is protected. It is ticked by
default when your sync server is on another machine. See "End-to-end encrypted spaces" below before you choose: some
features only work in a space that is not encrypted this way.

### Inviting people

Owners and admins invite. Open the space with "Manage" and fill in "Invite":

| Field | Choices |
|---|---|
| "Role" | The role the person gets (see the table below). |
| "Expires after" | "1 hour", "1 day", "2 days" (the default), "7 days" |
| "Number of uses" | 1 to 100; 1 by default |
| "Joining" | "after I let them in" (the default) or "at once" |

Select "Make an invite link", then "Copy link" and send it privately. Anyone with the link can join until it expires
or is used up. For an end-to-end encrypted space the link also carries the space's key.

A link that joins "after I let them in" also has "Send by e-mail", which opens your own mail program with the
space's name and the link; Trellis sends nothing itself. A link that carries the space's key has no such button,
because mail providers can read e-mail.

With "after I let them in", people who used the link appear under "Waiting to join" with "Let in" and "Decline".

### Joining a space

Open the invite link, or paste it under "Join with an invite link" in the shared spaces screen and select
"Continue". Before anything is sent, Trellis shows the space's name, its server and the role you would get, and whether
the space is end-to-end encrypted. Type "Your name in the space" and select "Join".

If the invite asks for approval, the space shows "Waiting for an admin to let you in" until an admin does.

### Roles

| Role | What it may do |
|---|---|
| "Owner" | Everything an admin may, and also: make and manage admins, "Transfer ownership", turn on end-to-end encryption. One per space. |
| "Admin" | Edit everything; invite; let people in; change the role of and remove editors, commenters, viewers and guests; set project roles; publish the space's items; read the "Audit log". |
| "Editor" | Add, change and delete items; attach files in the chat. |
| "Commenter" | Read everything; add, edit and delete own comments; write in the chat. |
| "Viewer" | Read only. An admin can raise the role. |
| "Guest" | Sees only the pages or projects shared with them, nothing else of the space. Not available in an end-to-end encrypted space. |

Trellis tells you when a space is read-only for you, for example "View only: you are a viewer in …". If you add an
item while a read-only space is open, it goes to your Personal workspace.

Admins change a member's role by picking it in the member list and then selecting "Click again to confirm". Nobody
can change their own role.

### Project roles and restricted projects

In a space that is not end-to-end encrypted, admins can select "Project roles…" on the space's screen to give a
member a different role on one project: edit rights for a viewer on one project, or view-only for an editor there.
The server enforces it.

- "Restricted: only admins and the members given a role below see this project" hides the project from every member
  below admin who has no role on it.
- "No access (hidden)" hides one project from one member. The project, its tasks, subtasks and pages are left out of
  everything the server sends that member, and their devices drop their copies.

A member who saw a project before it was restricted may still have what they copied elsewhere.

### Sharing one page with a guest or a member

In a space that is not end-to-end encrypted, the page's Share dialog (the page's More menu → "Share and publish…") has
"People with access" for admins and the owner:

- Give a member more access to this page: "Can view", "Can comment" or "Can edit".
- "Invite a guest to this page" makes a "Guest invite link". Whoever joins with it (once, within 2 days) becomes a
  guest of the space and sees only this page.

Guests and members find what was shared with them under "Shared with me". A page there opens read-only, with comments
if you may comment and an editor if you may edit. If someone changed the page while you were editing, Trellis shows
the newer text and keeps yours in the box so you can save again.

In the "Project roles…" dialog, admins can also share a whole project with a guest. Depending on the level, the guest
can view its tasks, comment on them, or add tasks to it.

### Moving a project into a space

To share a project you already have, open it and use "Share this project…" (in the project's menu or the command
palette). Choose a space you may edit, or "A new shared space". Trellis makes a copy in the space, with the project's
sub-projects and tasks, and moves your personal project to the Trash, where you can restore it. Tick "Keep my personal
project too" to keep both.

Good to know:

- Items cannot be moved into or out of a shared space in any other way. Copy them instead.
- The Inbox project cannot be shared.
- If the project had public pages, they are unpublished when it moves.

### Working together

- Changes from other members arrive within about a second while the live connection to the server is up, and every
  30 seconds otherwise.
- Trellis shows who else has the same item open ("Also here: …") and their cursors and selections in the page editor.
  On a whiteboard you see the other members' pointers with their names and outlines around what they selected.
- Two or three people can type in the same paragraph of a page or of a task's notes at once and all keep their text.
  This needs the live connection; edits made offline to the same paragraph follow the merge rules in
  [sync-and-devices.md](sync-and-devices.md).
- A task can be assigned to a member, and "Assigned to me" lists tasks assigned to you across workspaces and spaces.
- Type `@` and pick a member in a page, a task, a comment or the chat to mention them. They get a notice.
- Each space has a "Chat": messages, replies, reactions and mentions. "Discuss in chat" in a task links a message to
  that task. You can edit and delete your own messages; admins can delete any. "Notify me" chooses "Every message",
  "Mentions only" or "Nothing".
- Each active member has a person page in the space that lists what is "Assigned" to them and where they are
  "Mentioned in".

### Who edited last

A page's Info panel shows "Created by" and "Last edited by". "Last edited by" is also a property you can show as a
column or group by.

In a space that is not end-to-end encrypted, the server checks which member each change comes from. In an end-to-end
encrypted space, "Created by" and "Last edited by" are what the editing device says; the server cannot check them.
Changes to the member list and comments are signed by their author in such a space.

Owners and admins can open the "Audit log" on the space's screen: who joined, who was let in, removed or given
another role, and by whom.

### Leaving, removing and transferring

- "Leave the space" (then "Click again to confirm") takes you out. The space's items stay on this device, read-only.
- The owner cannot leave. Use "Transfer ownership" first: pick the "New owner" and select "Transfer". You become an
  admin.
- Admins remove a member with "Remove" in the member list.
- When you are no longer a member, the space says so and offers "Remove from this device", which deletes the space's
  items on this device.

A removed member keeps everything that was already synced to their devices. Removal stops new data from reaching
them; it cannot take back what they have.

## End-to-end encrypted spaces

In an end-to-end encrypted space only the members' devices hold the space's key. The server stores sealed data it
cannot read: items, comments, chat messages, chat attachments, and who is looking at what.

Your personal library's sync passphrase does not cover shared spaces. Each space is protected, or not, on its own.

### If a space is not end-to-end encrypted

Then whoever runs the sync server can read everything in the space: its items, pages and comments. So can anyone who
intercepts the connection. The Create and Join screens say so, and the space's screen shows "Not end-to-end
encrypted".

### What the server still sees

Even in an encrypted space the server sees the space's name, the members' names and roles, who sends data and when,
and how large it is.

### Fingerprints

Every device in an encrypted space has a fingerprint, shown as "Your device's fingerprint" on the space's screen and
next to each member. When someone is waiting to join, compare the fingerprint in your list with the one on their
device, over a channel you trust, before you select "Let in". A link set to join "at once" lets the person in without
that check, on the device that made the link; anyone who gets the link first gets the key.

### What is different in an encrypted space

- No guests, no per-page shares, no project roles and no restricted projects: the server cannot enforce them on data
  it cannot read.
- Publishing an item uploads a readable copy of that item and needs an extra tick. The copy is not updated
  automatically.
- A member's device that is new waits with "Waiting for an admin's device to give this device the space key".
- When a member is removed, an admin's device gives the space a new key. The removed member keeps what was already
  synced, and cannot read what is written under the new key. A member's device that has not yet seen the removal may
  keep writing under the old key for up to 48 hours.
- Large files attached to tasks go to the uploader's own sync server and are not sealed with the space's key.
- The protection holds only as long as the app itself is genuine. A server that also serves you the Trellis app could
  serve a changed one. Use the desktop or mobile app, or a web address that is not the sync server, if that matters
  to you.

The space's screen warns you when something is off, for example when other members use a newer space key that this
device was not given, or when a device wrote under the previous key after a removal.

### Encrypting an existing space

The owner can select "Turn on end-to-end encryption…" on the space's screen. First remove guests, answer people who
are waiting and unpublish the space's items. The server then deletes its readable copy: items, files, comments and the
chat history. Members' devices keep theirs, and each device is let in again by fingerprint. This cannot be undone.

## Publishing to the web

Publishing puts a read-only copy of one item on your Trellis Sync server, at a link nobody can guess. Anyone with the
link can see it; no sign-in is asked. Only that item is shared.

Publishing has a switch: Settings → Choose how Trellis works → Features → "Publishing". It is on by default. Items
already published keep updating while it is off.

### What you can publish

| Item | Where | What the public copy holds |
|---|---|---|
| A page | The page's More menu → "Share and publish…" | The page's text and the images stored with it. Sub-pages, linked views, other records and images from other sites are left out. |
| A page "With sub-pages" | The same dialog, under "What to share" | One public page with a contents list: the page and the pages under it. Hidden sub-pages and pages of another workspace are left out. |
| A whiteboard ("Edgeless") | The same dialog, for a page that has a board | The board. |
| A view of a project or saved filter | "Share" in its header → "This view as a public page" | The view's tasks as rows: title, state, priority, assignees, due date, tags and the project's properties. |
| An intake form | "Share" in a project's header → "An intake form: answers arrive in the Inbox" | The form's fields. |

### Publishing an item

1. Open the Share dialog as in the table.
2. Choose "Link expires": "Never", "In 1 day", "In 7 days" or "In 30 days".
3. Select "Publish to the web".
4. Select "Copy link" and send it. "Open" shows the public page.

### Managing a published item

| Control | What it does |
|---|---|
| "Update now" | Uploads the current state at once. |
| "New link" | Makes a new address. The old one no longer works. |
| "Unpublish" → "Confirm unpublish" | Removes the copy. The link stops working at once. |
| "Custom address" → "Save address" | Adds a readable address (lower-case letters, digits and hyphens). Anyone can guess a readable address; the random link keeps working. Clear the field and save to remove it. |

Changes you make to a published item are published automatically a few seconds later.

Settings → Sync → "Published to the web" → "Show published items" lists everything you published, with its kind, how
often it was viewed, when it expires, "Open" and "Unpublish".

### Published views: layout, votes and comments

For a published view the Share dialog has a "Public page" part: the "Layout" ("Table", "List" or "Kanban") and the
switches "Visitors can vote" and "Visitors can comment", both off by default. With comments on, "Approve comments
before they show" holds new comments until you show them. Visitors need no account. "Show visitor comments" lists the
comments, where you can show, hide or delete each one, and the vote counts.

### Form answers

A visitor fills in the form and selects "Send". The answer becomes a task in your Inbox, with a note saying which form
it came from. In an end-to-end encrypted library the server cannot write tasks, so it holds the answers until one of
your devices collects them: this happens every hour, or at once with "Fetch form answers" in Settings → Sync →
"Published to the web".

### Publishing and encryption

A published copy is always readable by the server and by anyone with the link, whatever else is encrypted.

- If your library is end-to-end encrypted, the dialog warns you and you must tick the box before you can publish.
  Only that item's copy is uploaded unencrypted; everything else stays encrypted.
- In an end-to-end encrypted space the same tick is needed, and the copy is not updated by itself: use "Update now".

Good to know:

- In a shared space only admins and the owner can publish. The copy goes to the space's server.
- A saved filter publishes your personal tasks only, and cannot be published or updated while a shared space is open.
- The images of a published page are limited to 4 MB in all.
- The public view does not show task ids.
- Without a sync server you cannot publish. Use the HTML export instead.

## Exporting a page as a web file

"Export as standalone HTML" in the Share dialog of a page or view saves one `.html` file with no scripts and with the
images inside it. It is the same page the server would show. It needs no server, and nothing is uploaded: you share the
file yourself.

## Sending a page by e-mail

The page's More menu → "Send by e-mail" opens your own mail program with a new message: the page's title as the
subject and its text, as Markdown, as the message. If the page has a public link, the message starts with that link.

Trellis sends nothing itself and asks no server. A long page does not fit in such a message: the e-mail then holds its
first part, and Trellis tells you so. Export the page to send all of it; see [import-export.md](import-export.md).

## Copying a link

These links open an item in Trellis. They do not publish anything: the person who opens one needs access to the item
already, in the same library or in a shared space you are both in.

| Link | Where |
|---|---|
| "Copy link to page" | The page's More menu |
| "Copy link to block" | A block's menu in the page editor |
| "Copy link" | A task's panel and a task's menu |
| "Copy link to element" | The menu of a selected whiteboard element |

To give someone outside a link they can open, publish the item and use "Copy link" in the Share dialog.

How shared and published data is protected is summed up in [privacy-and-security.md](privacy-and-security.md).
