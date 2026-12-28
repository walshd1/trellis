# Sync and devices

Trellis keeps your data on the device you are using. Sync is optional: it keeps several devices in step through a
place you choose. This chapter covers the sync options and how to set each one up, the sync passphrase, what the sync
status tells you, how edits from two devices merge, adding and removing devices, accounts on a server that has them,
what to do after a problem, and backups.

## Where your data is saved

The sync status label in the app says where the open library is kept.

| Label | Meaning |
|---|---|
| "Saved on this device" | The desktop app, the mobile app or the web app keeps your data in its own storage on this device. |
| "Saved in this browser" | The page keeps your data in this browser only. |
| "Synced to your account" | On claude.ai, the page keeps your data in your Claude account. |
| "Opening…" / "Opening your lists…" | Trellis is still loading your data. |

Next to that label Trellis shows a marker when sync needs your attention: "Not end-to-end encrypted" or "Sync paused:
enter the passphrase". Both are explained below. Select the marker to act on it.

## The sync options

Open Settings → Sync and pick a destination under "Sync with". "Off" turns sync off. Which options you see depends on
where Trellis runs; an option that cannot work where you are is shown as "(not available here)" or "(apps only)".

| "Sync with" option | Where you can use it | What it needs |
|---|---|---|
| "Trellis Sync Server (direct)" | The web page and the installed web app | A Trellis Sync server, its address and an access token |
| "Trellis Sync Server (self-hosted)" | The desktop and mobile apps | The same |
| "Trellis Sync server (via claude.ai connector)" | The page on claude.ai | A custom connector named "Trellis Sync" in claude.ai |
| "Google Drive (claude.ai connector)" | The page on claude.ai | Your Google Drive connector in claude.ai |
| "Google Drive" | The desktop and mobile apps | A Google OAuth client ID and a Google sign-in |
| "WebDAV" / "WebDAV / Nextcloud" | The web page, the installed web app and the apps (not claude.ai) | A WebDAV folder address, user name and password |
| "Dropbox" | The apps, the web page and the installed web app | A Dropbox app key and a Dropbox sign-in |
| "OneDrive" | The apps, the web page and the installed web app | A Microsoft application (client) ID and a sign-in |
| "Folder (Dropbox, iCloud Drive, OneDrive…)" | The desktop app | A folder that another program keeps in sync |
| "Folder on this computer (Chrome / Edge)" | The web page and the installed web app in Chrome or Edge | The same |

There is also direct sync between your own devices with no server in between; see "Direct sync between devices"
below.

With every option except a sync server, each device keeps its own file in a "Trellis Sync" folder at the destination
and reads the other devices' files. A Trellis Sync server keeps one copy that all your devices share. Running such a
server is described in [../OPERATIONS.md](../OPERATIONS.md).

Good to know:

- "This device's name" in Settings → Sync is the name your other devices see for this one.
- Changing the destination later is allowed. If some attached files are neither on this device nor at the new
  destination, Trellis lists them under "Some files can't move with sync" before it continues. Nothing is deleted.

## Setting up each option

### A Trellis Sync server

1. In Settings → Sync choose the server option for your platform.
2. Type the "Server address" (an `https://` address) and the "Access token" the person who runs the server gave you.
   The token is not shown again after you type it; the field then says "Saved. Type to replace".
3. Optional: type a "Backup server address (optional)" if the server has a standby. Trellis switches to it when the
   main address stops answering as the main server and goes back on its own later. While it uses the backup, Settings
   says "Synced through the backup server" and offers "Use the main server again".
4. In the apps, "Test connection" checks the address and token.
5. Select "Sync now".

Good to know:

- A plain `http://` address works only for an address on your local network. "Allow insecure connections (HTTP)"
  lifts that for any host; your tasks and access token then travel unencrypted, and Trellis keeps a warning on screen
  while it is on. While you sync over plain HTTP a banner says so; "Dismiss for this server" hides it.
- In a browser the server must allow the page's address. The web app that the server itself serves always can.
- New devices do not need the token. See "Adding a new device".

### A Trellis Sync server from claude.ai

The page on claude.ai cannot reach a server directly. The person who runs the server creates a connector address on
it; in claude.ai you open Settings → Connectors → Add custom connector, paste that address and name the connector
"Trellis Sync". Then choose "Trellis Sync server (via claude.ai connector)" in Trellis. With this option sync runs
only when you press "Sync now".

### Google Drive

