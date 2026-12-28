# Privacy and security

This chapter says where your data is kept, what leaves your device and when, and what each protection in Trellis does
and does not do: the app lock, encryption of this device's data, the sync passphrase, encrypted shared spaces, API
tokens and the connector for AI assistants. It also covers the sandbox, deleting your data and reporting a security
problem. The full threat model, written for people who run or change Trellis, is in
[../SECURITY-MODEL.md](../SECURITY-MODEL.md).

## The short version

| Question | Answer |
|---|---|
| Where is my data? | On the device you use. On claude.ai it is kept in your Claude account. |
| Does anything leave the device by itself? | No. Data leaves when you set up sync, sharing, an integration or AI, and goes only where that feature sends it. |
| Can my sync provider read my data? | Not with end-to-end encryption on, which is the default for a destination on another machine. Without it, yes. |
| Does the app lock encrypt my data? | No. It hides Trellis on this device. Encrypting this device's data is a separate switch. |
| What if I lose my sync passphrase? | It cannot be recovered. The synced copy cannot be read again; the data on each device stays readable there. |
| What if I forget my app lock PIN or passphrase? | The only way back in is to erase Trellis's data on this device. |

## What stays on this device

Everything you create is stored on the device first: tasks, projects, pages, whiteboards, files, settings and
history. Trellis works without a network connection and without an account.

- In the desktop and mobile apps and in the web app, the data is in the app's or the browser's own storage on this
  device. The sync status label says "Saved on this device" or "Saved in this browser".
- On claude.ai the page keeps your data in your Claude account ("Synced to your account"). If you open the page
  without being signed in, it says that tasks are saved in this browser only.

Some things never leave the device, whatever you turn on:

- The app lock, its PIN or passphrase and its passkey. The lock is per device and is never synced.
- Passwords, tokens and keys you enter for sync, integrations and AI. In a browser they are stored encrypted with a key
  the browser keeps for Trellis; in the desktop and mobile apps they are in the system's keychain or secure storage.
  They are not part of sync, backups or exports. In a browser that offers neither a local database nor Web Crypto,
  they are kept only until the page closes.
- Your sync passphrase. It is not stored at all, unless you choose "Remember on this device", which keeps the derived
  key (not the passphrase) on this device.
- The record of which destinations you chose to sync to without end-to-end encryption.

Good to know:

- By default the data on the device is not encrypted by Trellis. Anyone who can read the browser profile or the
  device's storage can read it. See "Encrypting this device's data" below.
- A browser may clear a site's data when the device runs low on space. Settings tells you when the browser does not
  promise to keep Trellis's data. Keep backups; see [sync-and-devices.md](sync-and-devices.md).

## What leaves the device, and when

Nothing is sent until you turn on a feature that sends it.

| When you | What is sent | To whom |
|---|---|---|
| Set up sync | Your library: tasks, projects, pages, settings that sync, attached files | The destination you chose. Encrypted on the device first when end-to-end encryption is on. |
| Join or create a shared space | That space's items, comments and chat | The space's sync server and the other members |
| Publish a page, view or form | A readable copy of that one item | Your sync server, and anyone who has the link |
| Use "Send by e-mail" | The page's text | Your own mail program; Trellis sends nothing |
| Use an AI feature | The text you ask about | The AI provider you set up, or Claude on claude.ai. See [ai.md](ai.md). |
| Connect an integration or a calendar | What that integration needs | That service. See [integrations.md](integrations.md). |
| Turn on push notifications from a sync server | Reminders, which the server sends to this device through the browser's push service | With an app lock set, the text is only "You have a reminder." |
| Open a note that shows an image from another site | A request for the image | That site, which then sees your network address. Trellis sends no referrer with it. |

Images from other sites are held back until you select them in three places: in answers from AI, in notes of a shared
space (the placeholder reads "Image from … (not loaded). Load it"), and in tasks that a link added.

The diagnostic report in Settings → About ("Copy diagnostic report") is shown to you first. It leaves the device only
when you copy or save it yourself. Nothing is sent. The debug log is off until you turn it on, is kept on this device,
and does not record task titles or notes.

## App lock

The app lock asks for a PIN or a passphrase when Trellis opens and after a time without use. It is in Settings →
General → "App lock".

**What it is.** A privacy screen. It hides your data from other people who use this device. It does not encrypt
anything: the data on disk is stored exactly as without a lock. Trellis says so in the section itself.

