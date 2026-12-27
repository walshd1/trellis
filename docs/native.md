# Trellis apps: desktop, mobile and installable web

The same web app in `app/` runs in four places. The claude.ai artifact loads `app/index.html` as is.
The other three are built by `scripts/build-web.js`, which adds offline copies of the libraries,
`js/platform/platform.js` (notifications, sync, capture) with its parts `platform-pure.js`, `platform-ics.js` (calendar
feeds) and `platform-ai.js` (AI keys), and a platform flag.

| Build | Command | Output | Shell |
|---|---|---|---|
| Installable web app (PWA) | `node scripts/build-web.js pwa` | `dist/web-pwa` | Browser + service worker |
| Desktop | `node scripts/build-web.js desktop` | `dist/web-desktop` | Tauri v2 (`desktop/`) |
| Android, iOS, iPadOS | `node scripts/build-web.js mobile` | `dist/web-mobile` | Capacitor 9 (`mobile/`, Node 24+) |
| Plain web copy | `node scripts/build-web.js web` | `dist/web` | Any static host |

Data stays on your device unless you turn on a sync option. Nothing is sent anywhere by default.

---

## Install

### Installable web app (PWA)

Open the GitHub Pages site for this repository (deployed by `.github/workflows/pages.yml`) in Chrome, Edge,
Safari or Firefox:

- **Chrome / Edge (Windows, macOS, Linux, ChromeOS, Android):** click the install icon in the address bar, or
  menu → *Install Trellis*.
- **Safari on iPhone / iPad:** Share → *Add to Home Screen*.
- **Safari on macOS (Sonoma or later):** File → *Add to Dock*.

After the first visit the app opens without a connection. On Android, installing the PWA also adds
Trellis to the share sheet. The PWA can't schedule notifications while it's closed (browsers don't allow
it): use Web Push with your own Trellis Sync server (Settings → Reminders), or install the desktop or mobile
app.

#### What the installed web app can do

Settings → About → *Installed app* lists each of these and whether your browser has it. Everything is
switched on by itself where the browser supports it; nothing changes in a browser that doesn't.