- On claude.ai, choose "Google Drive (claude.ai connector)". It uses your Google Drive connector, and Trellis only
  reads and writes files whose names start with `trellis-sync-`.
- In the apps, choose "Google Drive", enter an "OAuth client ID" (see [../google-oauth.md](../google-oauth.md)) and
  select "Sign in with Google". Trellis keeps its files in a "Trellis Sync" folder in your Drive. "Allow access to all
  of Drive" is only needed to read sync files that the claude.ai Drive connector wrote; without it Trellis sees only
  files it created. "Sign out" ends the connection.

### WebDAV or Nextcloud

Enter the folder address, your user name and a password. Create an app password on the server for this, not your main
password. Trellis creates a "Trellis Sync" folder there. The details are saved on this device only.

In a browser the WebDAV server must allow requests from the page. If it does not, and you have a Trellis Sync server
set up, the web page reaches the WebDAV folder through that server.

### Dropbox and OneDrive

Enter the "App key (client ID)" for Dropbox or the "Application (client) ID" for Microsoft (and a "Tenant (optional)"),
then select "Sign in with Dropbox" or "Sign in with Microsoft". You can also paste an access token under "Or paste an
access token". A "Connected" chip shows when it worked; "Sign out" ends it. Signing out of Dropbox also asks Dropbox to
revoke Trellis's access.

Dropbox has a "Test connection" button and can hold large attachments in "Trellis Sync/attachments". OneDrive keeps one
file per device in OneDrive → Apps → (your app) → Trellis Sync.

### A synced folder

Choose the folder option and select "Choose folder…". Pick a folder that Dropbox, iCloud Drive, OneDrive, Syncthing or
Google Drive for desktop keeps in sync. Trellis writes one file per device into a "Trellis Sync" folder inside it, and
the other program moves the files between your computers.

In Chrome and Edge the browser may ask again for permission to use the folder. Settings then shows "Allow access", and
automatic sync waits until you allow it. "Change folder…" picks another folder and "Forget folder" removes the choice.

## The sync passphrase and end-to-end encryption

End-to-end encryption means Trellis encrypts your data on the device, with a passphrase only you know, before anything
is sent. The destination then stores sealed data that it cannot read or change unnoticed.

It is the default for every destination that is not this device: a sync server on another machine (also one on your
local network), a WebDAV folder, Dropbox, OneDrive, Google Drive, the claude.ai connector to a server, and the folder
option in the web page. A sync server on the same computer (localhost) and the desktop app's folder option are not
asked.

### The first sync

The first sync to such a destination is held until you choose:

1. The dialog "Protect your sync with end-to-end encryption" asks for a "Passphrase" and "Repeat passphrase". A new
   passphrase needs at least 12 characters and must not be a common password, an e-mail address or a name Trellis
   knows. A strength meter shows as you type, and "Generate a passphrase" makes one for you.
2. Select "Turn on encryption and sync".

If your library already has a passphrase from another device, select "This library already has a sync passphrase" and
enter that one. Use the same passphrase on every device.

To go without, select "Continue without end-to-end encryption" and confirm with "Sync without encryption". Closing the
dialog is not a choice: the sync stays held.

### If you sync without it

Then your data at that destination is protected only by the connection (HTTPS) and by the provider's own sign-in.
Whoever runs the destination can read and change your synced data, and so can anyone who breaks or intercepts the
connection. Trellis shows "Not end-to-end encrypted" next to the sync status and in Settings → Sync until you turn
encryption on. The marker cannot be hidden. Select it to turn encryption on at any time.

### Settings → Sync → Encryption

The "Encryption" box shows "On", "Off" or "Locked".

| Control | What it does |
|---|---|
| "Turn on encryption" | Sets a passphrase and encrypts from the next sync on. |
| "Generate a 12-word recovery phrase" | Makes 12 words to use as the passphrase. They are shown once; you type them back to confirm. |
| "Use your recovery phrase" | Opens the sync data with your 12 words. The first four letters of each word are enough. |
| "Unlock and sync" | Enter the passphrase on a device where sync is locked. |
| "Remember on this device" | Keeps the key on this device so you need not unlock after reopening. Anyone who can open this browser profile or app can then read your synced data. |
| "Forget key on this device" | Locks sync here until the passphrase is entered again. |
| "Turn off encryption" | After "Confirm: write plain data", the next sync writes readable data. |
| "Change recovery phrase…" | Makes 12 new words; the old ones stop opening new data. |