### Setting it up

1. Choose "PIN (4–12 digits)" or "Passphrase (6 or more characters)".
2. Type it under "New PIN or passphrase" and "Repeat it".
3. Select "Turn on app lock".

| Setting | What it does |
|---|---|
| "Lock after inactivity" | Locks after the chosen number of minutes without input. |
| "Lock when Trellis is hidden or minimised" | Locks as soon as the window or tab is hidden. |
| "Lock now" | Locks at once. Also in the command palette, and Ctrl+Shift+L (Cmd+Shift+L on a Mac). |
| "Change PIN or passphrase" | Needs the current one. |
| "Remove app lock" | Needs the current one. Also removes the passkey. |

### While Trellis is locked

- Nothing of your library is shown, the window title is just "Trellis", and the app's keyboard shortcuts do nothing.
- Notifications carry no task text: they say "You have a reminder." The Complete and Snooze buttons on a notification
  still work, so someone holding the locked device can complete or snooze the reminder they see.
- Sync and automatic backups keep running in the background, so a locked device stays up to date. This is different
  when this device's data is encrypted; see the next section.
- "Lock now" locks every open tab.

### Wrong attempts

After three wrong attempts Trellis makes you wait, starting at 15 seconds and doubling with each further attempt, up
to one hour. Reloading does not reset the count.

### Passkey unlock