| Feature | Where it works |
|---|---|
| Share text, links, images, PDFs and text files to Trellis: one Inbox task, the files attached | Chrome and Edge on Android, ChromeOS and Windows; Samsung Internet |
| Open `.md`, `.txt`, `.taskpaper`, `.ics`, `.csv` and `.json` files with Trellis (*Open with*): the matching importer's preview opens, nothing is imported until you confirm | Chrome and Edge on desktop |
| Links, shortcuts and opened files go to the window that's already open | Chrome and Edge on desktop |
| App icon shortcuts: Quick add, Mind sweep, Weekly review, Calendar, Search, Inbox, Today's Focus; a new page from the system's note-taking entry | Chrome and Edge (right-click the icon), Android (touch and hold it) |
| **Done** and **Snooze 10 min** on reminder notifications (shown while Trellis is open or in the background; an action taken after Trellis closed is applied when it opens next) | Chrome and Edge |
| Calendar subscriptions and a sync round refreshed in the background (Periodic Background Sync, when the browser grants it) | Chrome and Edge, installed and used often |
| Changes made offline are sent when the connection is back (Background Sync) | Chrome and Edge |
| Data kept when the device runs low on space (asked once, after your first task; status in Settings → Data) | All current browsers |
| Title bar with the app's name and a search box (window controls overlay: the title-bar button in the window's top bar) | Chrome and Edge on desktop |
| Count on the app icon (Settings → App icon badge), also set after a background refresh | Chrome and Edge on Windows and macOS; Safari on macOS and iOS 16.4+ |
| Backups and an Obsidian vault in a folder you choose | Chrome and Edge on desktop |
| Pick *Waiting on* / *Assigned to* people from your contacts | Chrome on Android |
| Float the focus timer or a task's notes in a small always-on-top window | Chrome and Edge on desktop |
| Widgets: *Today* (what's due) and *Quick add* (type a task into the Inbox); empty while App Lock is on | Edge on Windows 11 (Widgets board, experimental) |
| Reminders with Trellis closed (Web Push through your Trellis Sync server) | Chrome, Edge, Firefox; Safari 16.4+ (installed on iOS) |

What still needs the desktop or mobile app: reminders scheduled with the system while Trellis is closed
and no sync server is set up, a global quick-capture shortcut, the tray, launch at login, the local capture
endpoint and API, direct sync on the local network, the device calendar, Apple Shortcuts and the iOS share
extension, calendar feeds that block browser requests without a sync server, and LibreOffice exports.

### Windows

Download `Trellis_<version>_x64-setup.exe` (or the `.msi`) from the latest release. Unsigned builds show
*Windows protected your PC*: click **More info → Run anyway**.

### macOS

Download `Trellis_<version>_universal.dmg`, open it and drag Trellis to Applications.

Unless the release was signed and notarized (see *Signing* below), macOS blocks the first launch:

1. Open Trellis once; macOS says it can't be opened.
2. Open **System Settings → Privacy & Security**, scroll to *Trellis was blocked*, click **Open Anyway**,
   then confirm.

Or in Terminal: `xattr -dr com.apple.quarantine /Applications/Trellis.app`.

### Linux

Use the `.AppImage` (make it executable, then run it), the `.deb` (`sudo apt install ./Trellis_*.deb`) or
the `.rpm` (from version 2.0.0 on: pre-release versions such as 2.0.0-beta.1 can't be packaged as RPM). The tray icon needs an AppIndicator-capable desktop (GNOME needs the *AppIndicator* extension).

### Android (sideloading)

1. On your phone, download `Trellis-<version>-android.apk` (or `-android-debug.apk`) from the release.
2. Open it. Android asks to allow installs from your browser or file manager: **Settings → Allow from this
   source**, then go back and tap **Install**.
3. Open Trellis and allow notifications when asked. On Android 12+ also allow **Alarms & reminders**
   (Settings → Apps → Trellis) so reminders fire at the exact minute.

The debug APK is signed with a throwaway debug key, so a later release-signed APK can't update it: uninstall
first (export a backup from Settings → Data before you do).

### iPhone and iPad

Apple only runs apps signed for your device. Options:

- **TestFlight / App Store:** if the maintainer publishes it there.
- **Ad-hoc IPA:** when the release has `Trellis-<version>-ios.ipa`, install it with Apple Configurator,
  Xcode (*Devices and Simulators* → drag the IPA) or a tool such as AltStore. Your device must be in the
  provisioning profile.
- **Build it yourself (free Apple ID works, apps expire after 7 days):**
  ```bash
  npm ci && cd mobile && npm ci
  node scripts/setup-native.js ios     # generates ios/, patches it, runs cap sync (pod install)
  npx cap open ios                     # opens Xcode
  ```
  In Xcode select the *App* target → *Signing & Capabilities* → choose your team, then Run on your device.

---

## Using the apps

### Reminders and notifications

Every time you save a task (and when the app starts) Trellis hands the next 14 days of reminders — up to
60 — to the operating system and cancels ones that no longer apply.

- **Desktop:** closing the window keeps Trellis in the tray, and a small scheduler in the app fires the
  notifications on time. Use **Quit** in the tray menu to exit. Turn on **Launch at login** in
  Settings → *App: notifications, capture and more* so reminders survive a restart. Desktop
  notifications don't have buttons; open Trellis from the tray to use the reminder card's Done / Snooze /
  Open.
- **Android / iOS:** notifications are scheduled with the system, so they fire even when Trellis is closed.
  Long-press (or expand) a notification for **Done**, **Snooze 10 min** and **Open**.

### Quick capture

| Where | How |
|---|---|
| Anywhere (all apps) | Open a link like `trellis://add?text=Call%20Ana%20fri%203pm%20@phone&token=<token>` from an app you paired (see *Adding tasks from links* below) |
| Desktop | **Ctrl+Shift+Space** (Windows/Linux) or **Cmd+Shift+Space** (macOS) opens a small always-on-top capture box; also in the tray menu → *Quick capture*. Change the shortcut in Settings. |
| Android | Share text or a link from any app → **Trellis** (becomes a `trellis://add` link, so it is refused until that path is paired; see the table under *Native capture intents*); the **Add to Trellis** Quick Settings tile (edit the quick settings panel to add it); touch and hold the app icon → **New task**, **Voice capture** or **Inbox** |
| iPhone / iPad | Apple Shortcuts (below) |
| PWA on Android, ChromeOS, Windows | Share → **Trellis** (after installing the PWA); text, links and files |
| PWA icon | Quick add / Mind sweep shortcuts on the app icon |
| Scripts on desktop | Optional local endpoint (below) |

Captured text goes to the Inbox and uses quick-add syntax, so dates, `@contexts`, `#tags` and priorities
are recognised. Supported link parameters: `text`, `title`, `url` (appended to the text) and `notes`, plus the Things
parameters (`when`, `deadline`, `tags`, `list`, `heading`, `checklist-items`, `titles` …).
`trellis://open?id=<task id>` opens a task. `trellis://capture?sheet=1` opens the capture sheet and `trellis://capture?voice=1`
starts voice capture (Ramble), which is what the Android tile and launcher shortcuts use; neither needs a token, because
nothing is added until you type and confirm.

#### Adding tasks from links: pairing an app (link providers)

Any app or web page can open a `trellis://` link, so **no link adds anything until you allow the app that sends it**.
An add, add-project, json or paste link without a valid token is refused with a notice pointing to Settings.

1. **Pair.** From the app, open
   `trellis://pair?client=<name>[&x-success=<app callback>][&x-error=<app callback>]`, for example
   `trellis://pair?client=Shortcuts&x-success=shortcuts%3A%2F%2Fx-callback-url%2F`. Trellis asks *Allow “Shortcuts” to
   add tasks?*, for **7, 30, 90 (default) or 365 days**, and how: **Ask each time** (the default: each link shows its
   tasks and you press *Add*) or **Add silently**. One pairing dialog is shown at a time; repeats are ignored meanwhile.
2. **The token.** On *Allow*, Trellis makes a random token (`tlp_` + 64 hex digits). If `x-success` is an app's own
   callback address (`shortcuts://`, `raycast://`, `alfred://` …, never `http(s)`, `javascript`, `data`, `file`,
   `blob` or `vbscript`), Trellis opens it with `token=<token>&client=<name>` appended. Otherwise the token is shown
   **once** to copy. *Deny* opens `x-error` (with `error=denied`) when it is such an address. You can also pair by hand:
   Settings → Integrations → URL scheme → *Link providers* → type the app's name → **Pair an app**.
3. **Use.** Add `&token=<token>` to every `trellis://add`, `add-project`, `json` or `paste` link from that app.

What a provider token can do: **only add**. It cannot read, update, complete or delete anything (`update` and
`json` items with `"operation":"update"` still need your URL token, `auth-token=`, exactly as before). At most 30 links
per minute per app and 50 items per link. The token is kept on this device only, as a SHA-256 hash (never synced,
exported or backed up), so pair each device separately. Settings → Integrations → URL scheme → *Link providers* lists
each app with its mode (changeable), when it was paired, when it expires, when it was last used and how many tasks it
added, with **Revoke** and **Revoke all**. Tasks added by a link show *by link* in their activity, and remote images in
them wait for a click, as for other outside content.

Your **URL token** (the one that allows updates) is also accepted for adding (`auth-token=<URL token>`): it already
allows changing items, so it adds silently. Keep it for your own scripts; give other apps a provider token.

Every link is checked before anything runs: only known actions and parameter names, each value with a length cap and
type (dates as `YYYY-MM-DD`, tokens in their exact format), no control characters (tabs and line breaks only in notes and
multi-line lists), text normalised to Unicode NFC. Anything unexpected refuses the whole link.

#### Apple Shortcuts: "Add to Trellis"

1. Open **Shortcuts** → **+** → name it *Pair Trellis*, add **URL** `trellis://pair?client=Shortcuts&x-success=shortcuts%3A%2F%2F`
   and **Open URLs**, run it once and choose *Allow*. (Or pair by hand in Settings and copy the token.) Copy the
   token Trellis shows or sends back into a **Text** action named *Trellis token* in the next shortcut.
2. New shortcut *Add to Trellis*: **Ask for Input** (Input Type: Text, Prompt: *What do you need to do?*).
   To use it from the share sheet instead, tap the info button → turn on **Show in Share Sheet** and accept
   *Text* and *URLs*; then use **Shortcut Input** instead of *Ask for Input*.
3. Add **URL Encode** with the provided input.
4. Add **Text**: `trellis://add?text=` followed by the *URL Encoded Text* variable, then `&token=` and the
   *Trellis token* text.
5. Add **Open URLs** with that text.
6. Optional: add it to the Home Screen, or say "Hey Siri, Add to Trellis".

#### Raycast, Alfred, Tasker

Pair once with `trellis://pair?client=Raycast&x-success=raycast%3A%2F%2F` (or pair by hand and paste the token), then use
a quicklink such as `trellis://add?text={Query}&token=<token>`. Alfred and Tasker work the same way (`client=Alfred`,
`client=Tasker`).

#### Browser bookmarklet

A web page can't receive the token (`x-success` must be an app's callback, never `http(s)` or `javascript:`), so pair
by hand: Settings → Integrations → URL scheme → *Link providers* → *Bookmarklet* → **Pair an app**, choose **Ask each
time**, and copy the token into the bookmarklet:

`javascript:location.href='trellis://add?text='+encodeURIComponent(document.title+' '+location.href)+'&token=<token>'`

Because the token sits in the bookmark, keep *Ask each time*: then a page that learns it can at most propose a task.

#### Local capture endpoint (desktop, off by default)

Settings → *Quick capture* → **Local capture endpoint for scripts**. Trellis then listens on
`127.0.0.1` only (never on the network) and requires a random token, shown in Settings with a ready-made
command:

```bash
curl -X POST http://127.0.0.1:<port>/capture \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"text":"Renew passport next month #admin"}'
```

`GET /health` checks it's running. Requests from web pages are refused.

### Sync

Pick one option in Settings → **Sync** → *Sync with*. In the apps Trellis syncs when it
opens, when you return to it, every 5 minutes while open and 30 seconds after you make changes. Each device
writes its own file, `Trellis Sync/trellis-sync-<device id>.json`; a sync reads every device's file,
merges, and writes its own. The same layout is used by every option, including the claude.ai Drive
connector, so you can move between them.

| Option | Apps | Set up |
|---|---|---|
| **Folder** | Desktop | Choose a folder inside Dropbox, iCloud Drive, OneDrive or Google Drive for desktop. Trellis creates `Trellis Sync` inside it and can only read and write `trellis-sync-*.json` files there. |
| **WebDAV / Nextcloud** | All (PWA needs CORS on the server) | Folder address, username and an **app password**. Nextcloud: *Settings → Security → Devices & sessions → Create new app password*; the address is shown under *Files → Settings → WebDAV* (for example `https://cloud.example.com/remote.php/dav/files/ana/`). |
| **Google Drive** | Desktop, Android, iOS | Needs your own OAuth client ID: follow [google-oauth.md](google-oauth.md), paste the client ID (and on desktop the client secret), then **Sign in with Google**. |
| **Trellis Sync Server** | All | Run `server/` (see `server/README.md`), then enter its address and access token. Use `https://`; plain `http://` is accepted only for local-network addresses (localhost, 10.x, 172.16–31.x, 192.168.x, 100.64/10, `*.local`). |

Passwords, tokens and refresh tokens are stored in the system keychain on desktop (Keychain, Credential
Manager, Secret Service) and in the Keychain / Android Keystore on mobile — never in the synced data.

### Direct sync on the local network (desktop, off by default)

Settings → Sync → *Sync directly between devices (Labs)* → *On this network*: devices of your direct-sync group on the same
network find each other and sync with no server and no code to copy (both need the switch on and the app open). *Pair a new
device on this network* shows a short code; paste or scan it on the new device and it finds this one by itself. Other
devices on the network see only that a Trellis app is listening, under a random name that changes every time; they cannot
connect without being paired. The first time, macOS or Windows may ask whether Trellis may accept incoming connections.
Addresses: private (192.168.x.x, 10.x.x.x, 172.16–31.x.x) and link-local addresses work, and so does a public IPv4 address
on the same network segment as this computer (the subnet of one of its network interfaces, for offices that give machines
public addresses); anything outside that segment is refused, VPN and virtual adapters (Tailscale, WireGuard, OpenVPN,
ZeroTier, Hyper-V and the like) never count as your segment, and IPv6-only networks are not supported.
The phone apps do not have it yet (step P7b needs a native plugin).

Manual check (two desktops on one Wi-Fi or wired network, both built from this tree):
1. On A: create a group, turn on *On this network*, press *Pair a new device on this network*; on B: paste the code under
   *Join a group*. Both screens show both fingerprints; confirm on both. B appears under *Devices* on A and *connected*.
2. Edit a task on A; it appears on B within a few seconds, and back. Quit B and start it again: it reconnects by itself.
3. Turn the switch off on A: B shows A as gone, and `ss -ltn` (Linux) / `lsof -iTCP -sTCP:LISTEN` (macOS) no longer lists
   A's port. Turn it on again: a new port. Turning off *Sync directly between devices (Labs)*, or reloading the window
   (View → Reload, a workspace switch), closes the port as well.
4. Remove B on A (*Remove*, needs the admin key): B's session closes and it cannot reconnect over the network.
5. From a third machine that is not paired, `avahi-browse -r _trellis-p2p._tcp` (or `dns-sd -B _trellis-p2p._tcp`) shows
   only `trellis-<random>` names and an opaque `t=`; `nc <address> <port>` and typing text gets the connection closed.
6. On a network with public addresses (or by giving both machines public test addresses on one subnet, e.g.
   `ip addr add 198.51.100.10/24 dev <if>`): A and B on the same subnet find and sync with each other; a machine with an
   address outside that subnet (another /24) that connects to A's port is closed at once.

### Calendar feeds (ICS overlay)

Desktop and mobile apps can show events from other calendars beside your tasks: Settings → *Calendar
feeds* → paste a secret iCal address (`https://…` or `webcal://…`). Where to find it:

- **Google Calendar:** Settings → *your calendar* → *Integrate calendar* → **Secret address in iCal format**.
- **Outlook.com / Microsoft 365:** Settings → Calendar → *Shared calendars* → **Publish a calendar** → ICS link.
- **iCloud:** Calendar app → share calendar → **Public Calendar** → copy link.

Feeds are read-only and refresh every 30 minutes. Daily, weekly (with weekdays), monthly and yearly repeats,
all-day events, exceptions and moved occurrences are supported. The calendar view reads them through the
global `externalCalendarEvents(rangeStart, rangeEnd)`.

### AI with your own key

Off by default. In the apps, Settings → *AI with your own key* lets you use **Anthropic**, any
**OpenAI-compatible** endpoint (OpenAI, OpenRouter, Ollama, LM Studio…) or **Google Gemini** for Suggest
steps, Paste list (brain dump), Clarify and the review suggestions. Enter a base URL (optional), model and
key; the key stays on the device. Trellis sends the text of the task or list you're working on, and only
when you click an AI button.

### Office files via LibreOffice (desktop)

Every app exports pages, notes, tasks, database views and projects as OpenDocument (.odt, .ods, .odp), Word and Excel
on its own. When **LibreOffice** is installed on the computer, the desktop app's export dialog also offers **PDF via
LibreOffice**, **Word via LibreOffice** and **PowerPoint via LibreOffice**: Trellis writes the OpenDocument file and
the local `soffice` converts it (`desktop/src-tauri/src/office.rs`). It is found at `TRELLIS_LIBREOFFICE` (an absolute
path), on `PATH`, or in the usual install folder. Each conversion runs headless in a fresh temporary profile with macros,
active content and link updates turned off, with no inherited environment, a 90-second limit that ends the whole process
group, and its temporary folder removed afterwards. Only files shaped like Trellis's own exports are accepted (stored
parts, a fixed set of part names, no scripts, objects, forms or external references), so a script in the window can't
hand LibreOffice an arbitrary document. Without the desktop app, a Trellis Sync server can do the same conversion
(server/README.md "Document conversion").