Settings → Sync → "Change sync passphrase" sets a new passphrase from the next sync on. It is offered while sync is
unlocked on this device. Your other devices then ask for the new passphrase, and on a Trellis Sync server they are
signed out and must be added again. A device keeps older keys, read-only, for data sealed before the change; "Forget
old keys" removes them once every device has synced.

A device follows a changed key only when a device it trusts made the change. A device you added with "Add a device"
trusts the device that approved it, and follows without asking. A device you set up by typing the passphrase shows
"Check this key change" in Settings → Sync the first time: it names the device that changed the key and shows a
fingerprint. Compare it with "This device's fingerprint for key changes" in Settings → Sync on that device, then choose
"Use the new key". If you did not change the passphrase and do not know the device, choose "Ignore it" and change your
passphrase from a device you trust. Until you answer, that device does not sync.

Large files on a Trellis Sync server are encrypted again with the new key after a change, by the device that attached
them, and the copy under the old key is deleted from the server three days later.

### What changes on a sync server

A sync server cannot read encrypted data. It stores it as it is and each device does the merging. The server's task
API, capture, calendar feed and connector search stop working until encryption is off.

### If you lose the passphrase

The passphrase is not stored anywhere and cannot be recovered. Without it the synced copy cannot be read again. Your
data on each device stays readable on that device. Write the passphrase down or keep it in a password manager. More in
[privacy-and-security.md](privacy-and-security.md).

## Syncing, automatically and live

- "Sync now" in Settings → Sync runs a sync at once.
- "Sync automatically while open" syncs every 5 minutes while Trellis is visible, after you have synced once since
  opening it. It also syncs when you come back to Trellis and, in the web page, shortly after you edit.
- On claude.ai, "Sync when this page opens" (under "Automatic sync on this page") also syncs as soon as the page opens
  and every 15 minutes, and retries a failed sync after 1, 2, 4, 8 and then every 10 minutes.
- With a Trellis Sync server, Settings → Sync → "Live updates" shows whether changes from your other devices arrive
  within seconds ("Connected: …") or on a schedule. Other sync services are always checked on a schedule.
- Settings → Sync → "Live upload" has "Upload changes right away": your edits go to the sync server about 1.5 seconds
  after you stop typing. Turn it off to upload only when this device syncs.
- Automatic sync is paused while sync encryption is locked.
- With several tabs open, only one of them runs automatic sync.

"Choose which settings sync" in Settings → Sync picks which groups of settings this device sends and takes: contexts
and tags, saved filters and perspectives, the daily log and stats, GTD preferences, language and display, and the
calendar. Projects, areas, tasks and workspaces always sync.

## Reading the sync status

Settings → Sync shows "Last synced", the "Last result" and a "Sync history" of the last 10 runs on this device.

| Message | Meaning |
|---|---|
| "Synced: 3 added, 1 updated, 0 removed" | What the sync changed on this device. |
| "No conflicts" / "2 conflicts resolved" | How many items were changed on two devices and merged. |
| "Changes only: … sent, … saved" | The sync sent only the changes, and how much smaller that was than a full copy. |
| "Not synced yet on this device" | No sync has finished here. |
| "Failed (code)" | A run in the history failed; the line above the history says why. |
| "Skipped 1 unreadable file." | A device file at the destination could not be read and was left out. |
| "Before the first sync, choose how to protect it: …" | The first sync is held until you set a passphrase or confirm going without. |
| "The sync data is encrypted. Enter the passphrase under Settings → Sync → Encryption." | Another device turned encryption on. Enter the same passphrase here. |
| "That passphrase didn't open the sync data. …" | The passphrase is wrong. Nothing was changed. |
| "Sync left out … sync file(s) that were not encrypted or were older than data already seen." | With encryption on, Trellis never merges unencrypted or replayed data. Turn encryption on on every device. |
| "Sync stopped: the server's copy is older than one this device has seen." | See "After a problem". |
| "Trellis stopped talking to your sync server" | The server's identity changed. See "After a problem". |
| "Reconnect … in claude.ai Settings → Connectors, then try again." | A connector's sign-in expired. |

"Other devices" lists the devices seen at the destination and when each was last seen.

Settings → Sync → "Last confirmed writes" lists the newest change from each of your other devices that this device
could verify end to end. If a device the server reports as active stays silent for longer than the time you choose
under "Warn when a device stays silent for", Trellis shows a warning in the status area. It may only mean that the
device is switched off or waiting for its passphrase. Without sync encryption these times are only what the server
reports, and no warning is raised.

## Conflicts and how edits merge

You do not have to resolve conflicts by hand. When the same item changed on two devices, Trellis merges:

- Changes to different fields of the same task, project or page are both kept (a new title on one device and a new
  due date on another).
- For the same field, the newer change wins.
- Lists inside an item, such as checklist steps or tags, merge item by item. Long text merges paragraph by paragraph,
  so two devices can edit different paragraphs of the same page.
- If two devices edit the same paragraph while offline, the later one wins that paragraph. Trellis keeps no conflict
  copy of it.
- A deletion carries over to the other devices. Restoring the item from the Trash brings it back everywhere.
- If an editor is open when a sync brings in someone else's change to the same text, the editor takes the change in
  and keeps what you typed.

## Adding a new device

With a Trellis Sync server, each device signs in with a key of its own, so a new device does not need the server's
token. A device that is already set up approves it.

On the new device:

1. Open Settings → Sync and select "Add this device with another device…", then "Get a code".
2. The new device shows an 8-digit code.

On a device that is already set up:

3. Open Settings → Sync → Devices, select "Add a device…" and type the code from the new device.
4. Both screens now show a short comparison code. Check that they match. If they differ, select "Codes differ:
   decline" here and "The codes differ" on the new device: someone may be interfering.
   On the new device select "The codes match". It takes the sync key only after you have confirmed there too.
5. Select "Codes match: approve…" and confirm with this device's app lock PIN or passphrase, or "Use passkey". This is
   asked every time. Without an app lock you can type your recovery words instead, or set a PIN first.

The new device then says "This device was added. Syncing…". Approving gives it full access to the library, and the
encryption key if you use one. Both screens also show the server's fingerprint, which must be the same on both.

Other ways to set up a new device:

- "Sign in with a recovery phrase": type the server's address and your 12 words. This works only after you turned on
  phrase sign-in on your first device (Settings → Sync → "Turn on phrase sign-in…"). It is off by default, because
  anyone with the 12 words and the server address can then open and change the library. "Turn off phrase sign-in"
  removes the devices that signed in with the words.
- Type the server address and access token as on the first device.
- With any other sync option, set up the same destination on the new device and enter the same sync passphrase.

Direct sync pairs devices by showing a code or a QR code on one device and pasting or scanning it on the other; see
below.

## The device list

Settings → Sync → Devices appears when this device syncs with a Trellis Sync server. It lists every device with how
it was added, when it was added and when it was last seen. This device is marked "This device".

| Control | What it does |
|---|---|
| "Rename" | Changes a device's name. |
| "Remove" | The device stops syncing at once and cannot sign in again unless a device approves it or you use your recovery words. |
| "Sign out" | This device stops syncing with the library. Its data stays on it. |
| "Erase removed devices" | On: a removed device erases its Trellis data, keys and caches the next time it connects. Off: it keeps its data and only stops syncing. |
| "Add a device…" | Starts the approval described above. |
| "Recent activity" | Devices added, removed, renamed, and key changes. |

When a device is added you get a notice with "Not you? Remove it". A removed device shows "This device was removed" and
offers "Ask to be added again".

Under "Not tied to a device" the list shows tokens and addresses that were made with the setup key or before devices
had keys of their own. Removing a device does not revoke them; use "Revoke" or "Revoke all of them".

Good to know:

- A removed device that never connects again is not erased. Erasing happens when it next reaches the server.
- Too many wrong pairing codes pause adding devices for a while.

## Server identity

Settings → Sync → "Server identity" shows the fingerprint of your sync server's key and how this device came to trust
it. If the server later shows a different key, Trellis stops syncing and opens "Trellis stopped talking to your sync
server". Trust the new key only if its fingerprint matches the one the server's operator gives you; then tick "I
compared the new fingerprint and it matches" and select "Trust the new key". Otherwise select "Keep blocking".

## Accounts on a hosted server

Some Trellis Sync servers have accounts. Settings → Sync → Account appears only when your server is one of them.

- Signed out, you can "Sign in" with your e-mail address and passphrase, "Sign in with a passkey" where the server
  offers passkeys, "Create account" (a link by e-mail confirms the address; it works for 24 hours) or use "Forgot
  passphrase" to get a reset link.
- Signed in, "Sync this device with my account" adds this device and turns sync on. The section lists your devices
  and passkeys ("Add a passkey"), and has "Change passphrase", your organisations, "Download my data" and "Delete my
  account".