Where the browser has a built-in authenticator (a fingerprint or face sensor, or the device's PIN) and the page is a
secure one (HTTPS or localhost), "Add a passkey" lets you unlock with it. You type your current PIN or passphrase to
add one. The lock screen then offers "Use passkey". Your PIN or passphrase keeps working. "Remove the passkey" takes
it away.

Like the PIN, a passkey only opens the screen, unless this device's data is encrypted (next section).

### If you forget it

"Forgot it?" on the lock screen is the only way back in. After a warning, "Erase and start over" erases everything
Trellis keeps on this device: tasks, pages, files, settings and the sync setup. Copies on your sync server, in your
sync folder or on other devices stay; set up sync again to get them back. Anyone holding the device can do this. It
destroys the local copy; it does not reveal it.

### What the app lock does not protect against

- Someone who can read the browser profile or the device's storage. The data is not encrypted by the lock.
- Browser developer tools, browser extensions, or other software running as you on the device.
- Guessing a short PIN by someone who has copied the device's storage. A passphrase is much stronger.
- Reminders the system scheduled before you set the lock, until they are scheduled again.

## Encrypting this device's data

Settings → General → "App lock" → "Encrypt this device's data" stores your data on this device encrypted with the
lock passphrase. Someone who copies the device's storage, or takes the device while it is switched off, then cannot
read it.

It needs a passphrase lock. A PIN of 4 to 12 digits is too easy to guess for this, so Trellis asks you to change the
lock to a passphrase first.

1. Set an app lock with a passphrase.
2. Select "Encrypt this device's data" and tick "I understand: a forgotten passphrase means erasing this device's
   data."
3. Keep Trellis open while it encrypts.

| Encrypted | Not encrypted |
|---|---|
| Tasks, projects, pages and settings | Backups you download or save to a folder, and exports |
| The change log and page versions | A live Markdown folder |
| Large files kept on this device | The AI chat history |
| Automatic backups | Device settings such as the sync setup (their passwords and tokens are stored encrypted separately) |
| | Record ids, how many records there are and how large they are |

What changes while it is on:

- While Trellis is locked nothing can read the data. Sync and backups wait until you unlock, and no reminder is shown
  by the page.
- Locking reloads the page, so the key and the readable data leave memory.
- Recovery snapshots and the undo history are kept only until Trellis closes.
- The lock must stay a passphrase. To go back to a PIN, select "Stop encrypting this device's data" first.
- A passkey can open the encrypted data only after you allow it with your passphrase ("Let the passkey open it"), and
  only where the browser and the authenticator support it. Otherwise the lock screen asks for the passphrase.

Good to know:

- There is no recovery key. A forgotten passphrase means "Forgot it?" and erasing this device.
- It does not protect against someone who gets the device while Trellis is unlocked, against software running in the
  unlocked page, or against a weak passphrase.
- It is not available in the page on claude.ai or in the sandbox, and it needs a browser with a local database and
  Web Crypto.

## The sync passphrase

The sync passphrase protects what leaves the device. With it, Trellis encrypts your data on the device before upload,
so the sync destination stores data it cannot read and cannot change without your devices noticing. Setting it up is
in [sync-and-devices.md](sync-and-devices.md).

It is separate from the app lock. The lock is for one device; the sync passphrase is the same on all your devices.
Forgetting one does not affect the other.

### Without it

If you choose "Continue without end-to-end encryption", your synced data is protected only by the connection (HTTPS)
and by the provider's own sign-in. Whoever runs the destination can read and change it. So can anyone who breaks or
intercepts the connection, for example a network proxy that inspects encrypted traffic, or someone with a forged
certificate. Trellis keeps "Not end-to-end encrypted" on screen until you turn encryption on.

Two destinations are not asked, because they are on this device: a sync server on the same computer, and the desktop
app's folder option. For a folder, whatever program syncs that folder elsewhere is outside Trellis: the files in it are
readable unless you turn on encryption yourself in Settings → Sync → Encryption.

### What the destination still sees with it

Even with end-to-end encryption the destination sees how large the encrypted data and the attachments are, when and
how often each device syncs, how many devices there are, and your network address. Files uploaded before you turned
encryption on stay readable on a sync server until they are removed there. Files that a sync server receives directly,
such as e-mail sent to it or files added through its API, are not covered.

### What it does not protect against

- A destination that holds data back or shows a device an old copy. Trellis refuses a copy older than one it has
  already seen from the same device, and warns in Settings → Sync when a device stays silent, but it cannot force a
  server to deliver.
- A device of yours that someone else controls.
- A weak passphrase. New passphrases need 12 characters and must pass a check, but you can still choose a guessable
  one.
- On a sync server, the features that need the server to read your tasks stop working while encryption is on: its
  task API, capture, calendar feed and connector search.

### If you lose it

The passphrase cannot be recovered. Trellis does not store it and no server has it. Without it the synced copy cannot
be read again. Your data on each device stays readable on that device.

- If one device still has sync unlocked, set a new passphrase there with Settings → Sync → "Change sync passphrase"
  and enter the new one on your other devices.
- A 12-word recovery phrase is a passphrase in another form. It is shown once. If you lose it, the same applies.
- "Remember on this device" means you are not asked again on that device. It also means anyone who can open that
  browser profile or app can read your synced data.

If you turned on phrase sign-in for a Trellis Sync server, anyone who has your 12 words and the server's address can
open and change your library. It is off by default, and you can turn it off in Settings → Sync.

## Shared spaces

A shared space is protected on its own. Your sync passphrase does not cover it.

- In an end-to-end encrypted space only members' devices hold the key, and the server stores sealed data. The server
  still sees the space's name, the members' names and roles, and who sends data and when.
- In a space that is not end-to-end encrypted, whoever runs the server can read everything in it. The space's screen
  says "Not end-to-end encrypted".
- A removed member keeps what was already synced to them. In an encrypted space they cannot read what is written once
  an admin's device has given the space a new key. A member's device that has not yet seen the removal may keep writing
  under the old key for up to 48 hours.
- An invite link lets whoever has it join until it expires or is used up. For an encrypted space it carries the key.
  Send it privately.
- The protection of an encrypted space holds only as long as the app itself is genuine. A server that also serves you
  the app could serve a changed one.

Details and the steps are in [sharing.md](sharing.md).

## Published items

A published page, view or form is a readable copy on your sync server. Anyone with the link can see it without
signing in, and so can whoever runs the server. This is true even when your library or the space is end-to-end
encrypted; Trellis asks you to tick a box first in that case. "Unpublish" stops a link at once, and "New link"
replaces it. A custom address is easier to guess than the random link.

## Text from other people

Notes, comments, imported files, shared pages and AI answers can come from somewhere you do not control. Trellis
shows such text through a cleaner that removes scripts, frames, event handlers and unsafe links and keeps the
formatting, and a second check removes the same things from anything added to the screen afterwards. Links may only
use ordinary schemes such as `https:`, `mailto:` and `tel:`. Trellis also hides passwords, tokens and keys it knows
about from messages on screen and from the debug log.

## API tokens

API tokens let scripts, shortcuts and other apps use your tasks through your Trellis Sync server. They are in Settings
→ Sync → "API tokens" and need a Trellis Sync server.

To make one, give it a "Name", choose its "Permissions", and optionally "Limit to projects (optional)" and "Expires".
Then select "Create token" and copy it at once: it is not shown again.

| Permission | What the token may do |
|---|---|
| "Read" | List and read tasks, projects, pages and attachments |
| "Write" | Create, change, complete and delete |
| "Capture" | Only add to the Inbox |

"Expires" offers 7, 30 or 90 days, a year, or "Never". A token limited to projects sees and changes only tasks in
those projects and cannot read the whole library.

Good to know:

- Give each token only the access it needs, and "Revoke" it when you stop using it. A revoked token stops working at
  once.
- A token is as good as a key to what it covers. Anyone who gets it can use it until it expires or is revoked.
- Removing a device does not revoke tokens that are not tied to a device. Settings → Sync → Devices lists them under
  "Not tied to a device".
- With end-to-end encryption on, the server cannot read your tasks, so tokens cannot read or change them.

How to call the API is in [../api/README.md](../api/README.md).

## The connector for AI assistants

A Trellis Sync server can offer a connector (an MCP endpoint) so that an assistant such as Claude can work with your
tasks. The page on claude.ai also uses it to sync, as "Trellis Sync server (via claude.ai connector)". The connector
is made on the server by the person who runs it; see [../OPERATIONS.md](../OPERATIONS.md).

What matters from your side:

- A connector secret has the same kinds of permission as an API token: read, capture and write, and it can be limited
  to projects. The server enforces them for every tool the assistant calls.
- A newly made named secret can only read. Capture lets the assistant only add to the Inbox. Write is needed before
  it can change anything.
- A connector address that carries its secret in the address itself has every permission. Treat such an address like
  a password, and ask for it to be revoked when you no longer use it.
- The server records every call an assistant makes through the connector in its audit log.
- Text that reaches your tasks from e-mail, forms or other sources is still untrusted when an assistant reads it. Do
  not give an assistant write access you would not give the people who can send you such text.
- With end-to-end encryption on, the connector cannot read or search your tasks.

On claude.ai, each connector also needs your approval there. Trellis tells you when a connector is missing, needs to
be reconnected or is blocked by your organisation's policy.

## The sandbox

Settings → Data → "Sandbox (sample data)" → "Open sandbox…" opens Trellis with fictional tasks, projects, people and
dates. Use it to try things out, record a video or take screenshots without showing your own data.

- Nothing you do in the sandbox is saved, synced, reminded or exported. Your own library stays as it is.
- Sync, snapshots and AI calls are off while it is open.
- You can reset the sample data or leave the sandbox at any time.

Plug-ins use a different kind of sandbox: each one runs in a closed frame without access to the page, your sign-in or
your other data, and can reach your tasks only through the plug-in interface. See [integrations.md](integrations.md).

## Deleting your data

Deleting in Trellis is done per place, because your data can be in several.

| Where | How |
|---|---|
| A single item | Delete it; it goes to the Trash, and emptying the Trash removes it for good. The deletion syncs to your other devices. |
| This device | "Forgot it?" → "Erase and start over" on the app lock screen erases everything Trellis keeps here. |
| Another device | Settings → Sync → Devices → "Remove". With "Erase removed devices" on, the device erases its Trellis data the next time it connects. |
| A sync folder, WebDAV, Drive, Dropbox or OneDrive | Delete the "Trellis Sync" folder there yourself. |
| A shared space on this device | "Remove from this device" on the space's screen, once you have left or been removed. |
| A published item | "Unpublish". |
| An API token | "Revoke". |
| Backups and snapshots | "Delete backup" and "Delete snapshot" in Settings → Data. Files you downloaded are yours to delete. |

### An account on a hosted server

If your sync server has accounts, Settings → Sync → Account has:

- "Download my data": a ZIP file with your account, devices, library, the spaces you created, your organisations and
  the audit entries about you.
- "Delete my account": your library, devices and everything you stored are deleted for good after a waiting period
  that the page states. Until then you can select "Cancel the deletion". Transfer or delete the organisations you own
  first.

Deleting the account does not erase the copies on your devices.

On a server without accounts, ask the person who runs it to delete your library there.

## Reporting a vulnerability

Report a security problem privately, never in a public issue: see SECURITY.md in the repository root for the private
channel. The threat model and the guarantees Trellis aims to keep are in
[../SECURITY-MODEL.md](../SECURITY-MODEL.md).