### Native capture intents and offline transcription: what exists

| Entry point | Status |
|---|---|
| Android: share text to Trellis (ACTION_SEND) | Built: becomes `trellis://share?text=…`, which opens the capture sheet with the shared text; nothing is added until you press Add. The PWA share target and any `trellis://share` link from another app work the same way, so they need no provider token |
| Android: Quick Settings tile *Add to Trellis*, launcher shortcuts *New task* / *Voice capture* / *Inbox* | Declared by `mobile/scripts/setup-native.js` (`TrellisCaptureTile.java`, `res/xml/trellis_shortcuts.xml`); the page side (`trellis://capture?sheet=1` / `?voice=1`) is unit-tested. Not yet run on a device. |
| iOS: Share Extension, App Intents (*Capture in Trellis*, *Add to Trellis Inbox*, *Open list*, *Get tasks*) | Sources in `mobile/native/ios`. `setup-native.js` puts the App Intents (and the app's plug-ins) in the App target and adds the Share Extension as a target of its own (bundle id `app.trellis.tasks.share`, embedded in the app; both carry the App Group `group.app.trellis.tasks`). A signed build needs a provisioning profile for each bundle id, with the App Groups capability; `TRELLIS_IOS_SHARE_EXTENSION=0` leaves the extension and the entitlement out. CI compiles both unsigned. Not yet run on a device. |
| Offline transcription (web, desktop) | Built in: whisper.cpp compiled to WebAssembly (`vendor/whisper-node.*`, single thread) runs in a module worker (`js/ai/stt-whisper-worker.js`). `js/ai/stt-local.js` downloads a model you host (checksum verified, kept in Cache Storage); no model is shipped or downloaded by default. Needs the app opened from a web address (the hosted web app, the sync server, the desktop and phone apps), not a file on disk. Tested end to end in Chromium with a small test model. |
| Offline transcription (phone) | The phone's own recogniser through the `TrellisSpeech` plugin (`mobile/native/android/TrellisSpeechPlugin.java`, `mobile/native/ios/App/TrellisSpeechPlugin.swift`, bridge `js/ai/stt-native.js`), offered only when it can run on the device. The JS bridge is unit-tested with a stub; the plugins have not yet run on a device (see the checklist below). |

Any other on-device engine can plug in through `window.TrellisSttEngines` (`{id, label, available(), transcribe(blob,
{lang, signal, onProgress})}`), and Settings → AI → Voice capture then offers it.

### Offline speech: hosting a model

Trellis ships the speech engine but no model. To use "On this device (offline)" for Ramble:

1. Download a whisper.cpp model in ggml format, for example `ggml-tiny.en.bin` (about 75 MB, English only) or
   `ggml-base.bin` (about 145 MB, many languages), from the whisper.cpp project's model page.
2. Either put it in your Trellis Sync server's models folder (`<data folder>/models`, or `TRELLIS_SYNC_MODELS_DIR`): the
   server lists `ggml-tiny*.bin` and `ggml-base*.bin` files by itself and serves them at `/v1/models` to its own users only.
   Leave Settings → AI → Voice capture → "Model address" empty and the app uses it, sending your sync token to that server
   only.
3. Or host a folder on any web server that allows the app's address (CORS) and put a `manifest.json` next to the model:

```json
{
  "models": {
    "tiny": { "url": "ggml-tiny.en.bin", "sha256": "<sha256sum of the file>", "language": "en" },
    "base": { "url": "ggml-base.bin", "sha256": "<sha256sum of the file>", "language": "multi" }
  }
}
```

   URLs are relative to the manifest. `sha256` is the output of `sha256sum ggml-tiny.en.bin`; a file that doesn't match is
   refused and nothing is kept. `language` is `en` (the app then always asks for English) or `multi`. Enter the folder's
   address (or the manifest's own address) under "Model address" and press Download.

Downloading also checks the built-in engine's two files against the SHA-384 pins in the app and keeps them with the model,
so transcribing makes no network request at all. Ramble shows the progress and a Cancel button. The desktop app's content
policy only lets it fetch from the addresses it already allows, so host the model on your sync server there.

### Per-device sync credentials in the apps (deferred; package j-devices)

The web page (provider "Trellis Sync Server (direct)") signs in with a credential of its own per device, can be removed
remotely and erases itself when removed (docs/SECURITY-MODEL.md "5d. Devices"). The apps' own provider `selfhosted` still
keeps the library token in the keychain (secret `selfhosted-token`, `TrellisVault`); a native device that uses the web
provider gets everything, and the erase already covers the keychain (`TrellisVault.wipeNative`). What is left for the apps,
to do on real devices:

- [ ] Migrate provider `selfhosted`: at its next sync, register with `POST /v1/devices` (as `app/js/sync/devices-ui.js`
      `migrate` does), then replace `selfhosted-token` in the keychain with the device credential and keep the secret device
      id (`devGuid`) in the keychain too (the platform `secrets.set`, as for `selfhosted-token`), never in plain storage.
- [ ] Removal: the provider's 401 with `code: "device_removed"` naming this device's id (and only that) runs
      `AppLock.wipe` (which calls `TrellisVault.wipeNative`) when `wipe` is true; check on Android, iOS, Windows, macOS and
      Linux that the keychain entries are gone afterwards and that the app restarts to the notice.
- [ ] Re-registration after a key rotation (`PUT /v1/devices/:id/credential`), with the new credential written to the
      keychain before the old one is dropped.
- [ ] Pairing from the apps: the same dialog; check that the code and the comparison code are readable on a phone and
      that the approval's PIN / passkey prompt works in the WebView (passkeys: Android and iOS WebViews may not offer
      WebAuthn; the PIN and the recovery words remain).
- [ ] Biometric approval (Capacitor NativeBiometric or Tauri) once a plugin is installed: none is today, so the apps use
      the app lock's PIN or the words.

### Manual device checklist: on-device speech (TrellisSpeech)

Run `node mobile/scripts/setup-native.js` after `npx cap add android` / `ios`, build, and check on a real device:

- Android 13 or later: Settings → AI → Voice capture shows "Speech engine" with "This phone's own recogniser (on-device)".
  On Android 12 or a phone without an on-device recognition pack it is not offered.
- Android: record a Ramble in airplane mode; the text arrives, the microphone permission is asked once, and nothing appears
  in the network log. Cancel while it transcribes stops it without an error toast.
- iOS 13 or later: the speech-recognition and microphone permission texts appear once; with Siri's on-device dictation
  language installed the engine is offered, and transcription works in airplane mode.
- iOS: deny speech recognition in Settings → Privacy; the engine is no longer offered and Ramble falls back to the other
  choices.
- Both: Features → AI off; reopen the app; no speech file is loaded (`TrellisSttNative` is undefined in the web inspector).

---

## Privacy

- No analytics, tracking or crash reporting.
- Without sync, all data stays on the device (IndexedDB in the apps).
- With sync, data goes only to the place you chose; the self-hosted server and WebDAV options keep it on
  infrastructure you control. Google Drive uses the `drive.file` scope, so Trellis can only see files it
  created (unless you allow full Drive access to read files written by the claude.ai connector).
- Calendar feeds are fetched directly from the address you entered.
- Page titles and link previews: the apps check where a web address points before fetching it and refuse addresses on your
  local network (the phone apps through their `TrellisNet` plugin; an older phone app without it asks once per site).
- AI requests go directly from your device to the provider you chose, only when you click.
- Offline transcription keeps the audio on the device: the built-in engine and the phone's on-device recogniser make no
  network request while transcribing. Only the model download goes out, to the address you entered or your sync server.
- The desktop capture endpoint is off by default and bound to 127.0.0.1 with a token.
- `trellis://` links add nothing until you pair the app that sends them (Settings → Integrations → URL scheme → Link
  providers); a paired app can only add, its token expires, can be revoked and is kept on this device only, as a hash.
- Office conversion via LibreOffice runs on this computer (desktop) or on your own Trellis Sync server; nothing goes to a
  third party.

---

## Building from source

```bash
npm ci                                  # root: vendored libraries + Playwright for tests
node scripts/build-web.js icons         # regenerate icons (already committed)

# Desktop (needs Rust; on Linux: libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev)
cd desktop && npm ci && npx tauri dev   # or: npx tauri build

# Android (needs JDK 21 + Android SDK) / iOS (needs macOS + Xcode + CocoaPods)
cd mobile && npm ci
node scripts/setup-native.js android && npx cap open android
node scripts/setup-native.js ios && npx cap open ios
```

`mobile/android` and `mobile/ios` are generated (`npx cap add`) and patched by
`mobile/scripts/setup-native.js`: deep links, the OAuth redirect scheme, the Android share target,
notification permissions, icons and optional release signing, and the app's own plugins from `mobile/native/` (calendar,
App Group files, `TrellisNet` name lookup for link previews). They aren't committed; CI regenerates them. The `TrellisNet`
sources have not yet been compiled or run on a device: check on Android and iOS that a page title still appears for a
public site and that a name pointing into the LAN (e.g. a test DNS record for 192.168.1.1) gets none.