- "Sign out" ends the session in this browser. The device keeps syncing until you remove it.
- Changing or resetting the account passphrase signs out every other browser.
- Devices and passkeys keep working after a reset. If someone else may have used your account, tick "Also remove
  passkeys and sign out every device" on the reset form: every passkey is removed and every device is signed out
  (devices keep their data and must be added again). Without the tick, the confirmation e-mail says how many passkeys
  and devices still have access.

The account passphrase signs you in to the server. It is not the sync passphrase: the sync passphrase encrypts your
data and the server never has it. Deleting an account is described in
[privacy-and-security.md](privacy-and-security.md).

## Direct sync between devices (Labs)

Settings → Sync → "Sync directly between devices (Labs)" syncs a library straight between your own devices. It is
experimental and off until you turn on "Turn on direct sync between devices (experimental)". "Devices and pairing"
opens its screen.

- "Create a group" on the first device shows a recovery code once. Write it down: pairing or removing devices needs
  it unless you turn on "Remember the admin key on this device".
- "Pair a new device" shows a code as text and as a QR code. On the other device, "Join a group" takes the code
  pasted, or scanned with "Scan a QR code" where the browser can scan. Both devices then show two fingerprints; check
  that they match before you select "Confirm".
- After pairing, each sync needs a fresh code pair unless you turn on "Connect automatically", which lets paired
  devices find each other through your sync server or through a device both are connected to.
- In the desktop app, "On this network" finds your paired devices on the local network and syncs with no server.
- "Remove" takes a device out of the group, which then gets a new key. "Leave the group on this device" stops direct
  sync here; the data stays.
- Devices connect only on the same network unless you enter a "STUN server (optional)"; that server sees your
  devices' IP addresses.

## After a problem

| What happened | What to do |
|---|---|
| The sync server was restored from a backup | Sync stops with "the server's copy is older than one this device has seen". Select "Review…" or, in Settings → Sync, "The server was restored: use its copy…", then "Use it and sync". This device merges the older copy with its own data and uploads the result. Do this only if you know the server was restored. |
| A device was lost | Remove it in Settings → Sync → Devices from another device. If it remembered the sync key, also change the sync passphrase. |
| You forgot the sync passphrase | On a device where sync is still unlocked, use "Change sync passphrase" to set a new one. Otherwise the synced copy cannot be opened; each device keeps its own data. |
| You forgot the app lock PIN | See [privacy-and-security.md](privacy-and-security.md). |
| A device shows old data | Open Trellis there and select "Sync now". Check "Last confirmed writes" on another device. |
| You joined shared spaces on a device you no longer have | After restoring with your recovery phrase, the shared spaces screen offers "Re-join shared spaces from your other devices". |
| An import or a bulk change went wrong | Restore a recovery snapshot or a backup; see below. |

## Backups

Sync is not a backup: a deletion syncs too. Trellis has three kinds of copies, all in Settings → Data.

### Manual backup files

- "Export backup (JSON)" saves a file with your data.
- "Restore from backup" reads such a file. It checks the file first, then lets you replace your data or merge it in.
  You can undo right after.
- "Export everything (ZIP)" → "Export ZIP" saves one ZIP with the full backup of every workspace and every attached
  file, including large files kept on this device. "Restore from ZIP" puts the files back and then offers the same
  replace or merge choice.

### Automatic backups

"Automatic backups" saves a full copy on this device on a schedule. It is on by default, daily, keeping 7.

| Setting | Choices |
|---|---|
| "Back up automatically" | On or off |
| "How often" | "Every hour", "Every 6 hours", "Daily", "Weekly" |
| "Keep" | 3, 5, 7, 14 or 30 backups |

"Back up now" makes one at once. Each backup in the list has "Restore" (confirm with "Confirm: replace current
data"), "Download" and "Delete backup". Where the browser supports it, "Also save copies to a folder…" writes each
backup to a folder you pick as well.

### Recovery snapshots

"Recovery snapshots" keeps the last 5 snapshots of your lists on this device. Trellis takes one before every import,
restore, bulk delete and archive clean-up. "Take a snapshot now" adds one; "Restore" brings one back and first saves
the current state, so you can go back again.

Good to know:

- Automatic backups and snapshots live on the same device as your data. Download a backup, or use the folder option,
  to have a copy elsewhere.
- Backups, snapshots and exports include every workspace. Shared spaces are included only when "Include shared spaces
  in exports and backups" is on (in the shared spaces screen).
- Backup files you download or save to a folder are not encrypted. Passwords, tokens and keys are never part of a
  backup.
- If the browser blocks local databases, automatic backups last only until the page is closed.

Other export formats are in [import-export.md](import-export.md).