Tests: `npm test` (includes `app/test/platform.smoke.js`, which builds and serves the PWA) and
`npm run test:build`. Desktop: `cd desktop/src-tauri && cargo test --lib`.

## Release builds and signing

Push a tag `v*` (or run *Release* manually) to build everything into a draft GitHub Release. Signing is
optional; each step runs only if its secrets exist. The full release process (version bump, checksums, SBOM,
attestations) is in [RELEASING.md](RELEASING.md).

| Secret / variable | Used for |
|---|---|
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Signed release APK (otherwise a debug APK) |
| `APPLE_CERT_P12_BASE64`, `APPLE_CERT_PASSWORD`, `APPLE_PROVISIONING_PROFILE_BASE64`, `APPLE_TEAM_ID` | Signed iOS IPA (an unsigned `.xcarchive` is always built) |
| `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` | macOS code signing (Developer ID Application certificate, base64 .p12) |
| `APPLE_ID`, `APPLE_PASSWORD` (app-specific password), `APPLE_TEAM_ID` | macOS notarization |
| `WINDOWS_CERTIFICATE` (base64 .pfx), `WINDOWS_CERTIFICATE_PASSWORD`; variable `WINDOWS_TIMESTAMP_URL` (optional) | Windows code signing of the .exe, NSIS setup and MSI |
| Variable `TRELLIS_GOOGLE_CLIENT_ID` | Default Google OAuth client ID baked into builds |
| Variable `TRELLIS_GOOGLE_IOS_SCHEME` | iOS reversed client ID URL scheme for Google sign-in |

Create the Android keystore once:
`keytool -genkeypair -v -keystore trellis.keystore -alias trellis -keyalg RSA -keysize 4096 -validity 10000`,
then `base64 -w0 trellis.keystore` → `ANDROID_KEYSTORE_BASE64`.

iOS signing steps: in the Apple Developer portal create an App ID `app.trellis.tasks`, an *Apple
Distribution* certificate (export it from Keychain Access as .p12 → base64 → `APPLE_CERT_P12_BASE64`) and an
Ad Hoc or App Store provisioning profile for that App ID (base64 → `APPLE_PROVISIONING_PROFILE_BASE64`).
The export method (ad-hoc / app-store / enterprise) is read from the profile.
