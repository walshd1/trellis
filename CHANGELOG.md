# Changelog

All notable changes to Trellis are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). One version covers every deliverable (web app,
PWA, desktop, mobile, sync server and `trellis` CLI); `node scripts/version.js --check` keeps them in step.

## [Unreleased]

### Added
- **Settings → Accessibility:** turn off single-key shortcuts, show words beside a task's icons, large controls (44 px), text up
  to 200 % on top of the browser's own text size, Atkinson Hyperlegible or OpenDyslexic, wider text spacing, high contrast (on
  by itself when the system asks for it), notices that stay until closed, no movement, and a simple layout.
- **Task lists are one Tab stop.** Arrow keys move between tasks and their buttons, "Skip to tasks" goes straight to the first
  one, and every button is named with its task for voice control and screen readers.
- **Fonts come with the app.** Nothing is asked from Google any more, and they work offline.
- **Your data on this device is encrypted by default.** The first start asks for a passphrase, locks Trellis with it and encrypts
  tasks, notes, files, page versions, automatic backups, AI chats, the notifications inbox and calendar feeds kept for offline
  use. You can add a passkey so that a fingerprint or face opens it. Going without is possible after a confirmation, and Settings
  then shows "Not encrypted". There is no recovery: a forgotten passphrase loses this device's copy unless it is synced or
  backed up elsewhere.
- **You are told who reads your library.** When a token, MCP secret or secret address is made, is used from a new network, copies
  the whole library or reads far more than usual, your devices show it, with a button to pause it. Settings → Sync → Devices
  lists them all with what each one read. One that reads too much in an hour is paused until you say it was you.
- **Cut everything off:** one button revokes every token and address, signs out your other devices if you want, and stops what
  the server sends out.
- **Tokens do less by default:** a new token can't copy the whole library unless you tick "Whole library", and new tokens and
  MCP secrets made without an end date last 90 days. A token used by the `trellis` command with an encrypted library needs
  "Whole library".
- **Desktop app: pictures from other sites** load only from sites you allowed, so a picture's address can't be used to send your
  data out.
- **Only contact the places I use** (Settings → General, off by default): Trellis then sends nothing to, and loads no picture
  from, any host that is not set up in your settings or on your own list.
- **Decoys:** make a token that opens nothing and leave it where only a thief would look (Settings → Sync → Devices). If anyone
  tries it you are told at once and that address can use no token for a day. The server keeps one of its own in its data
  directory and backups.
- **Server operators** can list the only hosts the server may contact (`TRELLIS_SYNC_OUTGOING_HOSTS`) and turn on an egress
  policy in the Helm chart (`networkPolicy.egress`).
- **Turning on sync encryption now covers what was there before:** large files, page versions and voice notes that the server
  held readable are sealed and the old copies deleted three days later; webhook events still waiting are dropped; and answers
  to your public forms wait on the server sealed.
- **Desktop app: your WebDAV password and AI key are out of the page's reach.** The app sends them itself, only to the address you
  saved them for, and asks you in a system dialog before it uses another one. Enter both once more after this update.
- **Server operators: a stolen disk or backup opens less.** Backups can be sealed to a key the server does not have (`backup
  --seal`), the key of stored integration passwords can live outside the data directory (`TRELLIS_SYNC_SEAL_KEY_FILE`), and
  the audit log's newest hash can be sent elsewhere, so that a rewritten log shows (`TRELLIS_SYNC_AUDIT_HEAD_URL`).

### Fixed
- **Two-way syncs no longer delete what you did not delete.** Every sync that writes to another service was checked:
  - CalDAV and Nextcloud lists: archiving or deleting the project of a list, or choosing another one, deleted every item of the
    list on the server. The list now waits for another project, and its tasks go along to it. A listing that the server cuts
    short is read to its end, and many items missing at once are kept until the next sync finds the same.
  - Calendars (Google, Outlook, CalDAV): choosing another calendar, or a calendar that could not be read, removed the dates of
    your tasks; a second library on the same calendar deleted the first one's events; completing a task made from a meeting
    deleted the meeting. None of these happen now, and when many events vanish at once Settings asks what to do.
  - Google Tasks, Microsoft To Do and Planner: deleting a project, or moving it into a shared space, deleted its tasks there
    without a word. Deleting now says so and can leave them there; moving leaves them there.
  - Obsidian: a note over 2 MB, or a vault folder that is not connected, no longer sends its tasks to Trash. Scan errors show
    in Settings.
- **Failures that used to pass without a word are shown.** A background photo that can't be deleted, an Obsidian folder that
  this device can't remember or forget, and a reminder that Google Calendar refuses to delete each say so. A full disk no longer
  leaves the app waiting when it stores a photo, a folder, a key or a pinned server.
- The sync server counts an attachment by the file it wrote. An upload that was replaced or deleted at the same moment could leave
  the library's used space too high, or a part of it reserved until the next restart.
- Text the sync server sends without naming its type is now labelled plain text, so a browser never reads it as a web page.
  Test HEC-05.
- A published page drops a comment that ends in `--!>`, as browsers do. A long text in a dialog no longer slows down adding the
  Calendar view type.
- **After a passphrase change**, a large file or page version sealed under the old key could not be opened on a device without its
  own copy of it.
- **Published pages:** text made of unclosed marks (`[`, `[[`, `<u>`, a backtick and others) took seconds for 50,000 characters, for the
  server and the reader. The renderer now reads each part once; what it finds is the same.
- **Note editor:** a long run of spaces inside a line froze saving for seconds; "turn into" failed on text a browser had left without
  a paragraph.
- **Encrypted shared spaces:** a member made read-only while a change was waiting to be sent could no longer sync.
- **Status page:** an edit that is refused no longer changes the title, and `constructor` is no impact.
- **Workspace settings:** a calendar setting that is not an object is answered 400, not 500.
- **Bookmarks for files and commands are signed (desktop app):** one opens only on the computer where you added it and on
  computers you linked to it by comparing a six-digit code; anything else that arrives through sync is refused. Bookmarks
  added before this, in a browser or on a phone have to be added again on a computer. "Linked computers" is next to
  "Add file or command" in a project's bookmarks.
- **Nothing you type, import or sync can run as code:** in browsers with Trusted Types the browser itself now refuses to turn
  text into a script, whichever part of Trellis shows it; exported HTML pages carry the same ban.
- **Every message channel knows its senders:** the app, its service worker, the desktop windows and the server's message bus each
  refuse a message from anyone who is not on the channel's list. Servers that share a message bus must all run this version: a
  message without a sender is refused.
- **Long or hostile text no longer freezes the app or the server:** about 370 places that search text took time that grew with the square of
  its length (notes, imports, e-mail, PDFs). All are fast now, and a test times every pattern.
- **Search with a /regex/:** the time limit also holds inside one long note; `/\s*\s*\s*\s*x/` took minutes on a note with 400 spaces.
- **Answers from servers and services** are all checked for size, depth and unsafe keys, and a list that arrives broken is an error
  instead of looking empty.
- **Desktop bookmarks:** the question before a command runs shows each argument apart; text with hidden characters is refused.
- **Signing out of Google and deleting saved keys:** when the system's keychain refuses, the app says so; it used to show "signed out" with the
  key still there.
- **App Lock:** if the list for the phone's "Get tasks" action can't be removed, it is emptied.
- **Sandbox:** it stays closed when an edit can't be saved, and one failed edit no longer stops the others from being saved.
- **Task rows:** a task with links but no list of attachments (or the reverse) no longer stops its list from drawing.

### Changed
- **Long functions split.** The 80 functions with more than 50 ways through them (server routers, cluster, merge and sync,
  CalDAV and MCP, parsers, the editor, the task list and drawer) are now tables of routes and short named steps of at most 20
  each. Nothing they do was meant to change: old and new were run side by side on generated input. New tests write down who
  may use each server route (`server/test/router-rows.test.js`, `router-access.test.js`).

### Added
- **Check-ins** (Settings → Focus; off by default): now and then one short question that keeps the list up to date, answered
  with one press. In the desktop app, also after work outside Trellis: an e-mail you answered, a document, a call. Was it an
  update to a task (which one), a new task, or a two-minute task? Window titles are read only for the kinds you allow in a system
  dialog, stay on your computer, and are forgotten as soon as you answer. Tests: CKC, CKS and CKW, `cargo test activity`.
- **Rewards** (Settings → Focus; off by default): a garden that grows with finished tasks, hidden rewards and treats of your
  own. Nothing is lost on a day off. Ticking and unticking gains nothing: a task counts once, Undo and reopening take back
  what it gave, and tasks ticked right after they were made, or many in a few minutes, do not count. Tests: RWC and RWS. The
  evidence behind both, and its limits: `docs/MOTIVATION.md`.
- **Found by fuzzing.** Seven new fuzz targets cover formulas, citations and CSL styles, the search language, the command
  line's filters and dates, slip-box and agenda texts, JSON Canvas boards and several small readers. They and new seeds for
  the older targets found, now fixed: a formula with many brackets broke the page and formulas reading each other took
  longer with every step; a long BibTeX author, or a note with a long run of `@`, `[[` or `&`, froze the app; a CSL style
  with a wrong character code or no bibliography layout failed; `@constructor` in a note counted as a reference; search
  marks were one letter off after `İ`; `due:99999999d` saved a date that is none and `trellis calc` failed past the year
  9999; a map link with a stray `%` failed; a To Do or OmniFocus file with a `toString` key could not be imported; a
  Taskwarrior series whose repeat cannot be read was exported as loose tasks. Tests: `app/test/fuzz-finds.test.js`, WS2-C02b, fuzz fixtures.
- **Tests that could not fail.** Ten checks ended in `|| true`, two were true whatever happened and seven recorded a missing
  module as a pass; each now checks what it says, and `app/test/test-checks.test.js` keeps such checks out. Direct tests
  for the origin check, cookies, rate limiter, address keys, blocked address ranges and redirects
  (`server/test/security-units.test.js`): of the deliberate faults tried, they catch 84 % in `security.js` (43 % before)
  and 90 % in `safe-fetch.js` (77 %).
- **Start-up:** the citation formatter (`js/notes/citations-core.js`) loads with the rest of the citations code, not at
  start-up.
- Coach (sidebar → Extras → Coach): help with doing the work and forming habits. Coaching mode is a switch, off by
  default, that can be turned on and off at any point (the Coach page, or Turn off on its card on the Focus page). On, it
  shows one task to do now with the reason and Start for 5 minutes; one suggestion about the list at a time, with Not
  now; and guided sessions: Unstick a task (a first step and an if-then plan), Build a habit (a small action tied to a
  daily cue, saved as a habit, no streak counting unless asked), Plan the day (1-3-5, six in order, or a frog and two,
  checked against the hours of the day and how long your tasks really take), Hand to AI (which tasks an assistant could
  draft, prepare, or should leave to you, with a prompt to copy; nothing is sent), Sort by importance (Eisenhower),
  The vital few (Pareto) and Quick wins. Twelve methods are explained with how well each is studied, and a short quiz
  suggests three. The coach is rule-based and local: no data leaves the device and no AI provider is needed. Its
  wording never counts missed days. New per-device settings `coach` and `coachMode`. English only for now. Tests:
  app/test/coach-core.test.js (COA-01 to 16), app/test/coach.smoke.js (COS-01 to 11).
- iOS: "Share to Trellis" is built. `mobile/scripts/setup-native.js` adds the Share Extension to the generated Xcode
  project as a target of its own (`pbxprojWithShareExtension`: bundle id `app.trellis.tasks.share`, built from
  `ios/App/ShareExtension`, a dependency of the App target and embedded in it), and gives the app and the extension
  the App Group entitlement they share the capture queue through. Before, the sources were copied and the target had
  to be made by hand. A signed build now needs a provisioning profile for each of the two bundle ids, with the App
  Groups capability; `TRELLIS_IOS_SHARE_EXTENSION=0` leaves the extension and the entitlement out.
  Tests: app/test/setup-native.test.js SN-07.
- iOS: the app's own Swift code is now part of the build. `mobile/scripts/setup-native.js` copied the plug-ins
  (App Group, calendar, name resolution, speech), the capture queue and the Shortcuts intents into the generated
  project but put them in no target, and it pointed a `Main.storyboard` at the bridge view controller that the
  Capacitor template no longer has, so the plug-ins were neither compiled nor registered. The script now adds the
  files to the App target (`pbxprojWithSources`) and makes the template's `CapacitorView.swift` create
  `TrellisBridgeViewController` (`capacitorViewWithBridge`); it stops when neither hook exists. Tests: app/test/setup-native.test.js SN-05, SN-06.
- CI: a CodeQL scan of the iOS shell's Swift code (`.github/workflows/codeql-swift.yml`): it generates the Capacitor
  Xcode project, builds it unsigned on macOS, prints each finding and fails on one in the app's own code. Nothing is
  uploaded, because GitHub refuses CodeQL results from a workflow while default setup is on. Weekly, by hand, and
  when the Swift sources or mobile dependencies change on main. Checked by scripts/ci-policy.test.js (CIP-02).
- Desktop (Linux): zbus 6.9.0 for the app's own D-Bus use (the device calendar, src/devcal.rs) and for notify-rust,
  which fixes RUSTSEC-2026-0724 there. zbus 6 has no blocking API, so each call now runs with `zbus::block_on`.
  zbus 5.19.0 (the Tauri 2 notification, opener and single-instance plug-ins) and 4.4.0 (keyring 3's secret-service)
  remain in the lock file until those crates release with a patched zbus, so the Cargo audit still reports them.
  Tests: the desktop unit tests, cargo check and clippy.
- Coach, keeping the list short and learning what works: a record on the device of which technique was used on which
  task (Start for 5 minutes, if-then plan, Picture it then plan, a named next action, the day plan), and "What your
  history says" now shows whether the list grew or shrank in the last week, how much of the day plans got done, and
  for a technique used five times or more how often the task was then finished. New sessions: Sharpen vague tasks,
  Finish what is started (a limit on tasks in progress, three by default; at the limit Do this now offers a started
  task first), Set follow-up dates (Waiting For tasks with none; the Waiting For form in Decide on neglected tasks
  now asks for one) and Review Someday (untouched for three months: keep, make active, let go). "Your limits" sets an
  optional limit on open tasks with a one in, one out reminder, the limit on tasks in progress, and slack in the day:
  Plan the day and the "too much today" suggestion now count 70% of the day's hours unless that is turned off.
  Tests: COA-22 to 26, COS-17 to 20.
- Coach, as an anti-procrastination and prioritisation tool: Decide on neglected tasks asks a task untouched for a
  month five questions in order (still needed, what happens if it is never done, by when, the right person, the next
  action) and then archives it, hands it off (delegating: the whole task becomes someone else's; a task to tell them
  is added and the task leaves the lists), moves it to Waiting For (it stays yours while someone owes you input), or
  gives it a date and a next action; Someday is offered only when the answers allow it, and there is no bulk move. An energy question (low, OK,
  high) decides whether a small task or the one put off most is offered. Nudges, one at a time and each with Later: a
  break after fifty minutes of focus, stopping at night, closing the day in the evening, a slipped plan said without
  blame, progress on today's plan, a fresh start; the bodily ones can be switched off. New sessions: Picture it, then
  plan (mental contrasting with an if-then plan), One-minute reset (slow breathing, then moving), Close the day. Unstick
  a task knows three more reasons (no energy, distraction, fear it won't be good enough); Build a habit can pair the
  habit with a treat. Seven more methods are listed with their evidence labels. Sessions are grouped as Get started,
  Choose what matters, Keep going. The coach's Inbox suggestion starts Process inbox. Tests: COA-17 to 21, COS-12 to 16.
- Pages (the last rows of docs/benchmarks/GAPS-XWIKI.md): a heart in the page header to like a page; "Do not allow
  sub-pages" in a page's More menu; "Edit section as Markdown" in a heading's block menu; "Export with sub-pages as
  HTML (.zip)"; a .csv file imported on its own becomes a page with a sub-page per row.
- Settings → Appearance → Theme: icon weight (thin, regular, thick), per device.
- Shared spaces: an invite link that waits for approval can be sent with your own mail program ("Send by e-mail").
- **Less code at start-up.** These now load when first used: the sync engine (with the first sync), the PDF writer, the
  quick tour, the task sources' sync and settings, Gmail capture, the font and theme file settings,
  the whiteboard model and the rich-text notes editor. The sanitizer, app
  lock, encryption, the checks on incoming data and the merge still load first. A sync that can't load its engine stops
  with a message, sends nothing, keeps the change and tries again at the next sync.
- **Settings search** (and settings in Ctrl/Cmd+K) finds a section whose code arrives late. It used to stay out of the
  results until the page was reloaded. Test: W10U-01b.
- **Sharing a whiteboard** before the whiteboard code has loaded waits for it; the dialog was empty. Test: DXP-01b.
- **Citations** on an open page appear when the first references arrive after the start, as with a sync. Test: DN-05b.

### Security

- Android: passwords, tokens and remembered sync keys are kept in a store that uses AES-GCM with a key in the Android Keystore, in place of one that
  used an outdated RSA padding, and a failed save is now reported. A test build installed before this asks for its sign-ins again. iPhone and
  iPad already used the system Keychain and are unchanged. Tests: AND-01 to AND-05, RTC-04e.
- Server: when a Microsoft 365, Google, Nextcloud, chat or OmniProject connection failed because of a fault with one of the server's own files, the
  "last error" shown to the signed-in user named the file's full path. It now says "internal error"; for Microsoft and Google the detail
  goes to the server log. The Outlook calendar sync also no longer calls a library it could not read "end-to-end encrypted"
  when it is not. Test: QBW-13.
- Server: one request with a long run of "/" in its address, without signing in, kept the server busy for about 0.1 s.
  Addresses, token issuers and other servers' addresses are now trimmed in linear time. Test: SEC-I22.
- The bookmarklets keep a "%22" in the app's own address as text; a browser turned it into a quote that ended the address
  in the script. Test: IOP-07.
- Server: one request from a signed-in user could keep the server busy for seconds to minutes. Trailing "=" and "/" were
  dropped with a pattern that takes quadratic time on a long run of them inside a value: push subscription keys, the
  addresses given for pull request sources, OmniProject, chat notices and Nextcloud / CalDAV accounts, and the item
  addresses a CalDAV server answers with. They are now trimmed in one pass (`dropTrailing` in `server/src/http-util.js`),
  and a push key longer than 200 characters is refused. Tests: server/test/input-safety.test.js (ISF-10 to 12).
- Desktop (`desktop/src-tauri`): the credential store (`keyring`) moved from 3 to 4, which drops the old transitive
  `zbus 4.4.0` that `secret-service 4` pulled in; with `zbus` already updated to 5.19.1 for the Tauri plugins, both
  copies flagged by RUSTSEC-2026-0724 are gone and the Cargo dependency audit is clean. The v3 `Entry` API is unchanged
  (keyring 4's `v1` feature), so the secret commands are untouched. The crate's minimum Rust is now 1.88 (keyring 4).
- The remaining items of the security review of 25 December 2026 (docs/SECURITY-MODEL.md):
  - Connecting Microsoft 365 or Google: the sign-in page asks for a six-digit code that only the app that asked shows,
    so a link sent to someone else cannot connect their account to the sender's library.
  - Resetting an account's passphrase can also remove every passkey and sign out every device (a tick box; devices
    keep their data). Without it, the confirmation mail says how many passkeys and devices still have access.
  - An invite link to an end-to-end encrypted space gives the key only to a join, which uses the invite; the preview
    no longer hands it out. Used, revoked and expired invites keep no key on the server, and the inviting device no
    longer stores the link's key. Apps from before this change need an admin to let them in after joining by link.
  - The server gives one answer for a host name that does not exist and one that points into a private network, on
    every route that fetches an address (the rule now lives in the outgoing guard).
  - Desktop app: a host written with a trailing dot is checked and connected to under the same name; more credential
    headers are dropped when a redirect leads to another site.
  - The sign-in flow cookies are bound to the host (`__Host-`) over https, and a plain-http page of the server's own
    host is refused as another origin.
  - The note on encrypted spaces says what a removed member can still read more exactly.

- **A changed sync key is followed only when a trusted device signed the change.** A device used to follow any data
  that named a higher key generation and that a typed passphrase opened, so someone who knew an old passphrase and
  could write to the sync location could move a device to a key of their own. The device that changes the passphrase
  now signs the change with its own key; other devices follow when they trust that device (paired devices do), and
  otherwise ask once in Settings → Sync with a fingerprint to compare ("Use the new key" or "Ignore it"). Devices set
  up by typing the passphrase will see that question at the next passphrase change. `app/js/sync/sync-rot.js`, the gate
  in `app/js/sync/sync.js`; tests ROT-01 to ROT-06, RTS-01 to RTS-03, JDS-02.
- **Large files are encrypted again after a passphrase change.** Their server copies stayed under the old key for
  good. The device that attached a file now seals it again under the new key; the old copy is deleted from the server
  three days later (`app/js/tasks/attachments-reseal.js`; RTS-04).
- A review of forward secrecy, rendering of untrusted text, outgoing requests, sessions and common errors; the findings,
  the fixes and what is still open are in docs/SECURITY-MODEL.md "Security review of 25 December 2026".
- Adding a device: the new device now asks "The codes match" / "The codes differ" as well, and takes the sync key only
  after that. Before, an approval alone finished the pairing, so a malicious sync server could pose as the approving
  device and give the new device a key the server knew.
- Stored text is drawn as text in five more places (an image inside a link's address on a page, a work item type's icon,
  a reaction's key, a task's pomodoro estimate, three settings): a space editor or an imported file could plant a
  clickable element there. Code inside a link's text on a page is drawn again (it showed "undefined").
- The analytics CSV export puts an apostrophe before formula-like names.
- Server: the OmniProject ingest secret is sent only to the address it was saved for (**upgrade note:** paste the ingest
  secret once more in Settings → Integrations → OmniProject); attachments are served only under the name the disk has
  for them (a case-folding file system let another spelling pass the restricted-project checks); the administration
  console ignores an unprefixed session cookie over https; an object in place of a string answers 400, not 500.

### Fixed
- **Accessibility:** in Windows high contrast every unfinished task showed a tick, as if it were done; on phones and
  tablets the closed menu could still be reached with Tab, a switch or voice control, about 100 invisible stops. Tests:
  A11YG-04, A11YG-05. Everything else found is in `docs/ACCESSIBILITY-AUDIT-2027-01.md`.
- Server: watching a mail folder no longer logs an unhandled error when the mail server closes the connection as the wait for new mail
  starts. Test: W13I-15.
- A click was lost when the page redrew between press and release (a sync, a part of the app that had just loaded). Redraws now wait for
  the click, at most 0.6 s. Test: PRESS-01.
- Keyboard: when the sidebar redrew (after a change or a sync), the focus left the sidebar entry it was on and went back to the top of the
  page; it stays on the entry. Test: MENU-08.
- Filters: a custom property with a hyphen in its name made every filter fail. Test: TW2S-03.
- AI chat: an HTML file added as context gives its visible text only, no longer the source of its scripts and styles; a
  binary file with a text name is refused. Test: AIB-04.
- Citations: a backslash in a title is kept and no longer turns formatting on. Jira import: "50 %" is read as a percentage.
  Tests: search-citations.test.js, integrations.test.js.
- Notes: with a damaged or password-protected PDF attached to a task, the browser's PDF viewer took the focus while its
  preview loaded: words being typed in the note were lost. Such a preview now waits until nobody is typing; other PDFs show at
  once as before. Test: app/test/block-editor.smoke.js (AFE-23).
- Tests: the `due.before:` case of server/test/cli.test.js failed on the last day of every month; the sandbox case of
  server/test/convert.test.js failed with a LibreOffice build that loads no linked files, and each sandbox now also has a
  test that needs no LibreOffice (CV-S16).
- Whiteboard: the last check on a board picture that leaves the app (export, slides, published boards) parses it and keeps
  only drawing tags, instead of removing known bad markup with patterns, which missed some forms. No way to get such markup
  into a board is known: boards are checked when they load. Test: app/test/edgeless.smoke.js (EDG-92).
- Text decoded twice: an HTML-only e-mail that shows `&lt;b&gt;` as text arrived as `<b>`, and a formula in the reading
  view had the same fault. Entities are now decoded once, and pieces of broken tags in a mail can no longer join up into a new
  tag in the text (CodeQL alert 144). Tests: server/test/email-in.test.js, app/test/block-editor.smoke.js
  (AFE-22).
- Slip box: a note whose title, source or alias holds a backslash (`C:\Users`) exported invalid front matter, and quotes
  came back from an export as `\"`. Both are now written as valid quoted YAML and read back as they were, in the slip-box
  import and the Obsidian import; earlier exports still read. Tests: app/test/zettel.smoke.js (ZK-17),
  app/test/io-extra.test.js (IO-U10b).
- Tests: the next-action-prompt case (choices CHO-K05) drove the installed fake clock past the prompt's 350 ms timer
  with `runFor` instead of waiting real wall-clock time, so it no longer flaked on WebKit in CI (where the realistic
  clock's auto-advance lags under load).
- End-to-end encrypted spaces: a sync batch from a device the signed member list does not hold is now dropped and its
  place passed — the same as a removed or demoted member's batch — so one such batch in the relay no longer stops the
  space's sync (R13S-05).
- Restore from backup (Replace): the backup's library content and preferences are restored, but this device keeps its
  own sync, AI, integration, custom-CSS and plug-in-list settings rather than taking them from the file (RSS-01..03).
- Server: a project-scoped API token or MCP grant can no longer open a new project through Quick Add's `+name` syntax.
  Adding a task whose text names a project the credential is not scoped to is refused with 403, the same as naming an
  out-of-scope project directly; an unscoped credential still creates the project as before.
- Server (outgoing requests): the request time limit now covers host-name resolution, so a slow resolver can no longer
  hold a safe-fetch request open past its deadline, and aborting the request interrupts the name lookup as well.
- Server (cluster): a library move's destination now pulls only from an address the cluster map lists. The move command
  names the source node's address; requiring it to match a known member keeps the file fetch inside the roster
  (O-UN-12).
- Server (push): a push subscription's request-derived base address is trimmed of trailing slashes in linear time, so a
  long run of slashes can no longer make the trim slow (SEC-I21).
- After a key change's old file copies were all deleted, every later sync still loaded the re-seal code and scanned the
  library for nothing (the saved state read as "an old copy is due"); and old copies noted by an earlier build were never
  deleted. The trigger is now read from the list of old copies itself (RTS-04).
- With sync encryption on, a sync no longer runs when the files that check freshness and key changes could not be
  loaded (it ran without sealing or checking the marks; RTS-06).
- Export with sub-pages as Markdown: two sub-pages with the same title were written to one file; they are numbered
  now, as in the HTML export (both exports share one path helper; WKT-23).
- A page set to "Do not allow sub-pages": turning a text block into a sub-page, the Sub-page slash command, a news post
  and a translation no longer make a page beside it while writing a sub-page link into it (WKT-21).
- Export with sub-pages (.zip): a link from a sub-page to a page above it pointed at ".md" instead of that page's file.
- Settings: an address typed into a form was wiped when focus moved to the form's next field and a background redraw
  arrived before the next keystroke (Settings → Sync → Account sign-in: the e-mail address vanished while the page was
  still loading its sections, then sign-in failed). A text field of a form that is not submitted yet now keeps the
  "being typed" mark after its change event, so redraws carry the typed values over. Tests: settings-redraw RD-13;
  accounts PAS-07 now reports what the page shows when sign-in times out, and inbox-mode IBX-03 waits for the sidebar
  instead of a fixed pause (both failed on WebKit in CI).

### Clean code: long functions
- Server: the routes of `/admin/api` and `/account/api` are tables that say who may use each one, with one short handler per
  route, in place of two functions of 353 and 107 lines. The administration code is split by job in `server/src/admin/`.
  Answers, messages and the order of the checks are the same. Tests: ADR-01 to ADR-04, ACR-01 to ACR-04, RTB-01 to RTB-03.
- Tooling: a new function may have at most 20 ways through it and the longer ones may only shrink
  (`scripts/complexity.js`, CPX-01 to CPX-04); the plan for the rest is in docs/CLEAN-CODE-AUDIT-2026-12.md.

### Documentation
- A user guide: `docs/guide/` has sixteen chapters (getting started, tasks, views and search, review and calendar,
  projects, team planning, pages, slip box, whiteboards, sync and devices, sharing, privacy and security, import and
  export, integrations, AI, settings and accessibility), and `docs/FEATURES.md` lists every feature in one table per
  area with a link to its chapter. Both are written from the code: labels are quoted as the app shows them, and each
  feature says what it needs (a sync server, a shared space, an AI provider, one of the apps). The docs index test
  (`scripts/docs-index.test.js`) covers the new files.

### Clean code: audit of the key change, page extras and security fixes

- Server: one rule for "is this an https request", the request's host and the Origin check of the cookie routes
  (`security.js` `secureRequest`, `requestHost`, `foreignOrigin`; the workspace cookie now follows a trusted proxy like the
  others), one cookie reader (`http-util.js` `cookieValue`) in place of four, one device removal function, one place that
  drops the key wrap of a dead invite; the OmniProject settings route reads the sources file only when it needs it; an
  attachment's path is checked in one round.
- App: the key change file keeps no derived `signed` flag, uses the shared base64 helper and exports only what is used;
  the invite code drops a path that could no longer be reached; the re-seal pass asks the server only when it has work,
  checks for the old key before downloading, does not retry a failed copy in the same session and writes its state only
  when it changed.
- The rest of that audit's list: one naming rule for the server's cookies (`security.js` `hostCookie`); an account reset
  that signs every device out writes once per step, not once per device (`devices.js` `removeMany`, `store.js`
  `retireSecrets`; PA-23); the analytics CSV export uses the writer of the other CSV exports, so the formula rule exists
  once in the app's general CSV code; the keyring asks the key-change check through `SyncFresh.rot`, and a device whose
  key-change file did not load says so in words and does not follow the change (RTS-05); the server's "a field has the
  wrong type" answer asks the engine for its error text once and no longer matches one wording (HEC-04).

### Clean code: second audit of the same code

- Server: one Set-Cookie writer (`security.js` `setCookie`), one loopback test and one passkey origin rule for the admin
  and account code; the workspace cookie and the HSTS header use `secureRequest`; the cluster proxy reads the account
  cookie with `cookieValue` and the shared session shape; `store.js` loses `retireSecret` and `revokeVia` (no callers)
  and counts secrets from its index instead of listing every hash on each write; key rotation with "remove the others"
  and turning sign-in words off remove their devices in one batch; the guard builds its "private network" error in one
  place, and the Nextcloud and webhook set-up pass its words on instead of retyping them.
- App: the grid view's CSV export uses the shared CSV writer (the last copy of the formula rule outside the time
  report's own format); the shared-space upkeep reads the roster's operations once, not once per operation; a failed
  delete of an old file copy is not retried until the next start; the key-change file's header and exports match what
  is used.

### Added: AI assistants can add and edit single tasks and projects through the server's connector

- A comparison with what the Things app documents for AI assistants (public articles and release notes only, no
  code): its local connection reads and writes everything, its cloud connection only adds items, both are off until
  the user turns them on. Trellis already had the same three levels as scopes of a named secret (capture, read,
  write), with a project limit, an expiry, revocation and an audit record per call. What it lacked was changing one
  record through the server's connector: an assistant could capture a line of text or send back a whole snapshot.
- New tools on `POST /mcp` (scope `write`), defined once in `server/src/mcp-tools.js` for the server and the local
  helper: `trellis_add_task` (title or quick-add text, notes, project, section, dates, tags, contexts, priority, a
  `checklist`), `trellis_update_task` (with `expectedVersion`), `trellis_delete_task` (to Trash; restorable, marked
  destructive so a client asks first), `trellis_add_project` (with `sections`) and `trellis_update_project`
  (`addSections`). `trellis_list_projects` now lists each project's sections. A task made this way has the origin
  `mcp`. No tool removes anything for good.
- They follow the REST API's rules for the same change: the field checks of `server/src/trellis.js`, the project
  limit of a project-limited token (a new task lands in the secret's first project; quick add cannot file elsewhere
  or create a project; no move out; the project tools are refused), `expectedVersion` as `If-Match`. A section id
  must belong to the task's project. Read-only and capture-only secrets do not see these tools and are refused them.
- The local helper (`server/src/mcp-stdio.js`, `--write`) gains `trellis_add_project`, `trellis_update_project`,
  the `checklist` on `trellis_add_task` and `expectedVersion` on `trellis_update_task`. Through `--url` it cannot add
  sections (the REST API has no route for that) and says so.
- Not copied: tools that remove for good, reorder lists, change settings or drive windows.
- Tests: `server/test/mcp-keys.test.js` MK-09 and MK-10, `server/test/mcp-stdio.test.js` LM-04, and the tool lists in
  `mcp-client.test.js`, `mcp-tools.test.js` and `mcpb.test.js`.

### Changed: the live text merge is Yjs

- Two or three people typing in one paragraph of a shared space at once are now merged by the Yjs library, not by
  code written here. The hand-written sequence CRDT (`lib/seq-text.js`, about 320 lines, and its tests) is removed.
  `app/src/lib/live-text.js` (`TrellisLiveText`) is the layer around Yjs: the document every member builds the same
  way (the block's base text as Yjs client 1), the checks on what others send, the limits and the join merge. The
  live editor (`app/js/spaces/live-edit.js`) keeps its session handling: keys, messages, joining late, giving way,
  the fall back to the per-block merge.
- Yjs ships as the library itself: the npm packages `yjs` 13.6.33 and `lib0` 0.2.121 joined unchanged into
  `app/lib/yjs.js` by `scripts/lib-bundle.js` (the generator that made `app/lib/hpke.js`, renamed from
  `hpke-bundle.js` and now driven by a table of libraries). Updating is `npm install --save-dev --save-exact
  yjs@<version>` and `npm run gen`; `npm run gen:check` fails until the file is regenerated. It loads only with
  the live editor, so start-up is no heavier. The server vendors the same file (`server/vendor/yjs.js`).
- **The format of a live op changed.** An op is `{u: "<one Yjs update, base64>"}` and a session's state is
  `{v: 2, u}`. The server (`POST /v1/live`) and every member check each one with `TrellisLiveText.validOp`: Yjs
  must decode it and it may hold only plain text of the block's one text (no formats, embeds, maps, other types,
  nothing typed as the base), at most 4,096 bytes, 1,024 characters and 64 delete ranges. Ops that name characters
  not seen yet wait inside Yjs, at most 65,536 bytes. A device on the older app and one on this app do not share a
  live session; their typing still meets through the per-block merge when each saves. Update the devices of a
  space together to co-edit live. Nothing stored changes: live sessions are never persisted.
- Characters of two code units (emoji) stay whole: half of one typed alone becomes U+FFFD on every device, an insert
  is never cut inside one, and an edit placed inside one moves to its edge.
- Tooling that reads `app/lib` treats the joined libraries as third-party code: the coverage ratchet
  (`scripts/coverage.js`, COV-11), the raw `JSON.parse` rule (`app/test/arch.test.js` ARCH-5) and the code map
  (`scripts/codemap.js`, which lists each with its one global) leave their insides out.
- Not changed: the record merge that sync uses (per-field clocks, per-item arrays, per-block text). Its format is
  stored on every device and server.
- Tests: `app/test/live-text.test.js` LVT-01 to LVT-18 (convergence in any order with duplicates, commutation, ops
  out of order, positions, hostile and random updates, every bound, snapshots, speed, the join merge, same-place
  typing, two-unit characters, a session's own log, ids, the same base everywhere), `app/test/sync-props.test.js`
  SPR-13, `scripts/lib-bundle.test.js` HPB-01 to HPB-05, `server/test/live.test.js` LV-11, and the browser smokes
  `live-edit.smoke.js` and `r10-collab.smoke.js`.

### Changed: key wrapping is standard HPKE, done by the hpke-js library

- A shared space's key (and a direct-sync group's) is wrapped to each member device with HPKE base mode as RFC 9180
  defines it: DHKEM(P-256, HKDF-SHA256), HKDF-SHA256, AES-256-GCM, info `trellis-wrap-v2`, the same associated data as
  before. The code is the hpke-js library (`@hpke/core` 1.10.1 and `@hpke/common` 1.13.0, MIT), not ours: its files are
  joined unchanged into `app/lib/hpke.js` by `scripts/lib-bundle.js` (the app has no bundler) and loaded on the first
  wrap or unwrap, so start-up is not heavier. The primitives stay Web Crypto's and the device's private key stays
  non-extractable. New wraps are `w2.<enc>.<ct>`; wraps made before (`w1`) still open with the code that made them, and
  none is written. A device that has not been updated cannot open a `w2` wrap: update every device of a space.
- Keeping it current: a new version is `npm install --save-dev --save-exact @hpke/core@<version>` then `npm run gen`;
  `npm run gen:check` and CI fail while `app/lib/hpke.js` is not the installed packages. The generator refuses a version
  the lockfile does not pin, a licence other than MIT, a dynamic import and any outside module (the library's Node
  fallback is answered with an error: Web Crypto only).
- Tests: `scripts/lib-bundle.test.js` (HPB-01 to HPB-04: the bundle is the packages byte for byte, both open each
  other's messages, the RFC 9180 A.3.1 vector), `app/test/identity.test.js` ID-04, ID-05, ID-11 (the packages open what
  the app seals and the reverse), ID-12 (an old wrap still opens). The SBOM and THIRD_PARTY_NOTICES.md list both packages.

### Changed: the server may use a short, named list of npm packages

- The sync server no longer has to be free of npm packages. It keeps Node's own cryptography and adds `jose` (MIT, no
  packages of its own) for compact JWS, in one file (`server/src/jws.js`): the check of identity-provider tokens
  (`oidc-core.js`: form, header, algorithm list, key import and signature are the library's; issuer, audience and time
  rules stay ours and keep their order and refusal codes), client assertions (`int-gov-oidc.js`), the Notify bearer
  token and the VAPID token of Web Push. RSA keys under 2048 bits are now refused. Tests: `server/test/jws.test.js`
  (JWS-01 to JWS-04, including tokens made by the code this replaces, `alg: none`, the HMAC-with-public-key confusion and
  a `__proto__` payload).
- The rule that replaces "no dependencies": `scripts/server-deps.test.js` (SDEP-01 to SDEP-04) names each package and
  its reason, requires one exact version with its lockfile hash in `server/` and in the root package, lets one file load
  it, and keeps the command-line client and the MCP helper free of it. CI installs the server's packages from the
  lockfile without install scripts, audits them at moderate severity, the container image gets them in a build stage,
  the SBOM lists them, and Dependabot watches `server/`. `AGENTS.md` and `CONTRIBUTING.md` "Dependencies of the server".
- **Operators running from a checkout:** run `npm ci --ignore-scripts` in `server/` once before `npm start`. The
  container image needs nothing new.

### Clean code: what the second audit left

- Request gate: a passthrough body can name the top-level fields its handler reads as text, a number or a boolean
  (`inbound.js` `scalars`); the admin and account routes declare theirs, so an object sent where text belongs is refused
  at the gate with the field's name instead of reaching the handler (PA-24). The generic "a field has the wrong type"
  answer stays as the backstop.
- Server: one HTML escaper for the pages the server writes itself (`http-util.js` `htmlEsc`; the workspace page now
  escapes `'` too), one reader of `X-Forwarded-Proto` (`security.js` `forwardedProto`), and removing several devices
  writes the activity file once.
- App: the shared-space and direct-sync code load their scripts through the app's one loader (`lzSrc`), so a script is
  never requested twice and the bundled build's files are used; the invite proof takes one key (`joinProof(…, pk, …)`,
  `proofKey` exported); the key-change file uses the shared device-name helper.

### Clean code: tooling
- Tests: `app/test/smoke-lib.js` is the shared per-case runner for the smoke suites. It gives each case a fresh context
  and page, aborts every outside request (and keeps the addresses in `p.blocked`), fails a case on a page error, and has
  one selection rule (`ONLY=ID1,ID2` or `ONLY=PREFIX*`, also as the first argument). Case options: `before(p)` runs
  before the page loads, for listeners that must see every request; `open()` gives a case a second device page, on the
  same sync server with `server`; `http: true` serves the app folder over HTTP on 127.0.0.1 and opens the page there;
  `ignore` names the page errors a case causes on purpose; `downloads` lets the context download. `e-sec`, `net-sec` and
  `ai-gate` were the first to use it, then `save-errors`, `ws2-gaps`, `link-providers`, `d-plugins`, `ws1-gaps`,
  `delta-sync`, `inbox-sync`, `edgeless-sync`, `r10`, `r15`, `r16`, `k-diag` and `audit8-app` (whose first argument is
  now an id or prefix, not a regular expression). The suites keep their cases; most now count the "no page errors" check
  of each case, which they used to make by throwing (`net-sec` 14 to 18 checks, `ai-gate` 7 to 10, `save-errors` 13 to
  19, `ws2-gaps` 15 to 17, `link-providers` 24 to 26, `ws1-gaps` 30 to 33, `delta-sync` 22 to 25, `inbox-sync` 15 to 18,
  `edgeless-sync` 21 to 23, `r10` 21 to 23, `r15` 13 to 16, `r16` 4 to 5, `k-diag` 35 to 39, `audit8-app` 24 to 28;
  `e-sec` 9 and `d-plugins` 31 are unchanged). SML-07 holds the number of suites with their own runner (106, from 122),
  which may only fall. Clean code audit TST-02, steps 1, 3, 4 and part of 5. Tests: `app/test/smoke-lib.test.js` (SML-01
  to SML-10, against a stand-in browser), `browser-lib.test.js` (BRL-03 accepts the runner).
- Tests: a golden test for the quick-add parser, `app/test/parse-golden.test.js`. It runs every quick-add text of the
  parser and Taskwarrior tests (280 texts) through all six token styles with a fixed clock in UTC, and compares the
  whole result with `app/test/parse-golden.json`. It pins today's behaviour before `js/core/parse.js` is split, so a
  change made for one style that moves another style's result fails. After an intended change, `--write` rebuilds the
  file and its diff shows every changed result. Clean code audit CORE-04, step 1.
- The start-up code weight (`app/test/startup.test.js`, `scripts/startup-metrics.js`) is now counted in token bytes:
  the length of each start-up script's code tokens, without white space or comments, plus index.html in full. Readable
  layout (indentation, line breaks, spaces) no longer counts against the budget. This is a new measure, not a raised
  limit: the new `codeWeightLimit` (2,961,770 B) keeps the same 205 B of headroom the old measure had left. The test
  still prints the comment-stripped size as a note. Test: SU-04.
- Fixed sleeps in the smoke tests are now a ratchet: `app/test/sleep-ratchet.test.js` fails when the smoke suites
  hold more of them than `app/test/sleep-baseline.json` (4,881), and prints the new number when it falls. The count
  (`app/test/wait-lib.js` `sleepCount`, also behind `run-tests.js --sleeps`) now includes page wrappers' `X.wait(n)`.
  Tests: SLP-01, SLP-02, WTL-05.
- `docs/TESTMAP.md` lists every test file with the first sentence of its header comment and the test ids it names
  (`SU-01`, `BND-02`, ...). It is generated by `scripts/testmap.js`; `--check` reports when it is out of date, and
  `scripts/testmap.test.js` runs that check. Tests: TMAP-01..05.
- `app/test/load-order.test.js` checks that no start-up script uses, while it loads, a global that only a later
  start-up script declares (its top level and the functions it calls at once; code in other functions runs later).
  There are no exceptions today; `app/test/load-order-baseline.json` holds any future ones and may only shrink.
  Tests: LO-01, LO-02.
- `npm run gen` runs every generator in dependency order (app/lib, server/vendor, the locale scripts, the preload
  block, docs/CODEMAP.md, the environment table, docs/TESTMAP.md) and `npm run gen:check` runs their checks and the
  version check without writing anything (`scripts/gen.js`; server/vendor is compared with what its script would
  write). No new dependencies. Tests: GEN-01..03.
- The tooling scripts (`scripts/*.js`, `server/scripts/*.js`) are linted with ESLint's recommended rules
  (`eslint.config.js`, `npm run lint:tools`, using the ESLint already in the devDependencies; nothing new installed).
  Empty `catch` blocks and `{ x, ...rest }` omissions are allowed; files that hand functions to the browser skip
  `no-undef`. The findings were fixed: three unused variables or functions removed and five regular expressions
  written with `{n}` instead of runs of spaces (same matches). Test: LNT-01.
- Refusal tests for two security state machines, one check per way they refuse:
  - `app/test/sync-delta-refusals.test.js` covers the encrypted delta sync (`js/sync/sync-delta.js`). It drives the
    real engine against a scripted relay and codec, so the branches only the shared-space codec reaches are tested too.
    Covered: relay full, sequence conflict, refused, no delta route, other errors, relay fallback, a bad answer, a
    refused batch, withheld, rollback, a malformed or truncated op log, and the three ways a claim is dropped. Each
    check also confirms that nothing refused was applied, committed or saved as authenticated. DR-15..21 characterise
    the sending side: sealing and acknowledging a batch, resending an unacknowledged one as the same envelope, the
    500-record split, settings sent once until they change, deletes, read-only codecs, heartbeats and held batches.
    Tests: DR-01..21.
  - STR-12 in `app/test/server-trust.test.js` covers the trust paths no other test reached:
    - a key document that is not its own key, or not signed for this request;
    - a blocked server, which makes no network request;
    - a stream signature on an answer that is not a stream;
    - an answer under another key id, with no key document or with one that does not vouch for it;
    - a server with no key document, asked again after ten minutes.
  - STR-13: a v1 signature from a server pinned as signing v2 is a hard stop (a downgrade), and the device proof covers
    every body type (string, typed array, ArrayBuffer, DataView, Blob) and a `Request` input.
  - `scripts/coverage.js` can hold a floor per file: a `files` block in `scripts/coverage-baseline.json` is checked
    like a folder, and `--write-baseline` re-measures the files it lists. Test: COV-08.
  - A `spaces-e2e` mutation preset covers the roster checks, key wraps, sync codec and sealed snapshot exchange of
    `app/js/spaces/spaces-e2e.js`, between `mutate:begin` / `mutate:end` markers. Its floor is 45 % (measured
    47.3 %: 268 of 566 mutants killed); the survivors are spread across the region, most in the roster upkeep
    (`maintain`, invites) and the garbage-collection cut-off, the next place for tests.
  - The coverage baseline now holds per-file floors for `spaces-e2e.js`, `peer-sync.js`, `sync-delta.js` and
    `sources.js` at their measured line, branch and function shares.
  - Mutation presets `enc-sync` and `trusted-fetch` (`scripts/mutate.js`) cover the same code; their surviving mutants
    showed where these tests were needed. Each has a floor (`min`: 72 % and 67 %, just under the measured 74.8 % and
    69.5 %); a full run below it fails (MUT-08).
  - No app code changed.
- The apps' self-hosted sync provider (`js/platform/platform.js`) no longer holds a second, plain client for
  `/v1/data`. That client had none of the snapshot limits, signed-answer checks or encryption hand-off of the real one
  (`js/sync/trellis-sync-http.js`). It could not run in a shipped build, because that library is a start-up script of
  every build. The provider now refuses with `tool_error` if the library is missing. Tests: PSH-01, PSH-02.

- Known-flaky smoke suites are listed in `app/test/known-flaky.json`, each with a reason and an expiry date at most 90
  days ahead. A flaky result names the suite as on the list (with its date) or not on it. A run with more flaky suites
  than the list's cap (3) fails, and an expired entry fails the tooling tests until it is fixed or renewed
  (`scripts/retry-lib.js` `loadKnown`, `checkKnown`; docs/testing.md "Known-flaky suites"). The list starts empty.
  Tests: RTY-08, RTY-09.

- Server: every way a library move ends (`src/cluster/control.js`) has its own test, against two fake nodes that can
  fail at any step: a destination that is not ready, a shared key file that differs, a shared space whose creating
  library is on the source, a copy that fails or never catches up, a refused final check, and a failed activation
  after the map flipped. Each check also asserts where the map points afterwards and which node calls were made (abort
  on both nodes before the flip, never after it). Tests: CMV-01..08 (`test/o-cluster-move-refusals.test.js`).
- Server: every refusal of `POST /v1/delta` (`src/delta.js`), plain and encrypted, has its own case that checks the
  status, the code and the message, and that `data.json`, `delta.json` and `haves.json` are unchanged afterwards. Answers
  with a 5xx status keep their code and say only "internal error", and the tests pin that. Tests: DRF-01..03
  (`test/delta-refusals.test.js`).
- Server: the administrator sign-in and console refusals that no test named by code now each have a case. The cases
  cover a wrong setup key, a second bootstrap, a wrong or unknown name and password (the same answer), the lock-out
  per name, no session, a code step out of turn, a taken name, removing yourself, a policy with no setting, and a
  passkey sign-in with none registered. Each case checks that the accounts and settings in `_admin.json` are unchanged.
  Tests: ARF-01..02 (`test/admin-refusals.test.js`).
- Server: device pairing refusals each have a case. Every step out of turn is tried at every state of a request and
  answers `pair_state` naming that state. Malformed steps and an unknown code are refused (`pair_code`). Only the
  device itself may bind or replace its credential (`devices_forbidden`). Each case checks that the request did not
  move and that no device was added. Tests: PRF-01..03 (`test/pairing-refusals.test.js`).
- App: every refusal of the end-to-end encrypted spaces handle (`js/spaces/spaces-e2e.js`) that no test asserted now has
  a check. Each check confirms the exact code and that nothing was applied, stored, committed or advanced (records,
  keys held, the roster and what the device has seen of it, the channel position, the snapshot counters). The codes:
  `bad_member`, `file_tampered`, `old_epoch`, `stale_roster`, `roster_diverged`, `roster_checkpoint`, `read_only`,
  `plaintext_rejected`, `not_owner`, `no_genesis`, `box_kind`, `box_to`, `bad_role`, `bad_file`, `bad_have`,
  `epoch_unknown` and `cutoff_chain`. `no_roster` cannot be reached: both of its callers load the roster first. Tests:
  SER-01..17 (`app/test/spaces-e2e-refusals.test.js`).
- Desktop: the Rust code is formatted with `cargo fmt` (`desktop/src-tauri/rustfmt.toml` sets lines to 160 characters,
  the width the rest of the repository uses) and is clean under `cargo clippy -D warnings`. The fixes only change form:
  char arrays for splitting, `contains`, `is_some_and`, `div_ceil`, two type aliases, and an iterator in the two
  constant-time comparisons that still visits every byte.
- CI: the desktop job checks `cargo fmt` and runs `cargo clippy -D warnings`. A new native compile job builds the
  desktop shell on macOS and Windows, the Android app (Gradle debug build) and the iOS app (unsigned `xcodebuild`). It
  runs on pushes and by hand, not for pull request events, so the macOS builds run only once per push. A new Terraform
  job runs `scripts/tf-check.sh` (fmt, init with no backend, validate, mock-provider tests) on every module and example.
- Terraform tests: nine test files failed their first CI run. Terraform refuses an apply run in which an ephemeral
  variable is left at its default, so each file now gives those variables their defaults explicitly. The Google
  examples (`gcp-vm`, `gcp-gke`) now plan only, with the mocked values given at plan time (`override_during = plan`).
  An apply would need a teardown, and the KMS key's `prevent_destroy` refuses it. The guard stays as it is.
- Tests: SSRF-03 no longer fails when another test file running in parallel reuses its unanswered port. The port stays
  held by a listener that drops every connection.
- Tooling: `scripts/coverage.js` runs the server suite with a 5-minute limit per test and a 20-minute limit for the
  suite, so a hung test fails by name and the run prints its last lines before the CI job's 30-minute limit stops it.
  Before, both limits were 30 minutes and a hang ended the job with no report. Test: COV-09.
- Tests: three smoke checks that failed now and then on WebKit in CI. DCOL-02 (`d-collab.smoke.js`) first fires the
  follow-up sync a space can schedule 1.5 s after the first tick, then counts what the 30 s tick does, so it measures
  only the tick. W5U-13 (`wave5-ui.smoke.js`) waits for the row and the + button to be visible before a drag and for
  the drop's form to appear, instead of fixed 100 and 200 ms waits. E2S-01 (`e2e-default.smoke.js`) names what the
  page saw (the sync message and error, whether the dialog's code loaded, the open modal) when the encryption dialog
  does not come. One fixed sleep fewer; its baseline is lowered. W5B-S05 (`wave5-big.smoke.js`) reads the plug-in
  form's header with textContent, since innerText leaves out text WebKit has not rendered yet while the modal opens,
  and W5B-S08 waits for the desktop-only notice to appear as a toast instead of a fixed 150 ms; one fixed sleep fewer.

### Clean code: always-true guards
- App: 221 `typeof X === "function"` / `typeof X !== "undefined"` checks are gone, each on a name that a script loaded
  earlier at start-up always defines (clean code audit CORE-02): the guarded call or value stays, and the fallback that
  could never run goes. They were folded with a parser, not by hand: only names declared unconditionally at the top level
  of an earlier start-up file (a function, a class, or a `const` holding a function or an object), never a name the file
  declares itself, and never in a file that also runs outside the page (loaded by the Node tests, the server or a
  worker, or one that checks for Node itself). 83 files change; start-up code fell by 6,356 B and the arch ratchet's
  guard count from 1,407 to 1,186. No behaviour changes; the unit and smoke tiers cover it.

### Clean code: shared helpers
- Server: the Web Push key pair the server makes is stamped with the app's clock, like every other stored time (clean
  code audit EXT-14; SRV-22 moved the limits and the audit log). The GOV.UK Notify token keeps real time on purpose,
  since Notify checks its issue time against its own clock; a comment there now says so. Test: W10I-02 checks the
  stamp.
- Server: the store's lock names are one table, `src/lock-keys.js` (clean code audit SRV-18). The 43 places that built
  a key by joining strings ("ns:" + ns, "secrets", "billing-seats:" + id …) now call `lockKey(kind, id)` or use a
  listed global name, and `Store.withLock` refuses any other key, so a misspelt key fails at once instead of quietly
  taking a lock nobody else takes. The integration state files that `src/sealed-secrets.js` re-seals take their writer's
  lock from the same row of `SEALED_FILES`, so the migration and the writer cannot drift onto different keys. Keys are
  unchanged, so no lock changes behaviour. `createNsState` refuses an unknown lock kind when a module sets it up, not at
  its first write. Tests: `server/test/lock-keys.test.js` LK-01 to LK-03 (LK-02 fails without the check in `withLock`)
  and NSS-05 in `ns-state.test.js`, whose made-up lock name now uses a listed kind.
- Server: small state files are written one way (clean code audit SRV-05). Eleven places wrote a file by hand, some
  straight over the old one and some through a temporary file with a fixed name: the backup manifest and status, the
  abuse bans and proof-of-work key, abuse reports, the status page, the audit log's head file, the delta-log mark of a
  promotion, the VAPID and activation keys, the publish form key and the MCP helper's own file. They now use
  `writeState` (`src/durable-file.js`: temporary file with a random name, mode 0600, fsynced, renamed over the old
  one), and the WebDAV settings file uses the store's `atomicWrite`. A crash no longer leaves half a key or a truncated
  file. Fixed: a leftover `delta.json.promote.tmp` made a promotion delete that space's delta log instead of marking
  it, and a leftover `_backup-status.json.tmp` stopped the backup time being recorded. Test: SF-09 in
  `server/test/state-file.test.js` (fails without the change).
- Server: no catch block swallows an error without saying why (clean code audit EXT-09). The 22 blocks that held only
  an empty comment now name their reason (a socket already closed, a part without stats, a body only drained), and two
  of them now act. Stopping the background jobs (on fencing, draining or a restart after promotion) stops each job on
  its own and logs one that fails; before, one failing job left the jobs after it running, even on a fenced node. A
  failing fence or lease hook in `src/ha.js` is logged instead of ignored. Test: "a failing fence hook is logged" in
  `server/test/n-ha-fence.test.js` (fails without the change). `stopJobs` lives in `src/server.js`, which runs as a
  script and has no unit test.
- Tests: serial smoke scripts no longer stop at their first failed check (clean code audit TST-09). The 27 scripts that
  run their steps in order without cases, and whose `ok()` threw or called `assert.ok`, now use `serialChecks()` from
  `app/test/smoke-lib.js`: a failed check is logged and the script goes on, and at exit every failure is listed and the
  exit code is 1. An error that stops a script still fails it as before. Tests: SML-11 (the helper) and SML-12 (no
  serial script may stop at its first check again) in `app/test/smoke-lib.test.js`.
- Tests: timing checks say what they measure (clean code audit TST-14). The 12 checks of how much work something does
  (ReDoS and linear-time parsing, merge cost, the zip-bomb refusal) compare with `timeLimit(ms)`, which is ×3 under CI
  or × `TRELLIS_TEST_TIME_SCALE`, so a slow runner no longer fails them. The 25 bounds that tell a deadline from a longer
  one keep their plain number; SLP-03 in `app/test/sleep-ratchet.test.js` lets that count only fall. Test: WTL-07 in
  `app/test/wait-lib.test.js`.
- Tests: the coverage ratchet is current again and checks functions too (clean code audit TST-15). Its baseline dated
  from 13 December, and coverage had risen since (server/src lines 93.15% → 94.68%, branches 76.93% → 78.14%), so the
  ratchet would have let that rise be lost without failing. The folder and file floors are now the CI run of 18
  December (never lower than before), and `--check` compares the function share as well as lines and branches. Test:
  COV-10 in `scripts/coverage.test.js` (fails without the change).
- App: the Ctrl+K palette's page hits no longer flicker or vanish while you type. Each keystroke drew its hits a moment
  later for the query as it was at that keystroke, so a fast typist saw hits the whole query excludes, and two handlers
  (`js/notes/pages.js` and `js/notes/search.js`) each cleared the other's hits, so now and then the list ended empty.
  The hits are now drawn by `js/notes/search.js` alone (the query language, with snippets; the same items, action and
  workspace rule as before), for the query in the box when they are drawn. Start-up code 671 B smaller. This was the
  intermittent W11S-04 failure. Test: W11S-04b in `app/test/wave11-search.smoke.js` (fails without the change); W11S-04
  waits for the hits instead of sleeping.
- Tests: OX-S12 (holiday-aware repeats) waits for each holiday setting, and for the redraw it asks for, instead of
  sleeping 150 ms. A late redraw now and then wiped the date typed into "add a day off", so "custom day off is skipped"
  failed about one run in six; three fixed sleeps fewer.
- Desktop: a panic while a lock was held no longer breaks the app until it restarts (clean code audit TOOL-19). The 79
  `lock().unwrap()` calls and two condition-variable waits in `src/lib.rs` and `src/p2p_lan.rs` now go through one
  helper, `LockExt::locked()`, which takes the data back from a poisoned lock; before, every later command that took the
  same lock (settings, reminders, the local API, LAN sync) panicked too. Test: `locked_survives_a_poisoned_lock`
  (`cargo test --lib`).
- Desktop: the guarded native HTTP (`http_request`, `fetch_ics`, the address checks, the approval prompt, the redirect
  and size limits) is its own module, `desktop/src-tauri/src/net_fetch.rs`, moved out of `src/lib.rs` unchanged (clean
  code audit TOOL-09, step 1: `lib.rs` 2,261 → 1,829 lines). The commands keep their names and capabilities; RTC-05 in
  `app/test/redteam-client.smoke.js` reads the guard from the new file. cargo fmt, clippy -D warnings and the 48 crate
  tests pass.
- Desktop: the loopback servers are their own module too, `desktop/src-tauri/src/loopback.rs` (TOOL-09, step 2): the
  small HTTP reader and writer they share, the OAuth loopback for Google sign-in, the local capture endpoint and the
  local REST API, moved unchanged (`lib.rs` 1,829 → 1,307 lines). Command names and capabilities are unchanged.
- Desktop: the sync folder and the opening of local files are their own modules (TOOL-09, step 3):
  `desktop/src-tauri/src/sync_folder.rs` (the chosen folder and its `trellis-sync-*.json` files) and `local_open.rs`
  (bookmark and attachment paths checked by the file itself, bookmark commands, each behind a native confirmation),
  moved unchanged (`lib.rs` 1,307 → 1,073 lines). Command names and capabilities are unchanged.
- Desktop: shorter lock scopes and five more clippy lints (clean code audit TOOL-20). Turning off local network sync
  no longer holds the mDNS lock while mDNS shuts down, a local API reply no longer holds the pending-request lock while
  it is sent, and finding the sync folder no longer holds the config lock while it creates the folder. A discovered
  peer is updated in place, without a second lookup and an `unwrap`. `Cargo.toml` now turns on
  `significant_drop_in_scrutinee`, `redundant_clone`, `redundant_closure_for_method_calls`, `assigning_clones` and
  `map_unwrap_or`, which CI's `cargo clippy -- -D warnings` enforces; the clones and closures they found are gone.
- Tests: the object model suite (`app/test/objects.smoke.js`) waits for the app instead of sleeping (clean code audit
  TST-01, first file). 97 of its 98 fixed sleeps became `settle` (the app has drawn what the last action asked for) or
  `until` on the checked state; the one before the reload stays. The suite takes 26 s instead of 70 s and passed 8 runs
  of 8 with four running at once. The fixed-sleep baseline falls from 4,874 to 4,777.
- Tests: three more suites on the same harness wait for the app (TST-01, step 2): `r2-affine` (49 sleeps), `applock`
  (36) and `r10-notes` (51). The tests whose sleeps stand for real time or background work (a fading trail, key
  derivation, the canvas redraw, the translated lock screen, a second tab) keep their sleeps. Each suite passed 4 to 12
  runs with six running at once. The fixed-sleep baseline falls from 4,777 to 4,641.
- Tests: eight more suites on that harness wait for the app (TST-01, step 3): `pages-parity`, `r2-bugs`, `r2-plane`,
  `r2-anytype`, `ai-build`, `g-notes`, `files` and `docs-ai`. The tests that needed their sleeps keep them (PGS-103,
  R2B-04, R2B-06, R2B-09, R2B-12, R2P-01). With eight or nine suites running at once each passed every run (two to
  four). The fixed-sleep baseline falls from 4,641 to 4,337.
- Tests: every other suite on that harness now settles too (TST-01, step 4): `ai-session`, `d-notes`, `docs-comments`,
  `docs-editor`, `docs-embeds`, `docs-history`, `docs-io`, `docs-org`, `docs-publish`, `io-more`, `r10-presets`,
  `r19-files`, `r3-affine` and `w13-native`. DN-03, DXE-01, DXE-05, DXE-05b, DXH-01 and DXP-01/02/03/06 keep their
  sleeps. Each suite passed every run (two to six) with six or seven running at once. The fixed-sleep baseline falls
  from 4,337 to 4,168. In Firefox DXK-04 then read the page before the app had scrolled to the linked block after the
  reload; it now waits until the block is on screen.
- Tests: six suites with their own `wait` helper settle too (TST-01, step 5): `appflowy-pages`, `plane-a`,
  `taskwarrior-b`, `wave9-ui`, `wave11-notes` and `wave12-notes`. AFP-05, AFP-12, TWB-41, W9U-08, W11N-01/02/03/05/06,
  W12N-01 and W12N-06 keep their sleeps. TWB-41 also fails now and then on a loaded machine without this change (a
  sandboxed plug-in's time budget). The fixed-sleep baseline falls from 4,168 to 3,809.
- Tests: seven more block-harness suites settle (TST-01, step 6): `appflowy-editor`, `mindwtr-gaps`, `zk-more`,
  `wave7-ui`, `wave5-ui`, `plane-b` and `wave5-big`. AFE-01, AFE-08, AFE-10, W7U-06, W5U-14, W5U-15 and PLB-61 keep
  their sleeps; `org-extra` was tried and left as it was, because two of its checks then failed now and then on a busy
  machine. Each suite passed four runs with seven or eight at once. W5B-S04's voice note keeps its 1.3 s sleep between
  starting and stopping the recording, which needs real audio (it failed in CI's bundled build without it). The fixed-sleep baseline falls from 3,809 to 3,413.
- Tests: seven more suites settle (TST-01, step 7): `appflowy-ai`, `todo-tt`, `w13-org`, `wave10-ai`, `wave12-ui`,
  `wave6-ui` and `zettel`. W6U-07, W10A-02/03/05/06, W12U-10 and ZK-12 keep their sleeps; `wave10-ui` was tried and
  left as it was (new failures under load). AFA-10 also fails now and then on a loaded machine without this change. Each
  suite passed five or more runs with eight at once. The fixed-sleep baseline falls from 3,413 to 3,119.
- Tests: six more suites settle (TST-01, step 8): `choices`, `features`, `office-export`, `presets`, `wave7-data` and
  `wave11-search`. CHO-K05, FT-12, W11S-05 and W11S-10 keep their sleeps; `wave9-ai` was tried and left as it was, and
  `wave5-data` already has a `settle` of its own. W11S-08 and W11S-10 fail often with eight copies of the original
  suite running at once, so failures there under load are not new. The fixed-sleep baseline falls from 3,118 to 2,934.
- Tests: six more suites settle (TST-01, step 9): `edgeless`, `r10-views`, `taskwarrior-r2`, `taskwarrior-r3`,
  `w13-tasks` and `wave6-data`. EDG-12, R10V-10 and W6D-04 keep their sleeps; `views-extra` and `wave10-int` were tried
  and left as they were. The fixed-sleep baseline falls from 2,934 to 2,757.
- Tests: W7U-05 keeps a fixed wait after each checklist step action again (TST-01 fix). The app focuses the moved item
  once more 0 and 60 ms later (`js/tasks/checklist.js` `focusStep`), so a test that focused another item sooner had its
  key press go to the moved one; it failed twice in CI's WebKit job. The navigation helper `go` of nine suites settles
  instead of sleeping, so the count still falls (2,757 to 2,754).
- Tests: six more suites settle (TST-01, step 10): `d-ai`, `io-extra`, `lookfeel`, `r10-tasks`, `wave9-data` and
  `workspaces-scope`. `l-atrest` was tried and left as it was (its passphrase checks wait for the key derivation, and
  three of them failed). Each suite passed three runs with six at once. The fixed-sleep baseline falls from 2,754 to
  2,638.
- Tests: four more suites settle (TST-01, step 11): `fixes-ui`, `integrations-extra`, `taskwarrior-r4` and
  `wave9-pages`. FX-07, W9P-01 and W9P-07 keep their sleeps. Each suite passed three runs with four at once. The
  fixed-sleep baseline falls from 2,638 to 2,578.
- Tests: four suites without per-check blocks settle after each action (TST-01, step 12): `appflowy-db`, `bugs`,
  `taskwarrior` and `ui-project`. Each passed three runs with four at once. The fixed-sleep baseline falls from 2,578 to
  2,450.
- Tests: `ui-extra`, `ui-interact` and `ui-plane` settle after each action (TST-01, step 13). The background dimming,
  the photo upload, the quick-add highlights (UX-04), the browser-reserved key check and the 500 ms long-press keep their
  sleeps. Each suite passed three or more runs with three at once (`ui-extra` also fails "no page errors" on a machine
  that cannot reach the script CDNs, with or without this change). The fixed-sleep baseline falls from 2,450 to 2,246.
- Tests: `bench-features`, `parity3` and `redteam-client2` settle after each action (TST-01, step 14); the 500 ms
  hover preview and the long presses keep their sleeps. Each suite passed three runs with three at once. The fixed-sleep
  baseline falls from 2,246 to 2,191.
- Tests: W6D-12 and W7D-02b wait until the board list from the fake Trello server is on screen (TST-01 fix). Steps 8
  and 9 had them settle after the click, which does not wait for the request, and both failed every time in CI.
- Tests: the argument-less `await wait();` (each suite's default sleep) settles too in `bench-features`, `parity2`,
  `parity3`, `sp-vik`, `things-of`, `ui-interact`, `ui-layout` and `ui-project` (TST-01, step 15); `sp-vik`, `things-of`,
  `parity2` and `ui-layout` also settle after their numbered waits. `ui-project` keeps one before reopening the new
  project dialog, and waits for the duplicate-identifier message. Each suite passed three or more runs with four at
  once. The fixed-sleep baseline falls from 2,191 to 1,831.
- Tests: the default `await wait();` settles in `bugs`, `edgeless`, `i18n-extra`, `startup-lazy`, `taskwarrior` and
  `w13-org` too (TST-01, step 16). Each suite passed three runs with six at once. The fixed-sleep baseline falls from
  1,831 to 1,779.
- Tests: UX-04's switched-off highlight check and TW2S-04's system colour scheme check sleep again (TST-01 fix): the
  quick-add highlights are drawn after a pause in typing and the tint after the media-query listener runs, and both
  failed in CI. Two default waits in GX-S02 settle instead, so the fixed-sleep count stays at 1,779.
- Tests: AFA-08 waits until the sealed AI key is in local storage before reading it (TST-01 fix). The key is sealed
  with WebCrypto, which resolves after the field's change; with the sleep gone the check read too early in Firefox.
- Tests: the default `await wait();` settles in `views-extra` outside VX-03 and VX-04 (TST-01, step 17). With four
  copies at once, VX-03, VX-04 and VX-11 fail now and then with or without this change. The fixed-sleep baseline falls
  from 1,779 to 1,751.
- Tests: `fixes-data` and `ui-flows` settle where they called `waitForTimeout` directly (TST-01, step 18); FD-07, which
  records real audio, keeps its sleeps. `k-a11y` (a `settle` of its own) and `r11` (sync between pages) were left as
  they were. Each suite passed three runs with several at once. The fixed-sleep baseline falls from 1,751 to 1,686.
- Tests: `org-extra` settles after each action (TST-01, step 19). It was tried before and left as it was; this
  time it passed seven runs with up to four at once. The fixed-sleep baseline falls from 1,686 to 1,630.
- Tests: R2A-01's rename check and `ui-layout`'s "fold persists per device" wait for the value (TST-01 fix): the
  block redraws and the layout is saved a moment later, and both failed twice in CI's WebKit jobs after settling.
- Server: mail read from an IMAP folder drops control characters other than tab and line breaks from its subject,
  sender and text, as mail sent to the inbound webhook already did (`email-in.js` `cleanMailText`, the input gate's
  `CTRL_TEXT` rule). Before, they reached the task as they came. Test W13I-16. Clean code audit D3.
- Server: outgoing mail asks for TLS 1.2 at least on both paths (implicit TLS on port 465 and STARTTLS), as the
  IMAP reader and the bus clients do (`smtp.js`). Before, it took the process default, which `--tls-min-v1.0` lowers.
  `TRELLIS_SYNC_SMTP_TLS_REJECT_UNAUTHORIZED` still works. Test EM-06. Clean code audit D4.
- Server: the Stripe client goes through the SSRF-safe fetch with a `stripe` profile (`billing-stripe.js`,
  `fetch-profiles.js`): a public address pinned for the connection, no redirect followed, 20 s and 1 MB as before; only
  a loopback API base (the tests' fake) may be private. Before, it called `node:https` itself, so an API base on a
  private or unspecified address over https was reached. FP-01 now also fails on a module outside a named list that
  makes its own `node:http`/`node:https` request. Tests PB-11, FP-01, FP-03. Clean code audit D5.
- Tests: OBJ-06 waits for the date page's lists instead of one settle (TST-01 fix): the page fills them after the route
  changes, and the check failed twice in CI's bundled smoke shard.
- Tests: `p-accounts-refusals` gives each refusal code of the hosted accounts one case with its status and code
  (sign-up, verify, sign-in, reset, step-up, deletion, plans, passkeys, mail links), and PAR-07 fails when a code
  `accounts.js` throws is asserted by no server test, as WAR-15 does for passkeys. It found `passkeys_max` untested.
  Tests PAR-01 to PAR-07. Clean code audit A7 step 6.
- Tests: the pending single sign-on state (`oidc-core.js` `createPending`) on a fake clock: taken once in time by the
  browser that began it, "took too long" past the limit, another browser refused, expired sign-ins swept and the
  number waiting capped. Tests OPD-01 to OPD-04. Clean code audit A7 step 9 (the OIDC part).
- Server: the API-token and MCP-secret routes share one check of their project limits and expiry
  (`handlers/secrets.js` `parseTokenLimits`; the same messages and limits as before), and each message of both routes
  has a test. Tests TRQ-01, TRQ-02. Clean code audit A7 step 8.
- Server: the passkey challenges of the hosted accounts move unchanged to `account-challenge.js` (issue, parse,
  spend), with unit tests for the tag, expiry, purpose, binding, the issuing node and the single spend. The new file
  is listed in CODEOWNERS, AGENTS.md and SECURITY-MODEL.md beside `accounts.js`. Tests ACH-01 to ACH-05. Clean code
  audit A7 step 5.
- Server: device pairing's steps and the states each runs in are one table (`pair-steps.js`), which `devices.js`
  checks for every step; the answers are as before. PST-01 checks every step at every state against a matrix written
  out by hand, and PST-03 fails if a step's state check is written inline again. Tests PST-01 to PST-03, PRF-01,
  PRF-04. Clean code audit A7 step 7.
- App: the lock screen's passkey check moves to `lib/applock.js` `checkAssertion` (credential id, type, challenge,
  origin, RP id hash, user present and verified flags, signature; the same checks in the same order), and each refusal
  has a unit test that signs an assertion with a `node:crypto` P-256 key. Before, only missing user verification was
  tested. The client data is read with the safe JSON parser as before. Tests LKU-06 to LKU-12. Clean code audit A7
  step 2.
- Tests: LK-12 waits for the second tab to show the unlocked library instead of 1.5 s (TST-01 fix): the PIN check is
  600,000 rounds of PBKDF2 and failed two runs in four under load. The fixed-sleep baseline falls from 1,630 to 1,628.
- App: the app lock's three PIN and passphrase checks (unlock, approving a device, changing the lock in Settings) share
  the count-first rule as `lib/applock.js` `begin` instead of three copies; the answers are unchanged. Passkey and
  biometric unlocks still neither count nor wait (the authenticator has its own lockout); this is now written down.
  Test LKU-13. Clean code audit A7 step 3.
- Tests: DXC-01 waits for each value it checks (the reply, the comment highlight, which is drawn on a timer, and the
  resolve, reopen and delete results) instead of reading them after one settle (TST-01 fix): it failed in CI's Firefox
  job and in one local run in three.
- Tests: FX-08 reloads once the sidebar fold is stored instead of after a fixed wait (TST-01 fix): it failed in CI's
  WebKit job. The fixed-sleep baseline falls to 1,627.
- Tests: LK-12 writes the task to storage before the second tab loads: the second tab sometimes opened without it,
  so the check that it shows the library failed even after waiting (TST-01 fix). The check now prints what the tab
  shows when it fails.
- App: encryption at rest's start decision and the record after an interrupted turn-off are pure functions in
  `lib/atrest.js` (`bootPlan`, `afterUnlock`) that `boot` uses; the behaviour is unchanged. Test ARU-09. Clean code
  audit A7 step 4.
- App: when the check after copying the library fails, turning encryption at rest on now also removes the half-made
  sealed database. Before, it stayed until the page closed: the copy still had a connection open, which blocks the
  delete, and the delete took "blocked" for done. It held ciphertext under a key whose record was already gone. A
  `failVerify` test hook makes the check fail. AR5-13 covers both rollbacks (on: plain in use, no record, no sealed
  database; off: sealed in use, record back to on) and the `need_pass` and `unavailable` refusals. Clean code audit A7
  step 4.
- Tests: the end-to-end encryption dialog's two refusals are covered. E2S-03 checks that two passphrases that differ
  turn nothing on and leave the server copy unchanged; E2S-06 checks that a wrong passphrase when joining an encrypted
  library stays in the same view, unlocks nothing and opens no data. Clean code audit A7 step 9.
- Tooling: `scripts/contract-check.js` now checks that every `test/…` path named in the contracts, `docs/*.md`, the app,
  server and tooling scripts and the tests' header comments exists (CONTRACT-5), so renaming a test cannot leave a stale
  path. It found six headers naming tests that never existed (`l-admin-page`, `o-cluster-proxy`, `attachments*`,
  `api-tokens*`, and a `.smoke.js` for `qc-omniproject` and for `guarded-checks`); each now names the tests that cover
  it. Clean code audit A11 step 1.
- Tests: every test file now has a header TESTMAP can read. Five had it below a `require` line (four moved there by
  TST-14) and eleven had none (`engine`, `final`, `importers`, `recur`, `shell` and `ui-plane` in the app; `auth-sync`,
  `email-in`, `mcp-client`, `merge` and `rest` on the server). TESTMAP's sentences are what the A11 rename map is
  built from. No test changed.
- Docs: `docs/archive/TEST-RENAMES.md`, the map for renaming test files named after a round, a batch or another product:
  68 app and 68 server suites that cover one feature get a name from their TESTMAP sentence, and 82 suites that mix
  unrelated fixes are listed to be split by feature first. Test ids stay. Clean code audit A11 step 2.
- Tests: the first 15 app test files take their new names (security, admin and accounts): `l-atrest` → `atrest`,
  `l-auth` → `admin-page`, `l-crypto` → `key-derivation`, `m-webauthn` → `admin-passkeys`, `i-phrase` → `phrase-sign-in`,
  `j-devices` → `device-pairing`, `o-admin-cluster` → `admin-cluster`, `p-admin-console` → `admin-consoles`,
  `p-accounts` → `accounts`, `p-billing` → `billing-plan`, `r13` → `e2e-spaces-hostile` (smoke and unit suites as
  they exist). Every header, doc and list that named them follows; ids are unchanged. Clean code audit A11 step 3.
- CI: the secrets scan stopped failing on two false positives in a past commit (c39482b,
  `server/test/oidc-tokens.test.js`, where a key object's field names a variable holding a key made in the
  test). The pull request is now longer than the 250 commits the scan's action lists, so it scans an older slice of
  history that holds that commit. `.gitleaksignore` skips those two findings by fingerprint, and two more where the
  first version of this entry and of that file quoted the line; the rules are unchanged.
- Tests: 15 more app test files take their new names (sync, operations and integrations): `h-gtasks` → `google-tasks`,
  `h-speech` → `speech-offline`, `k-backup` → `server-backup-drill`, `k-interrupt` → `sync-interrupted`, `k-upgrade` →
  `upgrade-paths`, `k-diag` → `diagnostics`, `k-a11y` → `a11y-audit`, `n-ha` and `n-ha-failover` → `sync-failover`,
  `o-cluster` → `cluster-move`, `qa-nextcloud` → `nextcloud`, `qb-workspace` → `workspace-connections`, `d-ai` →
  `ai-switch`. Ids are unchanged. Clean code audit A11 step 3.
- Tests: 15 more app test files take their new names (notes, the editor and lazy groups): `appflowy-ai` → `ai-writer`,
  `appflowy-db` → `database-views`, `appflowy-editor` → `block-editor`, `appflowy-pages` → `page-tree`, `d-calendar` →
  `calendar-lazy`, `d-collab` → `restricted-projects`, `d-notes` → `notes-lazy`, `d-plugins` → `plugins-switch`,
  `e-lazy` → `lazy-groups`, `e-sec` → `lazy-features-security`, `zk-more` → `slip-box-extras`, `wave11-search` →
  `search-citations`, `wave12-notes` → `csl-citations`. Ids are unchanged. Clean code audit A11 step 3.
- Tests: 12 more app test files take their new names: `bugs` → `benchmark-regressions`, `plane-home` →
  `home-analytics`, `plane-import` → `tracker-importers`, `r15` → `p2p-admin-key`, `r16` → `roster-unknown-op`,
  `r19-files` → `files-safety`, `redteam-depth` → `deep-nesting`, `things-of` → `planning`, `w13-dates` →
  `calendar-display-dates`, `w13-ics` → `ics-recurrence`, `w13-import` → `outlook-tasks-import`, `wave7-lunar` →
  `lunar-calendar`. Ids are unchanged. Clean code audit A11 step 3.
- Tests: the last 11 app test files of the rename map take their new names: `w13-native` → `native-shell`,
  `wave10-data.test` → `sync-block-merge.test`, `wave11-notes.test` → `note-text.test`, `wave11-sec` →
  `render-safety`, `wave12-core` → `live-upload-switch`, `ws1-gaps` → `task-list-polish`, `ws4-spaces` →
  `spaces-people`. CONTRACT-1 now counts a test file named in the archived old contract that has been renamed as an old
  name, like a pre-restructure script name. Ids are unchanged. Clean code audit A11 step 3.
- Tests: PBG-03 waits for the `billing.resume` audit entry instead of reading the log as soon as the billing state
  shows the subscription renewing. The server writes the entry after that state, so a fast read could miss it; it failed
  once this way on Node 26 in CI. The server is unchanged.
- Tests: the first 20 server test files take their new names (high availability, the cluster and operations):
  `n-ha`, `n-ha-fence`, `n-ha-model`, `n-ha-witness` → `ha`, `ha-fence`, `ha-model`, `ha-witness`; `o-cluster*` →
  `cluster*`; `o-drain` → `drain`, `o-healthcheck` → `healthcheck`, `o-metrics` → `metrics`, `o-monitoring` →
  `metrics-alerts`, `o-node-metrics` → `node-metrics`, `o-obs` → `observability`, `o-wire` →
  `cluster-metrics-wiring`. Their helpers follow: `n-ha-helpers` → `ha-helpers`, `o-cluster-helpers` →
  `cluster-helpers`, `o-cluster-slow-final` → `cluster-slow-final`, `o-helpers` → `exposition-helpers`. The chaos tier
  of `scripts/test-all.js` picks `ha.test.js` and `ha-*.test.js` (a plain `ha*` would take `handlers.test.js` too).
  Ids are unchanged. Clean code audit A11 step 4.
- Tests: 21 more server test files take their new names (hosted accounts, abuse controls, billing and the status page):
  `p-abuse*` → `abuse*`, `p-accounts*` → `accounts*`, `p-admin-console` → `admin-consoles`, `p-billing` → `billing`,
  `p-billing-cluster` → `billing-cluster`, `p-billing-gaps` → `billing-seats-tax`, `p-billing-limits` →
  `billing-limits`, `p-saas-cluster` → `hosted-cluster`, `p-status` → `status-page`, `p-status-uptime` →
  `status-page-uptime`. Their helpers follow: `p-accounts-helpers`, `p-billing-helpers` and `p-edge-helpers` →
  `accounts-helpers`, `billing-helpers` and `edge-helpers`. Ids are unchanged. Clean code audit A11 step 4.
- Tests: the last 27 server test files of the rename map take their new names: `e-sec` →
  `lazy-features-security`, `g-cli` → `cli-completion`, `h-speech-models` → `speech-models`, `k-pairrate` →
  `pairing-rate-limits`, `l-admin` → `admin-second-factor`, `l-audit` → `audit-log`, `l-oidc` → `admin-oidc`,
  `m-webauthn` → `admin-webauthn`, `qa-nextcloud` → `nextcloud`, `qb-oidc` → `admin-oidc-providers`, `qb-workspace` →
  `workspace-connections`, `qc-omniproject` → `omniproject`, `qd-api` → `public-api`, `qd-api-openapi` →
  `public-api-openapi`, `qd-gov-oidc` → `gov-oidc`, `qd-notify` → `gov-notify`, `w10-hello` → `event-stream-hello`,
  `w12-sources` → `issue-sources-more`, `w13-api` → `rest-concurrency`, `w13-imap` → `imap-capture`,
  `w13-mail-charset` → `mail-charset`, `w4-auth` → `auth-hardening`, `wave6-data` → `fetch-ics`, `wave9-pages` →
  `pages-collection`, `wave10-data` → `event-stream-blobs`, `wave10-sources` → `issue-providers`, `ws2-templates` →
  `source-templates`. The app suites still called `qc-omniproject` and `wave9-pages` keep their names. Ids are
  unchanged. Clean code audit A11 step 4.
- Server: the four vendored app files that kept an old name take their source's: `vendor/tw-export.js` →
  `vendor/taskwarrior.js`, `integrations-extra.js` → `sources.js`, `wave5-big.js` → `issue-sources.js`,
  `wave12-sources.js` → `issue-sources-more.js`. `server/scripts/vendor.js` deletes the old files, and
  `js/integrations/sources-cal.js` no longer tries the old name when it loads `sources.js` in Node. `npm run gen:check`
  now also reports a file in `server/vendor` that `vendor.js` no longer writes (it only compared the files it writes).
  Test GEN-05. Clean code audit A11 step 5.
- Server: `server/src/w10-int.js` is now `server/src/push-hooks.js`, and its factory `createW10Int` is
  `createPushHooks`: Web Push reminders and action links, outgoing, incoming and before-write hooks, Slack and the
  plug-in download. Behaviour, routes and the state files (`w10i.json`, `_w10i.key`) are unchanged; the file's header
  now names what loads it and its tests. Clean code audit A11 step 6.
- Tests: encryption at rest when another tab changes it. Turning it on in one tab freezes a second open tab, and the
  second tab's later edits reach no storage. Turning it off reloads an unlocked third tab, which opens the plain library
  whole. Test AR5-14 (`app/test/atrest.smoke.js`). Clean code audit A7 step 4.
- Projects: the New project dialog no longer takes the cursor back to the name field when you have already moved to
  another field. The dialog focused its first field again a moment after it opened, so text typed quickly into the
  identifier could land in the name. `app/test/ui-project.smoke.js` checks it, and now waits for the app to be ready
  instead of a fixed half second.
- App: the HTML of Settings → Data → More importers and Export formats moved from `js/io/import-ui.js` to
  `js/io/import-settings.js`, which loads with the Settings page (the "settingspage" Lazy group) instead of at start-up.
  The sections, their buttons and the import code are unchanged. Start-up code falls by 7,465 B; the limit stays, so
  the room goes to the descriptive global names of clean code audit A11 step 7.
- App: the importer globals have descriptive names, `ImportFormats` (was `IOX`, `js/io/importers-more.js`) and
  `ImportUI` (was `IOXUI`, `js/io/import-ui.js`). The old names stay as read-only aliases in the new
  `js/core/legacy-globals.js`, the last start-up script, so tests and saved snippets that use them keep working; app
  code, the server's vendored copies and the tooling use only the new names. Tests LG-01 to LG-03
  (`app/test/legacy-globals.test.js`). Clean code audit A11 step 7.
- App: the notes globals have descriptive names: `PagesStore` (was `W9P`), `NoteTemplates` (`W11N`), `WikiLinks`
  (`W11NCore`), `Search` (`W11S`), `SearchQuery` (`W11Query`), `Citations` (`W11Bib`), `ZettelTools` (`W12N`) and `Csl`
  (`W12Csl`); `DocsR2` and `DXR`, already aliases of `DocsViews`, move to `js/core/legacy-globals.js` with the others.
  The modules' Node exports take the new names too. Clean code audit A11 step 7.
- App: `RenderPerf` (was `W11P`, `js/core/render-perf.js`), and the sandbox checks read `Sandbox.active` instead of
  `window.W5B_SANDBOX`, which was set at the same moment and never cleared apart from it. Both old names are aliases in
  `js/core/legacy-globals.js`. Clean code audit A11 step 7.
- App: `Lunar` (was `W7Lunar`, `js/calendar/lunar.js`) and `Languages` (was `I18nX`, `js/i18n/languages.js`), with
  the old names as aliases. Clean code audit A11 step 7.
- App: `TwTimers` (was `TW2`), `TwTimersUI` (was `TW2UI`) and `LiveUploadSwitch` (was `W12C`), with the old names as
  aliases. Clean code audit A11 step 7.
- App and server: `Sources` (was `GX`, `js/integrations/sources.js`, which the server vendors), `SourcesUI` (was
  `GXUI`) and `IssueSourcesMore` (was `W12S`), with the old names as aliases in the app. The server's own variables for
  the vendored module take the new name too; behaviour and routes are unchanged. Clean code audit A11 step 7.
- App: `LinkTitles` (was `W13C`, `js/tasks/link-titles.js`) and `ProjectTools` (was `W13B`, set by
  `js/projects/project-tools.js` when it loads), with the old names as aliases. Clean code audit A11 step 7.
- App: `InlineRename` (was `W13A`, `js/tasks/interact.js`) and `InlineRenameParts` (was `W13AX`,
  `js/tasks/inline-rename.js`), with the old names as aliases. Clean code audit A11 step 7.
- App: `ServerFeatures` (was `W10D`), the namespace that the blob store, live push and date-only reminders fill, with
  the old name as an alias. Clean code audit A11 step 7.
- App: `js/core/render-fixes.js` is now `js/core/render-while-focused.js`, named for what it does. Clean code audit A11
  step 8.
- App: `js/tasks/tracking-extras.js` is now `js/tasks/break-pictures.js` (the pictures a break reminder shows). Clean
  code audit A11 step 8.
- App: `js/tasks/super-productivity-extras.js` is split by what it does: `js/tasks/task-key-actions.js` (the rebindable
  task keys), `js/tasks/break-and-done-sounds.js` (the break sound and message, the rising completion chime) and
  `js/projects/project-complete.js` (what happens to open tasks when a project is completed, and its summary). Same
  slot and order. Clean code audit A11 step 8.
- App: `js/tasks/things-extras.js` is split by what it does: `js/tasks/magic-plus.js`, `js/tasks/when-typed.js`,
  `js/settings/things-evening-keys.js`, `js/projects/project-from-task.js` and `js/settings/adding-and-planning.js`. Same
  slot and order. Clean code audit A11 step 8.
- App: `js/tasks/todoist-ticktick-extras.js` is split into fifteen files, one per feature: the smart lists
  (`js/views/smart-lists.js`, which still creates `TTX` and the "ttpages" group), filter lists, list toolbar tools, the
  calendar Year view, sidebar drops, quick add hints, countdowns, the habit calendar, focus statistics, Pomodoro
  options, rescheduling, completion and My Day, dates in words, special repeats and the Settings section. Its lazy
  pages file is now `js/views/smart-list-pages.js`. Same slot and order; the type errors that moved with the code are
  fixed (the type baseline stays at 846). Clean code audit A11 step 8.
- App: `js/tasks/sp-vikunja-extras.js` is split into twenty files, one per feature: moving tasks by hand
  (`js/tasks/move-by-hand.js`, which creates `spvChecklist`), the add bar, short syntax on edit, repeat options, Markdown
  checklists, the estimate roll-up, reminder switches, Worklog time per tag, the bookmarklet, filter autocomplete,
  Kanban filter buckets, Gantt keys, palette scopes, the skip link, duplicating a project with its sub-projects, the
  Trash notice, the Upcoming greeting, notification history, hiding a project from the sidebar and their Settings
  sections. Its lazy pages file is now `js/tasks/spv-pages.js` (the "spvpages" group). Same slot and order; the seven
  type errors that moved with the code are fixed, so the type baseline falls from 846 to 839. Clean code audit A11
  step 8.
- App: less start-up code. Seven file-local names nothing read are gone, and 305 style rules (22.6 KB) that only lazily
  drawn markup uses moved from 27 start-up files into the 25 lazy files that draw that markup (a rule moved only when
  each of its selectors names a class used by that one lazy file and by no start-up code, with no rule elsewhere that
  could change the cascade). `test/notes-split.test.js` gives its page-like context an `addStyle`. Start-up code
  weight: 2,914,109 B to 2,891,381 B. Clean code audit "Start-up minimum", steps 1 and 2.
- App: 24 Settings sections no longer load at start-up. Their HTML, and the handlers only they use, moved into 23 small
  Lazy groups (`js/integrations/automation-settings.js`, `js/io/backups-settings.js`, `js/io/recovery-settings.js` and
  the `*-section.js` files) that load when Settings first draws the section or one of its buttons is used; the
  handlers stay callable through `Lazy.act` stubs. The new `Lazy.ctx(id)` (app/CONTRACT.md "Lazy groups") hands a
  start-up file's own names to its group's file. Tests that read a moved section's HTML or call a moved handler
  directly now load the group or await the stub (XO-49, XO-54, XO-69, W11X-S12, IO-S01), W10D-01 waits for the
  moved sections, and DN-02 waits for the
  code-block buttons, which arrive after the editor group's first decoration. Start-up code weight: 2,891,381 B to
  2,845,799 B; the baseline is lowered to it (limit 2,853,288 B) and the type baseline falls from 839 to 837. Clean
  code audit "Start-up minimum", step 3.
- App: eleven more Settings sections load when Settings first draws them: Templates and daily notes, Taskwarrior,
  Editor, Adding and planning, Overdue and due soon, Adding tasks, Logbook, Sandbox, Date format, Forecast tag and
  Things keys (one `*-section.js` Lazy group each). Start-up code weight: 2,845,799 B to 2,837,816 B; the baseline is lowered to
  it and the type baseline falls from 837 to 836. Clean code audit "Start-up minimum", step 3.
- App: Duplicate (a page's More dialog) now copies the page's sub-pages too, at every level and in order, leaving out
  those in the Trash; it copied the page alone although its description said otherwise. Test: WKT-01.
- App: every page can be edited as Markdown source (More → Edit as Markdown source); slip-box notes keep their Source
  button. Test: WKT-02.
- App: version history compares the selected version with any other version (Compared with another version), can show
  the blocks as Markdown, and steps through the changes with Previous change / Next change. Test: WKT-03.
- App: Move to Trash on a page with sub-pages first lists them and asks; a page without sub-pages goes at once as before.
  Test: WKT-04.
- App: watch a page, or a page and its sub-pages (More → Watch); edits to it that arrive by sync go to Notifications, one
  unread entry per page, naming who edited it. The watch list is kept per device. Test: WKT-05.
- App: in version history a version can be kept (the retention rules then leave it; the store's size limit still
  applies) or deleted by hand (pressed twice; also removed from the page's synced history). The newest version on this
  device stays. Test: WKT-06.
- App: All docs has a Not linked switch listing the orphan pages: no parent page, no link from a page or task, in no folder
  or collection. Test: WKT-07.
- App: a page's Info names who edited it last, lists the pages and tasks linking to it (each opens on a click) and the
  pages it embeds. Test: WKT-08.
- App: a double click on a picture in a page opens it large with its caption; Previous / Next or the arrow keys step
  through the page's pictures. Test: WKT-09.
- Fix: Settings → E-mail to Trellis kept the first press of Turn off on the button, so a redraw of Settings between the
  two presses (a lazily loaded section arriving) lost it and the second press only asked again; the state is now kept
  with the section. Settings → General's "Change the default" link (from Convert to project) waits for the lazily loaded
  Adding and planning section before focusing its setting. Both came with moving Settings sections out of start-up.
  Tests: bench-features.smoke.js, wave7-ui.smoke.js W7U-11.
- App: Pages → Import takes OpenDocument text (.odt): headings, paragraphs, bulleted and numbered lists, tables, bold /
  italic / underline / strike-through, links, line breaks and pictures; notes are left out. Test: WKT-10.
- App: a page can have a template for its new sub-pages (More → Template for new sub-pages…); Add sub-page, a new page
  under it and the Sub-page slash command start from that template, its variables filled in. Duplicate keeps the setting.
  Test: WKT-11.
- App: a page's More → Check web links… lists the page's web addresses and, on Check now, asks each whether it answers
  (from the browser, without cookies; no answer at all is reported, an error page still counts as an answer). Loaded on
  first use. Test: WKT-12.
- App: hidden pages. More → Hide from lists takes a page and its sub-pages out of the sidebar tree, the Pages index,
  search and All docs; links, favourites and Recent still open it. "Show hidden pages" on the Pages index (kept on this
  device) brings them back. Test: WKT-13.
- App: page status. More → Page status… marks a page Draft, In progress or Ready; a chip under the title shows it (click
  it to change) and All docs can filter by it. Test: WKT-14.
- App: velocity. The Cycles page shows, for each scope with two or more finished cycles, what each of the last eight
  completed (estimate points when there are any, else tasks) and the average of the last three. Test: IG-01.
- App: copy a git branch name. In the task panel, beside an item's key, a button copies a branch name made of the key and
  the title (`web-12-fix-the-login-page`); a pull request from that branch is linked to the item. Test: IG-02.
- App: cycles on a schedule. "Create cycles on a schedule" on the Cycles page keeps upcoming workspace cycles ready:
  choose the length in weeks, the weekday they start on, how many to keep ahead and the free days between them. Made
  cycles are ordinary cycles. Off by default. Test: IG-03.
- App: milestones. Project settings has a Milestones section (name, date, progress, delete); a task of a project with
  milestones gets a Milestone field in its panel; the Gantt and the Timeline draw each dated milestone as a diamond on
  the project's row, red when its date passed with work left. New fields `project.milestones` and `task.milestoneId`.
  Test: IG-04.
- App: scope changes on a cycle. A task that joins a running cycle after its first day now counts from that day: the
  burndown draws the scope as a third line and its ideal line starts from the scope at the start. A Scope card under the
  chart says how many tasks were planned, added later, removed, completed, open and carried over. Read from each
  task's history, so past cycles show it too. Test: IG-05.
- App: item keys as links. A key like WEB-12 typed in a task's notes or in a comment is drawn as a link that opens that
  item, and the item's panel gains a "Mentioned in" list of the tasks that name it. Keys of no item, keys inside code
  or links, and items in Trash stay plain text. Nothing new is stored. Test: IG-06.
- App: dependency-driven dates. A task that follows another (precedes / blocking) may start the day after it ends, plus
  optional lag days set in the new Dependencies section of the task panel. A follower that starts too soon is flagged
  there (with "Move after it") and on its Gantt arrow. The Gantt's new "Move the tasks that follow too" switch (off by
  default) makes a move push each follower that would be in conflict by just enough, down the chain. New setting
  `depShift` and relation field `lag`. Test: IG-07.
- App: capacity hint. A current or upcoming cycle says what is planned beside what the finished cycles of its scope
  completed on average, and marks a plan more than a tenth above that. Test: IG-08.
- App: unblocked notices. When a task that blocked others is completed (here, or by a change that arrives by sync), each
  task it frees gets a "No longer blocked" entry in Notifications that opens it. A task another open task still blocks
  waits for that one. Test: IG-09.
- App: merge tasks. "Merge into…" in the task menu: the task you pick takes the other's notes, checklist, comments, files,
  tags, tracked time and relations (subtasks included) and any date or priority it lacks; the merged task goes to Trash
  as a duplicate of it, and Undo restores both. Test: IG-10.
- App: time in state. The task panel gets a "Time in each state" section once a task has changed state: how long it sat in
  each (from its activity history), its lead time (created to done) and, in a project with workflow states, its cycle
  time (first Started state to done). Test: IG-11.
- App: cumulative flow diagram. Analytics gets a card with the tasks in each state group (Backlog, Unstarted, Started,
  Completed) at the end of each of the last 14, 30 or 90 days, as stacked bands, rebuilt from the activity history. It
  follows the page's Project filter. Test: IG-12.
- Fix: "Merge into…" chosen before any task panel had been opened threw "html is not defined"; an import no longer files
  "No longer blocked" notices, and editing an already completed blocker no longer files its notices again (that also made
  a 5000-task re-import five times slower). Tests: IG-10, IG-09, TWBIG-03.
- App: approvals. "Ask for approval" in the task menu marks a task as waiting; its panel then offers Approve, Send back
  and Reject with an optional note, and keeps every step with who made it and when (new task field `approval`). Asking
  again starts a new round; a pending request can be withdrawn. Test: IG-13.
- App: workload. Analytics gets a Workload card: each assignee's open, dated work per week (work due earlier, this week
  and the next three) in estimated hours, points or tasks. In hours, a week above the capacity (new setting
  `workloadHours`, 40 at first) is marked. Test: IG-14.
- App: similar tasks while adding one. As you type in the quick-add field, up to three open tasks whose titles share words
  with it are listed under the field; choosing one opens it. Test: IG-15.
- App: an assignee and a due date on a checklist step. Each step in the task panel has a button that opens a dialog for
  both; the button then shows them and is marked when the step is overdue. Promoting the step to a task, or turning the
  task into a project, carries them over. New step fields `who` and `due`. Tests: IG-16, IGU-11.
- App: replies on a task's comments. Each comment has a Reply button; replies are drawn under their comment, indented,
  oldest first. Threads are one level deep, and a reply outlives the comment it answers. New comment field `re`.
  Tests: IG-17, IGU-12.
- App: form logic. In a project's Form view, a question can be shown only when an earlier answer matches: the form
  editor has a Logic block, and a question whose rule is not met is hidden and not sent. New view field `form.rules`.
  Tests: IG-19, IGU-13.
- Server (standby replication): a file written while the change feed's safety-net scan was listing the data folder
  could be reported to the standby as deleted (the scan took "known but not in the list" as removed), so the standby
  removed a file the primary has until the next scan, a minute later, reported it again. The scan now looks at the
  file itself before it reports a delete. This was also why the feed test failed in CI now and then. Test:
  server/test/ha.test.js "a file written while a scan is listing the folder is not reported as deleted" (fails
  without the fix).
- App: send a page by e-mail. More → "Send by e-mail" opens your own mail program (a `mailto:` link; Trellis sends
  nothing) with the page's title as the subject and its text as the message. A page with a public link starts with
  the link. A long page is cut at a line end to what a mail link can carry (1,800 encoded characters), ends with "…"
  and a toast says so. New file `app/js/notes/page-mail.js` in the Lazy group "editor" (`AFP.mail`); strings
  `pmail.*` in the 30 catalogues. Tests: WKT-19 (4 checks).
- App: language versions of a page. More → "Language versions…" sets the language of a page and adds versions in other
  languages: each is a page of its own (made as a sub-page with the original's title and text, to translate), linked
  to the original. A page and its versions show a row of language buttons under the title, the open one marked and
  the reader's interface language underlined; the title and text carry the page's language (`lang`), so a screen
  reader uses the right voice. Unlink makes a version an ordinary page again. New page fields `lang` and `langOf`.
  New file `app/js/notes/page-langs.js` in the Lazy group "editor" (`AFP.langs`); strings `lgv.*` in the 30
  catalogues. Tests: WKT-18 (6 checks).
- App: the sandbox has sample pages too. Opening or resetting the sandbox adds three pages in the interface language:
  kitchen notes with a table and a checklist, a newsletter draft with headings, and a sub-page of ideas the draft
  links to. Like the sample tasks they stay in memory and are never saved or synced. Tests: WKT-17.
- App: version history shows a page line by line. The new view "Line by line" lists each line of the selected version
  with the day and the device (or the version's name) of the version that first had it, worked out by matching the
  lines of each kept version with the next. Versions kept only on the sync server are not counted. Tests: WKT-16.
- App: a tag cloud in All docs. The switch "Tag cloud" in the filter bar shows every tag of the workspace's docs, larger
  the more docs carry it (five sizes, by the logarithm of the count), with the count beside it; a tag opens its page.
  Tests: WKT-15.
- App: page tables can merge and split cells. The table toolbar has Merge right, Merge down and Split. A merged cell
  is the top left cell of its block with `<!-- span:2x1 -->` (columns x rows, up to 9 each) at the start of its text;
  the cells it covers stay in the Markdown table, empty, with `<!-- span:0x0 -->`, so other Markdown readers still see
  a table. The texts of merged cells are joined in the first cell. A row or column added inside a merged cell makes it
  larger, a deleted one smaller; rows cannot be moved or sorted while a cell spans rows, nor columns moved while one
  spans columns. A header cell cannot be merged with a body cell. Published pages draw the merged cells; other
  exports show the covered cells as empty cells. Tests: IG-69, IGU-57.
- App: the property type Button. Every row of a table shows a button that does one thing to its task; the property
  manager chooses what: mark done, due today, start today, assign to me, duplicate or open. The property holds no
  value, and the button does nothing in a shared space a member can only view. Tests: IG-68.
- App: a project's Gantt has a zoom of its own: Day, Week or Month (30, 12 or 4 px per day), kept on the view. In Week
  the header names the first day of each week, in Month only the months. Dragging bars, the baseline and slack marks,
  linking by dragging and the saved image all follow the zoom. Tests: IG-67.
- App: suggested edits. Page → More → "Suggest edits" opens the page's text in an editor of its own; what is changed
  there is kept beside the page as a proposal (a new page field, `sugg`) and the page stays as it is. A chip under
  the title ("Suggested edits: n") opens the review: the page's lines with each proposed change in place, removed
  words struck through and added words marked, with Accept and Reject on each and Accept all / Reject all. If the
  page was edited after the proposal was made, the proposal is carried over to the new text and the changes that no
  longer fit are left out and counted. Not for locked pages, slip-box notes or whiteboards. Tests: IG-66, IGU-56.
- App: PDF pages and highlights. The page of a PDF file has a section "Pages and highlights": type a page number to
  show the PDF at that page, copy a link to the page (`[[file:<id>#page=<n>|name, p. n]]`; in a page or a note its
  chip opens the PDF at that page), and keep highlights: passages pasted from the PDF with their page number, listed
  by page, each jumping to its page (a new field `marks` on the file's record, so they sync). The app shows PDFs in
  the browser's own viewer, so a highlight is a quoted passage beside it, not a mark on the page. Tests: IG-65, IGU-55.
- App: news posts. The slash command "News" adds a news block to a page: its sub-pages as posts, newest first,
  each with its date, its title and the start of its text (ten at first, then "Show all"), and "New post", which
  makes a sub-page dated today. A post shows "Posted" with its date under its title, where the date can be changed
  (a new page field, `postAt`; a sub-page without one counts from the day it was made). The line is `[[news]]` or
  `[[news:<page id>]]`, so a home page can show another page's news. Published pages and exports leave the block
  out. Tests: IG-64, IGU-54.
- App, fix: on a holiday, today's number in the month calendar was holiday red on the accent circle, too faint to read
  (the a11y audit failed on 25 December). Today's number keeps the accent circle's own ink; other holidays stay red.
  Tests: W6U-05b.
- App, fix: a whiteboard opened in the moment its code was still loading stayed empty until the page was drawn again.
  The page drew the board's slot (the first files of the group had run) but nothing mounted the board when the load
  ended. The start-up part now mounts it then. This made IG-57 fail now and then. Tests: EDG-91.
- App: graph time-lapse. The graph (the slip box's and the graph of every object) has a "Time-lapse" button: the
  nodes appear in the order they were made, one after another at an even pace, each link once both its ends are
  there. The bar under the graph has Play / Pause, a slider to move through time by hand, the date reached and the
  count, and Close (Esc). The layout does not change and nothing is stored; with "reduce motion" set it opens paused.
  Tests: IG-63, IGU-53.
- App: bookmark a heading or any block of a page. The block menu has "Bookmark" / "Remove bookmark". "Bookmarks" in
  Page More and the command palette lists every bookmark by group and page: a click opens the page at the block and
  flashes it; each bookmark can be put in a group (type a name or pick one in use) or removed. Bookmarks are kept on
  their page (a new field, `bmarks`, synced with it); the page's text is not changed. A bookmark follows its block
  when other text changes; if the block itself is rewritten, opening the bookmark says so. Test: IG-62.
- Server, control node: a leader killed while it was renewing its file lock left the lock's mutex folder behind, and
  the other replicas waited until that folder was 10 s old before one could take over, whatever the lock's lifetime
  was. The mutex now counts as stale after the lock's lifetime (`TRELLIS_CONTROL_LOCK_TTL_MS`; at most 10 s, at least
  1 s), so the default (15 s) behaves as before and a shorter lifetime is honoured. This made the hand-over test
  O-CT-03 fail now and then. Test: O-CT-01b.
- App: unlinked mentions, merge and random page on ordinary pages (they were slip-box only). Under a page, "Unlinked
  mentions" lists the pages that name it (its title or an alias, whole words) without linking, with the words around
  the mention; "Link" turns the first mention into a link and can be undone. Page More → "Merge into…" adds the
  page's text to the end of another page under a heading, moves its sub-pages there, points every link to it (in
  pages and task notes) at the other page and puts it in the Trash. "Open a random page" is in Page More and the
  command palette. Tests: IG-61, IGU-52.
- App: fold any heading or list in a page. The block menu of a heading has "Fold": everything below it, up to the
  next heading of the same or a higher level, is hidden and the heading shows "⋯" (click it to open). A list with
  sub-items folds the same way. Page More has "Fold all" and "Unfold all". Folds are a view on this device: the
  page's text is not changed and nothing syncs; a fold opens by itself when the caret lands inside it. Tests: IG-60,
  IGU-51.
- App: move one block to another page from its own menu. The block menu (the grip beside a block) has "Move to…":
  pick a page or a task by name and the block leaves this page and is added at the end of the other's text. Until
  now this needed the block selected first (Esc) and the selection bar. Test: IG-59.
- App: reading time. A page of 100 words or more shows under its title how long it takes to read ("3 min read"): 200
  words a minute, the words counted as the word count does. The count line of an editor (task notes) ends with the
  same figure. `AFE.readMinutes(markdown)`, `AFP.readTime(page)`. Test: IG-58.
- App: whiteboards as JSON Canvas files (the open `.canvas` format), both ways. A board's Export menu has "Board as
  JSON Canvas": shapes, texts, sticky notes and notes become text nodes, cards of pages become file nodes, frames
  become groups, a mind map becomes its outline, attached connectors become edges; pen strokes, pictures and free
  connectors have no form there and are counted in a notice. Pages → Import takes a `.canvas` file as a new
  whiteboard page; every element is checked by the board model and nothing is fetched. Tests: IG-57, IGU-50.
- App: a button block on a page. Slash → "Button" adds a button; "Edit" sets its label and what one click does: make
  a sub-page from a template and open it, add a task to a project and open it, or set this page's status. A button
  whose template or project is gone says so. Published pages and exports leave buttons out. Markdown form:
  `[[button:<kind>|<target>|<label>]]`. Tests: IG-56, IGU-49.
- Fix: the slide presenter's check for a page that starts with its own title used a pattern that could backtrack on a
  long run of spaces (the regex lint in CI refused it); it now anchors on the first visible character. Test: IG-55.
- App: present a page as slides. Page More → "Present" shows the page over the whole window, one slide at a time: a
  new slide starts at each rule and at each top heading, the first slide carries the page's title. Arrow keys, Space,
  Page Up and Down, Home and End move; F switches full screen; Esc leaves. Nothing is saved, and no other shortcut of
  the app runs under the slides. Tests: IG-55, IGU-48.
- Fix: the grey status chip and a table's header column were drawn on the page's own colour, so neither stood out:
  their style named a theme colour that does not exist (`--surface2` for `--surface-2`). Tests: IG-51, IG-53 (each
  now compares the drawn colour with the theme's).
- App: import notes from Evernote, Google Keep and Confluence. Settings → Data has an "Evernote, Google Keep, Confluence"
  button, and Pages → Import takes the same files. An Evernote `.enex` file becomes a page named after the file with a
  page per note (text, to-dos, pictures, tags, the date and the source link; encrypted text becomes a notice). The
  Keep folder of a Google Takeout archive becomes pages under "Google Keep" (text, lists as to-dos, links, pictures,
  labels as tags; archived notes are archived, trashed ones skipped). The HTML export of a Confluence space becomes
  its page tree, with links between its pages kept as page links. Written from the public format descriptions and
  tested with made-up files: other attachments, Confluence comments and its XML export are not read. Tests: IG-54,
  IGU-47.
- App: page tables gain four toolbar buttons: a header column, numbered rows, a cell colour (the editor's nine
  colours) and "sort the rows by this column" (numbers by value, text in the user's language; a second press sorts
  the other way; the header row stays on top). The first two are options in the table's extras line
  (`<!-- trellis:table opts=hcol,num -->`), the colour is a comment at the start of the cell (`<!-- bg:yellow -->`):
  other Markdown tools show neither. Published pages draw the header column and the numbering; exports keep the
  column widths beside the new options. `AFE.tableTools` lets lazy code add table toolbar buttons. Merging cells is
  still open. Tests: IG-53, IGU-46.
- App: archive a page. Page More → "Archive" takes a page and the pages below it out of the sidebar, the Pages
  list, search and link suggestions, without moving them to the Trash: they are kept, links to them still open them
  (with an "Archived · Restore" chip), and "Archived pages…" lists them and puts them back where they were. New page
  fields `archivedAt` and `archivedWith`. Tests: IG-52, IGU-45.
- App: a coloured status chip inside text and a decision block. `/status` puts a small coloured label in the line
  (click it to change its text and colour); `/decision` adds a decision that is open, decided or dropped, with the
  day; Page More → "Decisions…" lists the decisions of a page and its sub-pages, or of every page. Both are plain
  text in the Markdown (`@status(colour|text)`, `[[decision:state|date|text]]`). A published page shows a status as
  highlighted text. The editor gained an inline registry (`AFE.registerInline`) for this. Tests: IG-51, IGU-44.
- App: three more search terms for notes and pages. `under:Handbook` keeps the page with that title and the pages
  below it (or the pages in a folder with that name); `line:"budget approved"` wants every word on one line and
  `section:"budget approved"` in one section under a heading. They combine with the other terms and can be negated;
  the search syntax help lists them. Tests: IG-50, IGU-43.
- App: a saved version of a page can be given a name and a note saying what changed (Version history). The list shows
  both; a named version is kept and the next edit starts a new one. The name stays on this device. Tests: IG-49.
- App: hovering a link to a page (or moving keyboard focus to it) shows a small card with where the page sits, its
  title and the start of its text. Until now only the slip box had this, and only with Zettelkasten mode on.
  Tests: IG-48, IGU-42.
- App: a page can be marked as verified. More → "Verify this page…" records who checked it and until which day; the
  page header shows "Verified by … until …" and, from the day after, asks for a new review. Tests: IG-47, IGU-41.
- App and server: publish a page with its sub-pages. The Share dialog of a page that has sub-pages offers "With
  sub-pages": one public page with a contents list, each page under its title. Hidden sub-pages (and what is under
  them), trashed pages and pages of another workspace or space are never included, and the server's check that a
  personal token cannot publish a shared space's page covers the new reference too. Tests: IG-46, IGU-40, R10-03.
- App: comments pinned to a point on an image attachment. Each image attached to a task has a comments button in
  the task panel: click a point on the picture, write a comment, and it shows as a numbered pin with the comment
  listed underneath. The comments are kept on the attachment and sync with the task. Tests: IG-45, IGU-39.
- App: filter and search queries over a task's history. `was:state=Review` finds tasks that were in a state (or had
  an assignee, a priority, a tag…) at some time; `changed:due` finds tasks whose due date was changed;
  `changed:state>2026-12-01` and `changed:priority>7d` limit it to after a day or to the last days (`<` for
  before). Answered from each task's own change log. Tests: IG-44, IGU-38.
- App: response-time targets. Project settings gain "Response targets": the hours a task of each priority may stay
  open, counted from when it was created. An open task counts down in its panel and turns to the warning colour once
  late; rows show a chip for tasks that are late or nearly out of time; a completed task says whether it met the
  target. Tests: IG-43, IGU-37.
- App: custom priority levels. Settings → Priorities → Style gains "Your own levels": choose 2 to 5 levels and name
  each one; the names show wherever a priority does. Stored priorities do not change. Test: IG-42b.
- App: different states per work item type. In a project with workflow states and work item types, project settings
  gain "States per type": untick a state a type never uses, and a task of that type can no longer be moved there
  (the task panel greys it out). Tests: IG-42, IGU-36.
- App: project details and projects that wait for other projects. Project settings gain Lead, Health and Priority
  and "Starts after these projects" (a link that would close a loop is not offered). The Projects page has a Table
  switch that lists these fields, and the Timeline draws a line between the two projects' bars, in the warning
  colour when a project starts before the one it waits for ends. Tests: IG-41, IGU-35.
- App: import a ClickUp CSV export (Settings → Import). Each list becomes a project and each status a section;
  dates, priorities, tags, the first assignee, estimates and subtasks come across, and importing the same file
  again updates the same tasks. Tests: IG-40, CU-01, CU-02.
- App: three more property types for a project's tables: Rating (1 to 5, shown as stars), Progress bar (0 to 100)
  and Auto-number (read-only: the task's number in its project). Tests: IG-39, IGU-34.
- App: actions on one board column. A column's menu can sort the column once (by due date, priority or title),
  move all its cards to another column, and archive all its cards after a confirmation; the header shows the
  column's estimate-point total. Tests: IG-38, IGU-33.
- App and server: commits that name an item key are linked to the task. Checking a project's GitHub or GitLab
  repository also reads its newest commits (at most 100); a commit whose message names a key such as WEB-12 is
  recorded on that task and shown on its panel. `POST /v1/integrations/prs` takes `commits: true` and then also
  answers `commits`. Tests: IG-37, IGU-32, PLB-92b, PRS-01.
- App: a completed task shows whether it met its due date. Its panel says "Completed on time" or "Completed late"
  with the number of days after the due date. Tests: IG-36, IGU-31.
- App: tag groups where a task takes one tag of the group. A tag's details dialog has a switch for it; the group's
  tags are those nested under the tag. Giving a task another tag of the group takes the earlier one off.
  Tests: IG-35, IGU-30.
- App: one task in several projects. The task panel has an Also in row: add or remove other projects the task is
  shown in. It is the same task everywhere, appears in every view of each listed project with a chip naming its home
  project, and each project's progress counts only its own tasks. Tests: IG-34, IGU-29.
- App: votes on tasks. The task panel has a Vote button with the count (press again to take the vote back); a
  project's views can be sorted by Votes, tasks without votes last. Tests: IG-33, IGU-28.
- App: a project's default assignee, and assign me when I start a task. Two choices in a project's settings: new
  tasks with nobody assigned get the default assignee; an unassigned task that you move into a started state is
  assigned to you. A task that already has an assignee is never changed. Tests: IG-32, IGU-27.
- App: quote a comment and saved replies. Every comment in the task panel has a Quote button that opens its thread's
  reply field with the comment as quoted lines. The reply field can keep a reply to use again (up to 20), insert one
  from a list and remove one. Tests: IG-31, IGU-26.
- App: backlog and cycle planning on one screen. A cycle's page has a Plan this cycle button: the backlog and the
  cycle side by side, each with a running total of tasks and points, the cycle's beside what recent cycles completed.
  A task moves across by its arrow button or by dragging; the backlog can be searched. Tests: IG-30, IGU-25.
- App: subscribe to a saved filter. Its page has a Notify me choice: when a task enters the view, a daily summary, or
  both. Notices go to the Notifications inbox and open the view; they are sent while the app is open.
  Tests: IG-29, IGU-24.
- App: billable time. A project can carry an hourly rate, with a default rate and a currency for everything else; a
  task is billable by its project's default or by its own Billable choice in the drawer. The Worklog page starts with
  a weekly Timesheet: tasks by days with the hours to edit, totals, the billable amount and a CSV export.
  Tests: IG-28, IGU-23.
- App: rule builder. A project can keep rules in its settings: when a task is created, changes state, has a field
  changed, reaches its due date, or once a day; if up to two conditions hold; then move it to a state, set its
  priority, assignee or due date, add a tag or a comment, or create a task. Rules run in the app on the device that
  made the change (a change that arrives by sync fires nothing), chain at most three deep, obey the project's workflow
  rules and leave an entry in the task's activity. Tests: IG-27, IGU-22.
- App: measurable targets on initiatives. An initiative can carry a target: a number or an amount of money (from a
  start value to a target value), yes / no, or linked work (the done share of its projects' and epics' tasks). Its
  page has a Target block with a progress bar and the current value; the Initiatives page shows the progress on each
  card. Tests: IG-26, IGU-21.
- App: Gantt handling. On a project's Gantt each bar has a small handle after its end: drag it onto another bar and
  the first task precedes the second (with undo). The toolbar gains Save as image (the Gantt as an SVG file) and
  Print (the Gantt alone, full width; the browser's print dialog offers PDF). Zoom on a project's Gantt is not part
  of this change. Tests: IG-25, IGU-20.
- App: critical path and slack on the Gantt. A project's Gantt has a Critical path tick box: when on, the tasks
  whose delay would move the project's last day are outlined, and every other dated task has a dashed line as long
  as the days it could slip. Worked out from precedes / blocking links and their lag. Tests: IG-24, IGU-19.
- App: baselines on the Gantt. A project's Gantt has Set baseline: it keeps each dated task's planned start and
  end. The Gantt then draws the planned dates as a thin strip under each bar and, next to a bar whose end moved, the
  difference in days; the toolbar says how many open tasks end later or earlier. Update and Clear, with undo.
  Tests: IG-23, IGU-18.
- App: workflow rules. A project with workflow states can say which state may follow which, and which states need
  a comment to move into (project settings, Workflow rules). A refused move shows a message and changes nothing; the
  task panel greys out the refused states; a move that needs a comment opens a small dialog first. Moves by sync and
  completing a task by its checkbox are not checked. `Plane.setTaskState` asks the new `Plane.stateGuard` before a
  move. Tests: IG-22, IGU-17.
- App: releases. A module's page has a Release block: mark the module as released (today's date, with undo) and
  open release notes written from its tasks: finished tasks under their work item type, open ones under "Not
  finished". The notes can be changed in the dialog and copied. Tests: IG-21, IGU-16.
- App: formula property. A new property type whose value is worked out from other fields of the same task:
  `{Property name}`, numbers, text, `+ - * / %`, `&`, comparisons, `and` / `or` / `not` and a few functions (if, round,
  min, max, sum, days, today and others). The property manager has a Formulas block with each formula and its error.
  The formula is read by its own small parser; nothing is run as code. Tests: IG-20, IGU-14, IGU-15.
- Fix: the task menu's lazy items ("Add to agenda…", "Merge into…", "Ask for approval") keep one order. They come from
  two Lazy groups that load side by side, so their order followed whichever finished first (and the XO-16 pin failed now
  and then). Each now carries a position (`at`) and sorts the list after its push. Test: IG-18.
- Tests: `app/test/industry-gaps.test.js` runs the logic of the industry-gap features in Node (time in state, cumulative
  flow, workload, similar tasks, approvals, merging, dependency dates, unblocked notices), so the unit coverage counts
  them. Ids IGU-01 to IGU-10.
- Docs: `docs/benchmarks/GAPS-INDUSTRY.md` lists what Jira, Linear, GitHub Issues and Projects, Asana, Trello, ClickUp,
  monday.com, Microsoft Planner, Confluence, Notion and Obsidian document that Trellis lacks (67 rows, from public
  documentation only), with an order of work.
- Docs: `docs/benchmarks/GAPS-XWIKI.md` compares page features with XWiki's public user documentation and sets the order
  the missing ones are built in.
- Server: a device pairing request can be denied only while it waits (claimed, committed, nonce, revealed or
  approved). A deny during completion or a second deny is refused with `pair_state`, like every other step out of
  turn; it used to be accepted in any state. Test PRF-04. Clean code audit D2.
- Tests: PA-18 checks why each refused passkey sign-in was refused, from the audit log. Its wrong-origin request
  reused a challenge the sign-in before it had spent, so it was refused for the challenge and never reached the origin
  check; it now has a fresh one. New cases: a reused, a made-up and a registration challenge, and an unknown user
  handle. Clean code audit D1.
- Docs: `docs/CLEAN-CODE-AUDIT-2026-12.md` is the plan for the clean code audit items still open (A7, A11, A15 with
  CORE-12 and FEB-15, EXT-13, EXT-15, EXT-17 step 2, EXT-18, TOOL-04, TOOL-05 step 2, TOOL-09, TOOL-10, TST-01 and
  TST-11), redone from the code at `70b0ce6` because the first report was kept outside the repository and lost. It
  lists five defects found on the way (a passkey test that never reaches its origin check, an unguarded pairing deny,
  control characters in mail read over IMAP, no TLS floor for SMTP, and a Stripe client outside safe-fetch) and the
  steps for each item. Listed in `docs/README.md`.
- Docs: `docs/SECURITY-MODEL.md` opens with a "Finding a topic" table (clean code audit TOOL-05, step 1). The document
  grew in build order, so one topic (sign-in, outgoing requests, sharing, plug-ins, the native shells) is spread over the
  design sections and the later review sections; the table lists every section for each topic. Sections keep their
  titles and numbers, so the references to them in tests and other documents still hold. `scripts/doc-anchors.test.js`
  checks that every link to a heading in the document, and every link into it from another Markdown file, resolves.
- App: menus have named slots (clean code audit FEA-07, step 2). The project page's ⋯ menu runs `Pipes "menu:project"`
  and the task menu runs `Pipes "menu:task"` while they draw, so the Theme and Cover items and "Complete as of an earlier
  time…" are part of the menu instead of being patched in after every click and render (and a mutation observer on the
  task menu that no longer added anything is gone). `Interact.openMenu` takes what opened the menu as a fifth argument.
  Fixed: the "Complete project?" step of the project menu showed the Theme and Cover items; "Complete as of an earlier
  time…" now has the focus when its menu opens, instead of the item below it. Start-up code fell by 1,445 B.
  menu.smoke.js MENU-06 and MENU-07 cover both slots and both fixes. The HT-76 fixture (the projects page before the
  html tag) runs the same slot, so that check still compares only the html tag change.
- App: one floating-menu helper, `Menu` (js/core/ui-helpers.js), opens and closes the task menu, the project menu and
  the quick-add date and project popup (clean code audit FEA-07, step 1). It keeps one menu open at a time, focuses
  the first item, moves with the arrow keys (wrapping), closes on Escape, Tab, a press or wheel outside it or a resize,
  and returns the focus to where the menu came from. The checklist step menu and the whiteboard menu use its arrow-key
  step. Each menu's own pointer, wheel, resize and key listeners are gone; start-up code fell by 595 B. Fixed: Escape
  in the project menu left the focus on the page instead of the sidebar project, because it looked for the project
  row rather than its focusable link. The quick-add popup now takes the focus when it opens and gives it back to its
  button on Escape, and its button closes it again. menu.smoke.js covers the helper (MENU-01 to 03) and the app's
  menus (MENU-04 for the project menu's focus, MENU-05 for the quick-add popup).
- App: the rest of the app's drags use `dragDrop` too (clean code audit FEA-06, step 2): the project pages (sections,
  list rows, kanban cards, the projects list and dropping a project on an area or another project), the sidebar's
  project rows, the board view's columns and the database views (column headers, board cards and calendar chips). The
  sidebar's "hold to nest" timer moved from js/projects/sidebar-nest-hover.js into the sidebar drag it changes, so one
  call decides before, after, wait or nest. The helper gained what they needed: a target chosen by a function of the
  drag, a mark that places its own classes, and `end(key, dropped)` at every dragend. database.js no longer forwards
  eight drag listeners to the lazy database code; the lazy code registers its drags when it loads. Start-up code fell by
  4,812 B. drag-drop.smoke.js has a fifth case for the new options; the smokes of each drag pass unchanged.
- App: one drag-and-drop helper, `dragDrop` (js/core/ui-helpers.js), replaces four copies of the same five document
  listeners (dragstart, dragover, dragleave, drop, dragend). The planner's day columns, the tag and perspective reorder,
  the sidebar's area reorder and the objects kanban now pass it the source and target selectors, the hover class and
  what a drop does; it sets the drag data, clears the hover marks, keeps `S.dragging` and resets its state. Small
  differences that went away: every one of them now clears its hover mark when the pointer leaves a target or the drop
  lands, and a kanban card dropped off the columns no longer leaves its drag pending until dragend. Start-up code fell
  by 1,279 B. Clean code audit FEA-06, step 1 (the project rows in the sidebar, the board columns and the database
  views still have their own listeners); drag-drop.smoke.js covers the helper, the users' own smokes cover each drag.
- App: the quick-add parser (js/core/parse-quickadd.js) is easier to follow. Each of the six token styles (trellis,
  mindwtr, vikunja, todoist, superprod, ticktick) is one documented function in a table instead of a branch of an
  if / else chain. The section lookup, the reminders and the chips moved out of parse() into resolveSection,
  remindersOf and chipsOf, which take only what they read. parse() is 482 lines instead of 557, and the file has 7
  fewer type errors. Fixed on the way: the Mindwtr /due:, /start: and /review: tokens used their own copy of the
  date reader that /planned: uses, without its handling of a trailing comma, so "Call /due:friday, then" warned
  "Couldn't read the due date"; they now share the reader. Start-up code fell by 32 B. Clean code audit CORE-04
  steps 2, 3 and 5; parse.test.js covers the comma case, parse-golden.test.js shows no other result changed.
- App: the Settings page (js/settings/settings-page.js: each category's frame, the built-in sections and their
  select, number and time controls, the theme, sidebar and About sections) builds its markup with the `html` tag;
  33 of its 35 `esc()` calls are gone. The two left escape labels handed to Flows' swc, which writes them as they
  are. A section is still a string, since the targeted redraw compares sections as text. HT-94 compares every
  category, a section of another file's with a hostile title and each state of About's update check.
- App: the other database views (js/projects/database-ui.js, last part: the board with swimlanes, gallery, feed,
  form, chart and calendar) build their markup with the `html` tag; the file's last 133 `esc()` calls are gone. Each
  view and a card still return strings. The feed's avatar initial is now escaped after it is upper-cased, so a `<`
  or `&` reads `&lt;` / `&amp;` rather than `&LT;` / `&AMP;` (the same text in the page). HT-93 compares 25 pieces
  of markup before and after, every view kind in its states.
- App: the database grid (js/projects/database-ui.js, second part: the table view, its inline editors, column picker,
  groups and calculations) builds its markup with the `html` tag; 81 more of the file's `esc()` calls are gone (133
  left, in the other views). A row is still a string for W11P.win's windows. Fixed on the way, before it shipped:
  the html tag joins an array with nothing, so a list value in a text field (a grid cell, or the property editor
  from the first part) would have read "ab"; it reads "a,b" again. HT-92 compares 50 pieces of markup before and
  after, among them the inline editor of 41 columns; HT-91 now also checks a text property holding a list.
- App: database properties (js/projects/database-ui.js, first part: every property type's editor, the drawer's
  Properties section, the relation search, the cell dialog and the property manager) build their markup with the
  `html` tag; 153 of the file's 367 `esc()` calls are gone, and the views (grid, board, gallery, feed, form, chart,
  calendar) follow. AFDB.editorHTML and the drawer section still return strings. It loads in the database Lazy group,
  so no loader changed. HT-91 compares 63 pieces of markup before and after, for a project with a property of every
  type and an extension type.
- App: the whiteboard's Templates dialog and list (js/whiteboard/edgeless-templates.js) and its top bar, tool bar, zoom
  bar, inspector controls and menus (js/whiteboard/edgeless-inspector.js) build their markup with the `html` tag; all 21
  and 26 of their `esc()` calls are gone. R.btn, R.swatches and R.selectBox still return strings, because the other
  whiteboard files add them to their own markup. Both load in the whiteboard Lazy group, so no loader changed;
  test/edgeless-split.test.js now runs js/core/html-tag.js first, as the group does. HT-89 and HT-90 compare 24 pieces
  of markup each before and after, on a board holding the four built-in templates.
- App: the Nearby page and the place editor (js/projects/places.js) build their markup with the `html` tag; 21 of its 30
  `esc()` calls are gone, and the 9 left escape text for emptyHTML and groupHTML, which take markup. It loads in the
  places Lazy group, so no loader changed. HT-88 compares 13 pieces of markup before and after, with a stand-in
  geolocation for each state of the page.
- App: the calendar page (js/calendar/calendar-page.js: the month, week, day and schedule grids, the toolbar, capacity,
  Flow my day and the Plan panel) builds its markup with the `html` tag; all 44 of its `esc()` calls are gone. It loads
  in the calendar Lazy group, so no loader changed; like the task drawer its code runs at the top level and takes the tag
  with `var`. HT-87 compares 13 pieces of markup before and after, the year mode included, with the clock held so the
  current-time line and the flow stay put. The toolbar still reads "Previous undefined" in a mode without a unit, which
  the year mode replaces with its own labels (the tag would have dropped the word, and the year labels with it).
- App: js/tasks/drawer-ui.js takes the `html` tag with `var`, not `const`. Its code runs at the top level, so the names
  are globals, and the next such file to take the tag with `const` (js/calendar/calendar-page.js is next) would not have
  loaded once the drawer had. HT-86 (html-tag.test.js) fails on a top-level `const` or `let` of `html`, `raw`, `rawOf` or
  `icH`, and shows the second declaration failing.
- App: the task drawer (js/tasks/drawer-ui.js) and its Link a task dialog build their markup with the `html` tag; all
  151 of its `esc()` calls are gone. It loads in the drawer Lazy group, so no loader changed. HT-85 compares 25 pieces of
  markup before and after, a Jira-linked task included. Fixed: a relation of an unknown kind showed its kind unescaped;
  it is now text.
- App: the Jira, Linear and Asana import wizard (js/plane/importers.js) builds its markup with the `html` tag; all 32 of
  its `esc()` calls are gone. It loads in the planeimport Lazy group, so no loader changed. HT-84 compares the wizard for
  10 exports before and after.
- App: js/tasks/time-tracking-ui.js (Finish day and Finish week, the Worklog and its export, Settings → Time tracking,
  breaks and timers) builds its markup with the `html` tag; all 53 of its `esc()` calls are gone. It loads in the
  timetracking Lazy group, so no loader changed. HT-83 compares 14 pieces of markup before and after.
- App: js/integrations/jira-omni.js (the task drawer's Jira and OpenProject sections, the Jira page, Settings →
  Integrations and the import dialogs) builds its markup with the `html` tag; all 108 of its `esc()` calls are gone. It
  loads in the connectors Lazy group, so no loader changed. HT-82 compares 29 pieces of markup before and after, with a
  stand-in for the claude.ai connector so the parts that need one are drawn too.
- App: the page of a day (js/objects/objects-dates.js) and the global graph's settings bar (js/objects/objects-graph.js)
  build their markup with the `html` tag, which finishes the lazily loaded objects UI: only the start-up file js/objects/objects.js still escapes by hand. HT-81 compares 9 pieces of markup before and after.
- App: js/objects/objects-views.js (every object view kind, view settings and filter rows, queries, collections and the
  Library objects tab) builds its markup with the `html` tag; all 137 of its `esc()` calls are gone. It loads after
  objects-ui.js, so no loader changed. HT-80 compares 26 pieces of markup before and after.
- App: js/objects/objects-ui.js (the property editors and panel, the featured lines, the objects dialogs, the Library and
  the type pages) builds its markup with the `html` tag; all 297 of its `esc()` calls are gone. OM.ui() in js/objects/objects.js
  fetches js/core/html-tag.js first, as it already did for js/objects/files.js; that costs 39 B of start-up code, inside
  the existing limit (24 B of headroom left). HT-79 compares 78 pieces of markup before and after.
- App: the dashboards and the Your work page in js/plane/dashboards.js build their markup with the `html` tag; all 20
  `esc()` calls are gone. The file is fetched on first use, so its loader fetches js/core/html-tag.js first, and the
  html-tag unit test (HT-34) now checks `lzJS()` loads as well as `lzSrc()` and `loadJs()`. HT-78 compares the markup
  before and after; it loads the old copy with its one top-level declaration rewritten, since the page already has it.
- App: the AI writer, the picture dialog, the AI Settings section, the AI fields, AI chat, the search overview and meeting
  notes in js/ai/ai-writer.js build their markup with the `html` tag: 157 of its 158 `esc()` calls are gone. The one left
  is the plain-text fallback of the citation renderer. HT-77 compares the markup before and after.
- App: the views, project, area and saved filter dialogs in js/projects/project-pages-ui.js build their markup with the
  `html` tag, which finishes the file: 214 of its 223 `esc()` calls are gone. The 9 left escape labels and attributes
  for helpers that take markup (mi(), listOpen(), listHTML()). HT-76 covers them.
- App: the board (columns, cards, the column menu, sections as columns) and table views in
  js/projects/project-pages-ui.js build their markup with the `html` tag; 167 of the file's 223 `esc()` calls are now
  gone (its dialogs come next). HT-76 covers them.
- App: the Projects page (its filters, area groups and rows), the project and saved filter page headers and the list
  view (sections, sort menu, references) in js/projects/project-pages-ui.js build their markup with the `html` tag; 114
  of the file's 223 `esc()` calls gone (the board, table and dialogs come next). New test HT-76.
- App: the page and task page bodies, their blocks, linked views and month calendar, and every page dialog (More, Move,
  Turn into, the page picker, Linked view, Icon, Cover, Reposition, Import) in js/notes/pages-view.js build their markup
  with the `html` tag; 191 of its 193 `esc()` calls gone (the two left build the [[ mention chips as text). Registered
  head and page extras, More items, cover credits and linked views still go in as markup. New test HT-75.
- App: the code block bar's line number, wrap and preview buttons (js/notes/docs-code-blocks.js) build their markup with
  the `html` tag; all 4 `esc()` calls gone. New test HT-74.
- App: the calendar's holiday, lunar date and week number marks and their Settings sections (js/calendar/holidays.js,
  js/calendar/week-numbers.js) build their markup with the `html` tag; all 13 `esc()` calls gone. New test HT-73.
- App: the task panel's Suggestions box (js/ai/copilot.js) builds its markup with the `html` tag; all 8 `esc()` calls
  gone. New test HT-72.
- App: Settings → Citation styles (js/notes/citation-styles.js) builds its markup with the `html` tag; all 11 `esc()`
  calls gone. New test HT-71.
- App: the Gantt view and the Timeline (js/projects/project-gantt.js) build their markup with the `html` tag; 50 of
  their 51 `esc()` calls gone (the undated list's label stays escaped: `listHTML` takes markup). New test HT-70.
- App: the Forecast and the Projects outline (js/tasks/planning-pages.js) build their markup with the `html` tag; 28 of
  their 34 `esc()` calls gone (the six group titles stay escaped: `groupHTML` takes markup). New test HT-69.
- App: the Impact and energy charts, the Summary page and the worklog and Finish day buttons (js/views/reports.js)
  build their markup with the `html` tag; all 37 `esc()` calls gone. New test HT-68.
- App: the user shortcuts section (js/taskwarrior/shortcuts.js) builds its markup with the `html` tag; all 31 `esc()`
  calls gone. This also fixes a slot number from synced settings going into the section's attributes unescaped: a
  number with markup could add elements to the Settings page. New test HT-67 (with a regression check for the slot number).
- App: the History, Trash and Progress pages (js/views/views-pages.js) build their markup with the `html` tag; 29 of
  their 30 `esc()` calls gone (a History group's label stays escaped: `groupHTML` takes markup). New test HT-66.
- App: the Ramble dialog and its quick-add button (js/ai/ramble.js) build their markup with the `html` tag; the dialog's
  parts are a list instead of a string added to in steps. 21 `esc()` calls gone. New test HT-65.
- App: the Activity page (js/projects/activity-log-ui.js) builds its markup with the `html` tag; 19 of its 21 `esc()`
  calls gone (the empty state's two stay: `emptyHTML` takes markup). New test HT-64.
- App: the [[ link picker and the Aliases row of notes (js/notes/wikilinks.js) build their markup with the `html` tag;
  14 `esc()` calls gone. New test HT-63.
- App: the Obsidian vault section in Settings (js/integrations/obsidian-watch.js) builds its markup with the `html` tag;
  14 `esc()` calls gone. New test HT-62.
- App: the account field of Add a source and each issue source's title, project and label fields
  (js/integrations/tracker-sources.js) build their markup with the `html` tag; 12 `esc()` calls gone. New test HT-61.
- App: the Slack section in Settings (js/integrations/slack.js) builds its markup with the `html` tag; 13 `esc()` calls
  gone. New test HT-60.
- App: the e-mail reminders section in Settings (js/tasks/email-reminders-ui.js) builds its markup with the `html` tag;
  16 `esc()` calls gone. New test HT-59.
- App: the Voice capture section and Ramble's keep-the-recording switch (js/ai/voice-capture.js) build their markup with
  the `html` tag; 17 `esc()` calls gone. New test HT-58.
- App: the plug-ins section in Settings (js/integrations/plugin-runner.js) builds its markup with the `html` tag; 17
  `esc()` calls gone. New test HT-57.
- App: the peek dialog, the linked-doc view switch, page info and a journal page's activity (js/notes/docs-views.js)
  build their markup with the `html` tag; 17 `esc()` calls gone. New test HT-56.
- App: the Google Tasks sync section in Settings (js/integrations/google-tasks-ui.js) builds its markup with the `html`
  tag; 18 `esc()` calls gone. New test HT-55.
- App: Mind Sweep and Paste a list (js/review/mind-sweep.js) build their markup with the `html` tag; 19 `esc()` calls
  gone. New test HT-54.
- App: the two-way calendar sync section in Settings (js/calendar/two-way-sync.js) builds its markup with the
  `html` tag; 17 `esc()` calls gone. New test HT-53.
- App: the calendar subscriptions section in Settings (js/calendar/subscriptions-ui.js) builds its markup with the
  `html` tag; 15 `esc()` calls gone. New test HT-52.
- App: the Recurring tasks page and the notification history dialog (js/tasks/sp-vikunja-pages.js) build their markup
  with the `html` tag; 23 `esc()` calls gone. New test HT-51.
- App: the filter builder in the saved filter dialog and Manage views (js/views/filter-builder.js) builds its markup with
  the `html` tag; 25 `esc()` calls gone. New test HT-50.
- App: the page history dialog (js/notes/docs-history-ui.js: the version list, each version's block diff, the
  comparison with now) builds its markup with the `html` tag; 26 `esc()` calls gone. The rendered Markdown of a version
  (the editor's renderer, then DOMPurify) goes in as raw(). New test HT-49.
- App: the plug-in commands section, the plug-in task menu entries and the plug-in catalogue
  (js/integrations/plugin-commands.js) build their markup with the `html` tag; 26 `esc()` calls gone. New test HT-48.
- App: Settings → External calendars (feed colours, categories, Show in Areas) and the project's Link calendar event
  picker (js/calendar/external-calendars-ui.js) build their markup with the `html` tag; 28 `esc()` calls gone. New test
  HT-47.
- App: the page comment panel (js/notes/docs-comments-ui.js: the Open and Resolved tabs, threads, replies, the edit box,
  the draft) and the floating Comment button build their markup with the `html` tag; 35 of 36 `esc()` calls gone (the
  comment text formatter still escapes before it adds links and mentions). A no-op page lookup in the panel is gone. New
  test HT-46.
- App: the AI chat's saved chats, answer actions and Add to page dialog, and the AI builder's switch, start button and
  extra context options (js/ai/chat.js) build their markup with the `html` tag; 37 `esc()` calls gone. New test HT-45.
- App: the Microsoft 365 and Google Workspace section (js/integrations/workspace.js: the connect forms, the connected
  accounts and their features, the Teams and Google Chat forms) and the Link a cloud file dialog build their markup with
  the `html` tag; 37 `esc()` calls gone. New test HT-44.
- App: the plug-in packages section (js/integrations/plugin-packages.js: install from a ZIP or an address, the package
  review with its permissions, SHA-256, warnings and code, the installed packages and the curated catalogue) builds its
  markup with the `html` tag; 38 `esc()` calls gone. New test HT-43.
- App: the hosted Account section (js/sync/account.js: sign in, create an account, forgot passphrase, the signed-in
  view with devices, passkeys, organisations and billing) and its dialogs (passphrase steps, Add a passkey, the e-mail
  link dialogs, the organisation dialog) build their markup with the `html` tag; 100 `esc()` calls gone. New test
  HT-42 runs over HTTP with an in-page stand-in for the account server; html-tag.smoke.js now loads a fixture from the
  page's own origin, so tests can run over HTTP.
- App: the Nextcloud and CalDAV section (js/integrations/nextcloud.js: accounts with their calendars, events, backups
  and Deck, the Talk and Matrix forms, the openDesk / La Suite checklist) and its file picker build their markup with
  the `html` tag; 97 `esc()` calls gone. New test HT-41.
- App: the Habits and Boards pages (js/tasks/time-tracking-pages.js: counter cards with their sparklines, the boards
  list, a board's panels, the board editor and the note dialog) build their markup with the `html` tag; 41 `esc()`
  calls gone. Fixed on the way: a counter's unit (stored in settings, which sync) went into the Habits page unescaped;
  it is now text. New tests HT-39 (same markup as before) and HT-40 (the unit is escaped; fails on the old file).
- App: the OmniProject section (js/integrations/omniproject.js: connect form, status, catalogue, notifications and
  webhook) builds its markup with the `html` tag; 43 `esc()` calls gone. New test HT-38.
- App: the Settings → Data dialogs (js/review/flows-data.js: the export copy box, restore, the import plans and their
  results, import errors and the CSV column mapper) build their markup with the `html` tag; 43 `esc()` calls gone. New
  test HT-37 reaches every dialog through its real handler.
- App: the plug-in dialogs and the shared plug-ins section (js/integrations/plugins-api.js: alert, confirm, prompt and
  form dialogs; each shared plug-in with its approval state, line diff, code and fingerprint) build their markup with
  the `html` tag; 54 `esc()` calls gone. New test HT-36 covers every approval state and field type.
- App: the page AI tools (js/notes/docs-ai-ui.js: the "AI is not available" dialogs, the mind map menu, the thinking and
  answer dialogs, the slides deck and the chat panel) build their markup with the `html` tag; 48 `esc()` calls gone (the
  Markdown fallback inside `safe()` stays). Sanitised answers, rendered slides and the context options other files add
  go in through `raw()`. New test HT-35.
- App: the Taskwarrior report and timer pages now load through their Lazy group (`Lazy.load("taskwarrior")`) instead
  of fetching js/taskwarrior/reports-ui.js and timers-and-stats-ui.js on their own, so the `html` tag is loaded before
  them; fetched alone, a page that uses the tag stayed at "Loading…". New unit check HT-34 (html-tag.test.js) fails when a
  file that uses the tag is fetched without it.
- App: the Taskwarrior timers and statistics pages (js/taskwarrior/timers-and-stats-ui.js: Active timers with today's
  intervals, the statistics, the properties report and the interval dialog) build their markup with the `html` tag;
  50 `esc()` calls gone, including the hand-escaped labels of logged intervals. New test HT-33.
- App: the Taskwarrior reports (js/taskwarrior/reports-ui.js: the Report view and its options, History and burndown
  with their charts and table) build their markup with the `html` tag; 52 `esc()` calls gone. New test HT-32.
- App: the Todoist / TickTick pages (js/tasks/todoist-ticktick-pages.js: the Countdowns page, the habit calendar, the
  focus note and Reschedule overdue dialogs) build their markup with the `html` tag; 45 `esc()` calls gone (the titles
  handed to the start-up `groupHTML` / `emptyHTML` helpers stay escaped, as those helpers take escaped text). New test
  HT-31.
- App: the import preview (js/io/import-preview.js: the preview with its counts, field mapping, warnings and first
  tasks, the Obsidian options, the progress chip and the progress, result, cancelled and error dialogs) builds its markup
  with the `html` tag; 56 `esc()` calls gone. New test HT-30 renders it from a hostile plan matched against tasks imported
  before and requires the same markup as before.
- App: citations (js/notes/citations.js: the citation chips, the References section under a page, the hover card, the @
  list in the editor and the bibliography page) build their markup with the `html` tag; 53 `esc()` calls gone (the
  text splice around the chips keeps its own). Formatted entries from js/notes/citations-core.js pass as `raw`. New test
  HT-29.
- App: the slip-box note tools (js/notes/zettel-note-tools.js: the note head's ID, link, word goal and source buttons,
  the sidebar outline and local graph, the ID and word goal dialogs, ```query results, source mode and the #tag list)
  build their markup with the `html` tag; 56 `esc()` calls gone (the footnote splice keeps its own). New test HT-28.
- App: the template gallery (js/tasks/template-gallery-categories.js: the gallery on the Templates page and in its
  dialog, its search and categories, the preview and the Use dialog) builds its markup with the `html` tag; 59 `esc()`
  calls gone. New test HT-27 renders it with hostile template names, sections, tasks and steps before and after the
  change and requires the same markup; the test puts back the gallery's base list before the old copy loads.
- App: the slip-box extras (js/notes/zettel-more-ui.js: the table and card views, the keyword register, writing
  statistics, the ID and folder settings, CSS snippets, note properties, the note tools and their dialogs) build their
  markup with the `html` tag; 183 `esc()` calls gone (the whiteboard card's string splice keeps its own). New test HT-26
  in app/test/html-tag.smoke.js compares all of them with the file as it was before, over hostile names.
- App: the slip-box views (js/notes/zettel-views.js: every slip-box tab, a note's head and panel, the hover preview and
  the slip-box dialogs) build their markup with the `html` tag; 180 `esc()` calls gone. New test HT-25 in app/test/html-tag.smoke.js
  compares all of them with the file as it was before, over hostile names.
- App: organising docs (js/notes/docs-org-ui.js: All docs, tag, collection and folder pages, the Add docs picker and the
  organising dialogs) builds its markup with the `html` tag; 132 `esc()` calls gone. New test HT-24 in
  app/test/html-tag.smoke.js compares every view, grouping and dialog with the file as it was before, over hostile names.
- App: Agendas (js/review/agendas.js: the Agendas list, agenda pages, the Minutes panel and its review, the templates page, the
  Finish, Save as template and Add to agenda dialogs, the drawer additions and the People page button) builds its markup
  with the `html` tag; 73 `esc()` calls gone. New test HT-23 in app/test/html-tag.smoke.js compares every one of them with
  the file as it was before, over hostile names.
- App: Publish to the web (js/notes/docs-publish-ui.js: the Share dialog, the share chooser and Settings → Published to
  the web) builds its markup with the `html` tag; 63 `esc()` calls gone. New test HT-22 in app/test/html-tag.smoke.js
  draws every dialog state and the published list with hostile titles and addresses and compares them with the file as
  it was before.
- App: Clarify (js/review/clarify.js: every step, Quick mode, an incubated item and the inbox zero screen) builds its
  markup with the `html` tag; 86 `esc()` calls gone. New test HT-21 in app/test/html-tag.smoke.js walks every step with
  hostile names and compares it with the file as it was before. The html tag gains `rawOf(f)`, which wraps a shared markup
  helper (an icon, a button) so its result is kept as markup; Clarify and the review wizards use it.
- App: the weekly and daily review wizards and the review overview (js/review/review-wizard.js) build their markup with
  the `html` tag; 90 `esc()` calls gone. New test HT-20 in app/test/html-tag.smoke.js renders every step, the finished
  screens and each overview filter with hostile names and compares them with the file as it was before.
- App: the Devices section and its dialogs (js/sync/devices-ui.js: the device list, tokens not tied to a device, the
  removal and activity notices, the Remove dialog and both pairing dialogs) build their markup with the `html` tag; 132
  `esc()` calls gone. New test HT-19 in app/test/html-tag.smoke.js renders every state with hostile names and compares
  it with the file as it was before.
- App: the Lazy loader (js/core/ui-lazy.js) loads the `html` tag (js/core/html-tag.js) before any group's files, so
  every lazily loaded group can build markup with it at no further start-up cost. The two Plane groups no longer list
  the tag themselves: 7 B less start-up code than before (headroom 63 B). New test LZ-11 in app/test/lazy.smoke.js.
- App: the Plane pages (js/plane/plane-pages.js: project settings, the cycle, module, analytics and stickies pages and
  their dialogs; js/plane/types-pages.js: work item types, epics, initiatives) build their markup with the `html` tag;
  216 `esc()` calls gone, and ids and colours that were interpolated without escaping are now escaped too. The
  tag is the first file of the "planepages" Lazy group (+22 B of start-up code for the file list, inside the limit).
  app/test/html-tag.smoke.js HT-17 and HT-18 render both files and their pre-change copies over the same hostile data
  and require the same markup.
- App: the Plane Home page (js/plane/home-ui.js: custom analytics, the Home page and its built-in widgets;
  js/plane/home-widgets.js: dashboards and the Add a widget bar) builds its markup with the `html` tag; 66 `esc()` calls
  gone. The tag was already the first file of that Lazy group, so start-up is unchanged. New test
  app/test/html-tag.smoke.js (HT-15, HT-16) renders both files and their pre-change copies in the page over the same
  hostile data and requires the same markup.
- App: the AI builder's context pickers (js/ai/ai-context.js: an attachment, a collection, the whole workspace) and
  whiteboard dialogs (js/ai/ai-canvas.js: Brainstorm, Make it real, Touch up) build their markup with the `html` tag;
  41 `esc()` calls gone. Make it real's cleaned page is now named `doc` inside the function, so it no longer hides the
  tag. html-tag.test HT-13 and HT-14 run the old files (test fixtures) and the new ones side by side with hostile text,
  an encrypted space and empty selections, and require the same HTML and the same page in the preview frame.
- App: the AI builder (js/ai/ai-build.js) builds its review list, review dialog and Starter space dialog with the
  `html` tag, so its 22 `esc()` calls are gone; js/ai/chat.js and js/ai/ai-writer.js load the tag before it (lazy code
  only, no start-up cost). html-tag.test HT-11 and HT-12 run the old file (a test fixture) and the new one side by
  side over every plan state, the Starter result, waiting and error states, with hostile text, and require the same
  HTML. Also covered by the ai-build smoke.
- App: js/objects/files.js builds all its markup with the `html` tag (js/core/html-tag.js): the Files library, a
  file's page, the delete dialog and the previews. Values are escaped by default, so its 30 hand-written `esc()` calls
  are gone; icons and object chips are marked safe with `raw()`. js/objects/objects.js loads the tag first, through
  `lzSrc`, so it runs once even when the Home page group loaded it already (+39 B of start-up code, inside the headroom).
  The markup is unchanged: html-tag.test HT-07 to HT-10 run the old file (kept as a test fixture) and the new one side
  by side with hostile names, tags and ids and require the same HTML. Also covered by files and objects smokes.
- App: js/core/core.js (836 lines) is five start-up files, in load order: core.js (the small helpers, `esc`, ids and
  dates), core-state.js (default settings, `S`, `aiGate`, `CAP`, `RenderPass`), core-persist.js (saving, the storage
  key, save errors, the sandbox and migrations), core-tasks.js (creating, saving and completing tasks, the activity
  history) and core-projects.js (projects, the complete and sweep hooks, undo, toasts). Every global keeps its name and
  meaning. The split costs 52 B of start-up code (one `"use strict"` per file), inside the existing headroom; the bundled
  page still makes 35 start-up requests and the PWA still precaches 47 files.
- Apps: js/platform/platform.js (1,279 lines, native and PWA builds only) is four files, in load order:
  platform-pure.js (`TrellisPlatformPure`: the helpers unit-tested in Node, from version compare to ICS parsing),
  platform-ics.js (calendar feeds), platform-ai.js (the bring-your-own AI key) and platform.js, which spreads the pure
  helpers onto `TrellisPlatform` and calls the other two once with its runtime. `TrellisPlatform` keeps every name.
  Sync, capture and the Settings section stay together in platform.js: they share the provider state and the Google
  sign-in, which no other script should reach. The builds inject the four files (scripts/build-web.js
  `PLATFORM_FILES`), and the web build and the artifact still ship none of them. Covered by platform, d-integrations,
  inbound, inbound-coverage, link-preview-net, wave10-ai, l-atrest and redteam-client, and the build tests.
- App: the quick-add parser and filter compiler (js/core/parse.js, 2,426 lines) are three start-up files, in load
  order: js/core/parse-dates.js (`ParseCore`: the date grammar, repeat rules and the helpers both parsers use),
  js/core/parse-quickadd.js (`QuickAdd`) and js/core/parse.js (`Filter`, and the Node export `{QuickAdd, Filter}` as
  before). Both global names stay, both parsers stay synchronous, the server vendors the three files, and the bundled
  page still makes 35 start-up requests. The 1,193 B the split costs are paid for by the tidy-up below, so the start-up
  limit did not move. Covered by parse-golden (1,680 results unchanged), parse, Taskwarrior, dates, i18n and
  startup-split tests, the parser fuzz target, the server suite and the quick-add and search smoke suites.
- App: start-up files that load after js/core/ui-helpers.js call `LX` and `LXP` directly instead of keeping a
  `typeof LX`-guarded copy (13 helpers and inline guards), the ones that load after js/i18n/i18n.js read `I18n` without a
  `typeof` guard, and js/spaces/p2p.js and spaces.js use `isPlainObj` from js/core/core.js. The guards could never be
  false in the page. Start-up code is 1,287 B smaller; the limit stays where it was, so the room is kept for the
  parse.js split. Typeof guards 1,432 → 1,410, duplicate functions 148 → 145. Covered by the start-up, arch and dups
  ratchets and the smoke suites of the touched pages.
- App: the UI shell is nine start-up files in js/core/ in place of one (`ui-base.js`, 1,038 lines): `ui-base.js` keeps
  the registries, `Hooks`, `Pipes` and `Layers` (and its own script tag, which the SECURITY claim depends on), then
  `ui-lazy.js`, `ui-helpers.js`, `ui-render.js` (render loop and app-lock bootstrap), `ui-sidebar.js`, `ui-rows.js`,
  `ui-quickadd.js`, `ui-filters.js` and `ui-views.js`. The code runs in the same order (only the filter bar's
  definitions now come before the list views), no global name changes, and the bundled page still makes 35 start-up
  requests. The render loop draws the alerts through a new `RENDER_PARTS` registry that js/tasks/reminders.js fills, in
  place of a `typeof renderAlerts` guard that would have cut a start-up bundle. Clean code audit CORE-03 step 1.
- Tooling: the start-up ratchet counts what the bundled build ships. `app/test/startup.test.js` SU-01 now holds the
  scripts the bundled page requests at start-up (35: one per `scripts/bundle.js` start-up chunk plus the other script
  tags) in place of the 239 source scripts, and SU-03 the bundled PWA precache (47 files) in place of the source-mode 255;
  the code weight leaves out index.html's generated preload block and start-up script tags, which the build replaces.
  The limit keeps the same 205 B of headroom, so no code fits that did not fit before. `scripts/startup-metrics.js`
  works the counts out from app/ without building; BND-06 and `scripts/build-web.test.js` check them against real
  builds. A start-up file can now be split by responsibility without a ratchet moving. Clean code audit CORE-01 step 3.
- App: `trustedFetch` (`js/sync/server-trust.js`) names its last phases too: `requestOf` (read the request),
  `prepare` (body, challenge, session, credential), `verifyBody` and `staleProofTime` (the one retry after a stale
  proof), called where their code was, so no check changes place. server-trust, n-ha-failover, wave11-sec and the
  server-trust and e2e-default smoke tests pass; the trusted-fetch mutation preset scores 70.9 % (was 69.4 %, floor 67 %).
  Clean code audit CORE-10 step 4.
- Server: one source of time. The request, per-token, failed-sign-in, conversion and preview limits, the publishing
  and join limits, the public API's limit and the standby's replica limits now run on the app's clock, like token
  lifetimes, and the audit log stamps the app's time. `Date.now()` stays only for elapsed real time (request
  durations, probe and log throttles) and the witness keeps its monotonic clock. Test LA-15. Clean code audit
  SRV-22.
- Server: the MCP tools of the server's endpoint and of the local stdio helper are one table, `src/mcp-tools.js`. The
  six tools both offer (search, people, complete, archive, reopen, restore) now have the same title, description and
  annotations on both; the helper's gain `openWorldHint: false` and the server's longer descriptions. The list, get
  and project tools stay separate on purpose (the helper's simpler inputs) and the table says why.
  `trellis_put_data`'s input schema now says it takes no other properties, like every other tool. Tests MTL-01 to
  MTL-03. Clean code audit SRV-21.
- Server: the message bus core no longer names its adapters. Each adapter module gives its options from the bus
  settings (`optionsFrom`), the health fields it shows (`healthKeys`) and whether its broker dead-letters a refused
  message itself (`brokerDeadLetters`: RabbitMQ yes, Kafka no); `bus/config.js` `adapterKinds` lists the adapters
  each `TRELLIS_BUS` value runs. Behaviour is unchanged. Test BC-12 keeps adapter names out of `bus/index.js`; an
  injected test adapter now states the dead-letter behaviour it stands for (BC-11). Clean code audit EXT-17 step 1.
- Server: the administrator's password check runs scrypt off the event loop (`crypto.scrypt`), so a sign-in no longer
  blocks other requests for the hash. The lock-out now counts each sign-in as pending before the hash runs
  (`src/attempts.js`), so wrong passwords sent at once still stop at 10 per name (test LA-14). The audit log's header
  says why its append stays synchronous. New ratchet SIO-01 (`server/test/sync-io.test.js`): the `fs.*Sync(` calls in
  each server file may only fall. Clean code audit SRV-16.
- Tests: the server's route-discovery code, which two tests copied (`space-authz.test.js` and
  `inbound-routes.test.js`), is one helper, `server/test/route-discovery.js`; both find the same 50 route families as
  before. Clean code audit TST-17.
- Tests: the simulated sync world (devices, server, oracle) moved out of `crdt-converge.test.js` into
  `app/test/fixtures/crdt-world.js`, so the six tests that build on it no longer load a test file. Clean code audit
  TST-17.
- Tooling: `npm run gen` and `npm run gen:check` also rewrite and check `docs/api/openapi.json`. The Kubernetes
  schemas stay out, because their generator fetches them. Clean code audit TOOL-06 step 2.
- Tests: two fuzz targets for the message bus protocol readers: `kafka-codec` (record batches, plain and gzip,
  mutated with the checksum fixed so mutations reach the record parser) and `amqp-codec` (the frame reader and the
  method and header decoders, fed in random chunks, with a decode-encode round trip); then `dav-xml` (the WebDAV /
  CalDAV XML scanner) and `imap-reader` (the IMAP response reader). Clean code audit EXT-17 step 3.
- Tooling: CONTRIBUTING.md has a "Generated files" table (file, source, generator) and says `npm run gen:check`
  checks them all; the pull request template says the same. `.gitattributes` marks the generated files
  `linguist-generated` so review views fold them (test GEN-04). Clean code audit TOOL-06 steps 3 and 4.
- Tooling: `docs/CODEMAP.md` no longer holds line counts, line numbers, start-up positions or the start-up weight, which
  made it change in almost half of all commits; `node scripts/codemap.js --stats` prints them. The finished
  restructure's "Planned" column, grab-bag split map and their code are gone, and so are the `to` and `split` entries of
  `scripts/codemap-areas.json`. Test CODEMAP-10. Clean code audit TOOL-07 steps 1 and 2.
- Docs: new `docs/README.md` lists every document under `docs/` with a status (Living, Plan, Record or Generated)
  and what it is about; `scripts/docs-index.test.js` (DIX-01, DIX-02) keeps it complete. The README no longer calls
  one library per node planned (it is built). Clean code audit TOOL-16 steps 1 and 6.
- Docs: `docs/testing.md` has a "Writing a test" section (which harness, ids and headers, waits, no network, running
  one suite or one case). 115 test file headers no longer name one machine's module path
  (`NODE_PATH=/opt/node22/...`); they say `node app/test/<name>` or `node server/test/<name>`. Clean code audit TST-19
  steps 2 and 3.
- Tooling: `scripts/README.md` indexes every script at the top of `scripts/` (kind, what it does, how to run it, who
  calls it), and `scripts/index.test.js` (SIX-01, SIX-02) fails when a file has no row or a row names a missing file.
  The finished one-off `scripts/restructure-move.js` is deleted. The README's layout table now describes `scripts/`
  correctly and lists `deploy/` and `docs/`. Clean code audit TOOL-12 steps 1, 2 and 4.
- Tests: the pinned outputs of `extension-order.smoke.js` (119 pins in 70 checks) moved from very long inline
  literals to one file per check, `app/test/fixtures/extension-order/<id>.json` (`[{check, want}]`, in call order). The
  suite shrank from 345 KB to 200 KB and has no line over 2,000 characters. A mismatch now reports the first differing
  character with a little context, a pin read out of step with its check fails by name, and `PRINT=1` rewrites the
  files so a change shows line by line in `git diff`. The pinned content is unchanged: a one-off script proved each old
  literal equal to its new entry, and `PRINT=1` writes the files back byte for byte. Clean code audit TST-18. Tests:
  extension-order (121 checks, as before).
- Tests: smoke suites save screenshots only through `saveShot` (`app/test/browser-lib.js`), and only when `SHOTS` is
  set (`SHOTS=1`: a temporary folder; `SHOTS=<dir>`: that folder). A normal run no longer writes PNG files into
  `app/test/`. The `--shots` flags of three suites are gone. docs/testing.md "Screenshots". Clean code audit TST-20
  step 1. Tests: browser-lib (new BRL-14), and the 17 suites that took screenshots.
- Fix: the three project-status words added to the locales for the project menu's toast (`mg.pmSt.*`) are listed in
  `app/locales/lazy.json`, as strings only lazily loaded code uses; the English catalogue check in `parity.smoke.js`
  failed without it.
- Tests: the local Web Push service the server tests use is one file, `server/test/fakes/push-service.js`, in place of
  two copies. The reminder end-to-end test now also gets its VAPID signature and content encoding checked. Clean code
  audit TST-17 step 2 (the push fake). Tests: wave10-int, push-reminders-e2e (14, as before).
- Server: `src/server.js` dispatches the sub-commands that start no sync node (backup, restore, verify, admin, audit,
  key, account, promote, witness, proxy, control, cluster) through one table, and prints a failure and exits 1 through
  one helper in place of ten copies. The node's start-up and shutdown order, the masking of tokens in the logs, the
  one-process-per-data-directory lock and the process guard are unchanged. Clean code audit SRV-20, first part. Tests:
  backup, l-audit, n-ha, n-ha-fence, n-ha-model, n-ha-witness, o-cluster-control, o-cluster-ops, o-cluster-unit,
  o-drain, o-healthcheck, o-wire, process-guard, sealed-secrets, ssrf (148 pass).
- Server: the command-line client (`src/cli.js`) keeps its per-task commands in one table, `RUN`, and the way `trellis
  undo` reverts each of them in a second, `UNDO`, keyed by the same names, in place of two long `else if` chains. The
  copy of the fields a change will overwrite is made by one helper. Output and behaviour are unchanged. Clean code
  audit SRV-19. Tests: cli (new CLI-15: every per-task command has a step and every journalled op an undo step),
  g-cli, r10-cli, ws2-cli, cli-tui, cli-encrypted (58, same as before).
- Tests: removed dead code from the test folder. The calendar and review-flow smoke suites no longer carry builders
  for a stand-in page made from `app/trellis.html`, a file that no longer exists; both load `app/index.html` and still
  fail at once when it is missing. The importers suite drops a skip branch for a missing recurrence module that can no
  longer happen (it now always checks the recurrence fields). Four server test files no longer export helpers that
  nothing imports. Clean code audit TST-20 step 2 and TST-17 step 3. Tests: importers (31), ui-flows, ui-calendar (46),
  and the server suites sec-residuals, n-ha-model, space-authz and wave10-int (46).
- Server: the terminal task view (`trellis tui`, `src/cli/tui.js`) keeps its keys in one table. The help overlay and the
  footer hint are made from it, and the read-only refusal is checked once for every key that changes tasks (it now
  names the backend for each of them, not only for `a`). The help now lists `J` / `K`, which scroll the details pane.
  The raw control characters are read from a lookup table. Clean code audit EXT-19. Tests: cli-tui (new CLI-T-05:
  every key the list view handles is in the table and in the help), cli.
- Server: `src/w10-data.js`, named after a development wave, is now `src/event-stream.js`: event streams, presence and
  stream control. The blob store for large attachments moved to its own file, `src/blob-store.js`. The routes, limits,
  checks and their order are unchanged. `createW10Data` stays as an alias for `createEventStream`. The server's
  `w10d` part is now called `eventStream`, and its `w10i` part (Web Push, webhooks, Slack) `pushHooks`, with the
  parameters that carry them (step 4). The on-disk names (`w10i.json`, `_w10i.key`, the lock key) and the log text
  "w10i tick failed" stay as they are. Clean code audit EXT-03, steps 3 and 4. Tests: the server suite (wave10-data,
  w10-hello, write-hooks, o-monitoring, inbound-routes).
- App: a strings helper for one key prefix is `LXP("prefix.")` (`js/core/ui-base.js`). It replaces 25 hand-written
  copies of `(k, fb, v) => LX("prefix." + k, fb, v)` in 23 files. Helpers that carry their own fallback for Node, and
  the P2P helper that falls back to the key, keep their form. No behaviour change. The duplicate and start-up baselines
  were lowered, and `perf-budget.json` now holds today's start-up measurement. Clean code audit CORE-11, step 1.
  Test: ARCH-10.
- App: a test now holds the English a call carries beside its key to the catalogue's (`locales/en.json`), since the
  screen shows one or the other depending on what is loaded. A plural form in the catalogue may be written in the code
  as its variable or its "other" case. Eight call sites differed and now carry the catalogue's text. Keys the
  catalogue lacks are listed in the test and may only be removed. I18L-05 holds the number of
  `I7s` calls (a key made from the English text) to 707, which may only fall. Clean code audit CORE-11, steps 2 and 3.
  Test: `app/test/i18n-literals.test.js` (I18L-01 to I18L-05; I18L-02 fails on the eight sites without the change).
- App: screen-reader announcements go through one live region. The checklist, its keyboard moves and the whiteboard each
  made their own visually hidden `aria-live` element (`#w6uLive`, `#w7uLive`, the board's `.edg-live`); they now call
  `srSay(msg)` from `js/core/ui-base.js`, which loads the accessibility group and passes the text to `A11y.announce`
  (`#a11yLive`, the region that already announces sync status). The three private regions and their styles are gone, and
  so is an unused copy of the checklist's announcer in `js/projects/sidebar-nest-hover.js`. Start-up code is about 0.6
  KB smaller and its limit was lowered to match. Clean code audit FEA-12. Tests: ARCH-11 (no other hidden live region;
  fails on the old checklist-drag.js and edgeless.js), and W6U, A11YG-03 and the edgeless smoke read the shared region.
- App: dead code and write-only test probes are gone. `AFDB.moveCard` had no caller; the editor had a `dragstart`
  listener and a read-only `click` listener that did nothing and a key branch that could never run; eleven `void name;`
  statements kept unused variables alive, and the names they kept are deleted too. Seven members were written and never
  read: `lastPick` (citations), `lastInlined` (docs import), `lastCursor` (templates), `lastCompile` (slip-box compile),
  `lastSpawn` (repeats), the slip-box folder's file log and the e-mail reminder call log. The AI prompt recorders the
  audit named were already capped at 20 entries (`recentLog`). No behaviour change; start-up code is 200 B smaller and
  its limit was lowered to match. Clean code audit FEA-17. Test: ARCH-12 (no `void name;` statement; fails on the old
  editor-core.js) and the suites of the files changed (zettel, objects, edgeless, wave5-data, wave11-notes, docs-io,
  zk-more, d-notes, mindwtr-gaps, appflowy-db, features, appflowy-editor, docs-editor).
- App: every finding or test id that a comment cites can now be looked up. `docs/COMMENT-IDS.md` lists, one line each,
  the ids that no other document explained (CU-02 to CU-06, R3-295, "security review v80") and the related supply-chain
  ids; the reason beside each id in the code is unchanged. A file header that pointed at a test id that does not exist
  now names the right test. Leftovers removed: a doc comment with no function under it (`ai/ai-writer.js`), an unused
  set in `planSource` (`integrations/sources.js`) and the unused alias `PlaneR2`. Clean code audit FEB-20. Test: CMT-03
  in `app/test/comments.test.js` (fails without the new index), and the plane, AI and sources suites.
- App: section banners in comments carry their title only. 332 banners in 166 files began with a number, their position
  in the file they were split out of ("5. MIND SWEEP" in a file whose only section that is); the numbers are gone and
  four cross-references that named a section by number (`attachments-large.js §6` and three more) now name the file.
  Comments only: every changed file's code with comments stripped is byte-identical. Clean code audit FEA-16. Test:
  CMT-04 in `app/test/comments.test.js` (no numbered banner; fails on the old `review/mind-sweep.js`).
- App and server: no unreachable code or duplicate keys. A second `return true;` in `server/src/webapp.js`, an
  unreachable `return null;` after a try and catch that both return in `app/js/projects/database.js`, and a key listed
  twice in one object of `app/js/projects/project-pages.js` are gone, and a comment in `server/scripts/vendor.js` that
  said the server did not use the vendored roster now names the two files that do. No behaviour change. Clean code audit
  SRV-23 (part). Test: LNT-02 in `scripts/lint-tools.test.js` runs four ESLint rules that find mistakes (unreachable
  code, duplicate keys, duplicate cases, self-assignment) over `app/js` and `server/src`; it failed on the three sites.
- App: the project status menu (Active, On hold, Someday) and the toast after a change are translated. Both build the
  key `mg.pmSt.<status>`, which no catalogue had, so the menu always showed English and the toast put hard-coded English
  words into a translated sentence. The three keys are in every locale, taken from each locale's existing translation of
  the same words (`ix.lit.active`, `review.onHold`, `review.someday`). `CONTRIBUTING.md` now names one form for new
  strings (`LXP` helper, key and English text). Clean code audit FEA-14 (part). Tests: I18L-06 (a key built from a
  prefix has an entry for every value), I18L-07 (`toast()` calls with an English literal may only fall, 98 today), MG-06
  in `mindwtr-gaps.smoke.js` (the toast names the status from the catalogue; failed before).
- App: the page editor (`js/notes/editor-core.js`) uses the app's `esc` instead of its own copy behind a `typeof esc`
  guard. Both escape the same five characters, and the file already calls other start-up helpers unguarded. The
  typecheck baseline (860) and the architecture count of `typeof` guards (1,433) were lowered. Clean code audit FEA-13
  (the example it names). Tests: `arch.test.js`, the typecheck, `appflowy-editor.smoke.js`, `docs-editor.smoke.js`.
- App: `setSetting(key, value)` in `js/core/core.js` sets one top-level setting and saves it. It replaces 151 pairs of
  `S.settings.key = value; saveSettings()` in 82 files. Three pairs after a brace-less `if` or `else` keep their form,
  because there the save runs whatever the condition. No behaviour change; start-up code is about 1.1 KB smaller and its
  limit was lowered to match. Clean code audit CORE-08, step 1. Test: ARCH-9 (no statement pair left).
- App: the header is redrawn one way. Thirty-one files set the header cache key `headKey = null` themselves; they now
  call `invalidateHeader()` from `js/core/ui-base.js`, and the whiteboard inspector's private copy of that helper is
  gone. No behaviour change. Clean code audit CORE-03, step 3. Test: ARCH-8 (the key is written only in
  `js/core/ui-base.js`).
- Server: the two administrator sign-in clients share one core, `src/oidc-core.js`: the error type, the address rule
  (https, or http on loopback), the pending sign-ins (state, nonce, PKCE, browser binding), discovery, the key cache
  and the token check (form, algorithm, key, signature, then the client's own issuer rule, audience and time). Each
  client keeps its own claim rules (tenant and hosted domain in `src/oidc.js`; assurance level, `private_key_jwt` and
  back-channel logout in `src/int-gov-oidc.js`) and its own HTTP call; the order of the checks is unchanged.
  Clean code audit EXT-05, step 3. Tests: OT-01 to OT-04 and the OIDC and WebAuthn suites.
- Server: the two administrator sign-in clients (`src/oidc.js` and the government one, `src/int-gov-oidc.js`) now refuse
  the same ID tokens with the same codes. `src/oidc.js` takes the stricter rules: a token with an empty or
  non-base64url part is refused as `bad_token` before any key lookup (an unsigned `alg: none` token now reads
  `bad_token` instead of `bad_alg`), a claims part that is a JSON array as `bad_alg`, and the provider's keys are
  fetched again once unless exactly one key fits the token (before, only when none fitted). Each of these tokens was
  refused before as well, at a later check. Clean code audit EXT-05, steps 1 and 2. Tests: OT-01 to OT-04, one table
  of bad tokens and key answers run against both clients (OT-03 and OT-04 fail on the old `src/oidc.js`); LO-03 updated.
- Docs: the server README has a new section, "Adding an integration", with the contract the integration modules
  share: the required `route`, and the optional state file (`createNsState`), background passes (`createNsJob`, started
  on the primary only), outgoing request profiles (`src/fetch-profiles.js`) and public routes, each with the place it
  is wired. Clean code audit EXT-04, fourth step.
- Server: every outgoing request profile (allow-list, redirect rule, time limit, size limit, User-Agent) is defined once
  in `src/fetch-profiles.js` and built through `safeFetch`; the 17 `createSafeFetch(...)` calls in 13 modules become named
  constructors (`hookFetch`, `sourceFetch`, `nextcloudFetch`, ...) with the same values. The webhook profile, written
  out twice before, is one entry; the workspace chat profile keeps its own smaller limit. FP-01 is a ratchet: no
  module in `src/` may call `createSafeFetch(` except `safe-fetch.js` and `fetch-profiles.js`. `safe-fetch.js` and
  `fetch-profiles.js` are now listed in CODEOWNERS. Clean code audit EXT-04, third step. Tests: FP-01 to FP-03 and the
  full server suite.
- Server: the five integration schedulers (e-mail and task sources, push and webhooks, workspace, Nextcloud,
  OmniProject) run through one helper, `src/ns-jobs.js` (`createNsJob`), which owns the list of libraries, the
  per-library runner, the timer and the log line for a failed pass. Every scheduler now skips the libraries that moved
  to another cluster node before it starts (three of them reached that only through an error from the library's
  directory guard, which stays as a second layer; Nextcloud logged a warning per moved library on every pass), and the
  Nextcloud scheduler also covers libraries configured by plain token. A scheduler pass that fails is logged instead of
  dropped. The settings `schedulerConcurrency` and `schedulerBudgetMs`, read in five places and set nowhere, are
  replaced by named constants with the same values (8 libraries at once, 2 minutes each). The IMAP watcher uses the
  same library list. Clean code audit EXT-04, second step. Tests: NSJ-01 to NSJ-04 and the integration suites.
- Server: the integrations' per-library state files are read and written by one helper, `src/ns-state.js`
  (`createNsState`), in place of six copies in the chat notices, GOV.UK Notify, Nextcloud, OmniProject, workspace and
  push/hooks modules. Each keeps its file name, lock, defaults and sealed fields. The helper takes the library's lock,
  reads the file with the safe JSON parser (prototype keys dropped, depth limit kept), opens sealed fields and refuses
  a damaged or unreadable file instead of starting again from the defaults; the write is atomic. Two modules were
  looser before: the workspace module treated any read error without a code as a missing file, and the push/hooks
  module parsed with plain `JSON.parse`; both now stop on a damaged file like the others. Clean code audit EXT-04,
  first step. Tests: NSS-01 to NSS-05 and the integration suites.
- Server tests: SA-06 checks the shared-space role gate's coverage from the inbound gate's own table instead of the
  source: every family of an authenticated `/v1` entry has a POLICY entry, and every POLICY family is a `/v1` family
  of the gate (the public ones included). With the handler registry's start-up check (every authenticated entry has a
  handler, RH-04), the routes are now covered without reading the source; SA-01 and IG-01 stay as a second view.
- Server: every authenticated `/v1` route now goes through the handler registry. The last families move out of `v1`
  with their code unchanged: areas and sections (with the record routes), capture (`src/handlers/capture.js`, with
  the reading of its form and the stored recording), the web tools (`src/handlers/tools.js`: link previews, Unsplash,
  document conversion, publishing, calendar feeds) and the integrations (`src/handlers/integrations.js`: the WebDAV
  relay, Nextcloud, chat notices and the suites, the integrations, push and hooks). `src/v1.js` keeps only its checks,
  in the same order, and the lookup. The server now refuses to start if an authenticated gate entry has no handler,
  apart from the signalling relay that `v1` answers before the role gate (`assertServed`). Clean code audit SRV-01,
  sixth step. Tests: RH-01 (`assertServed`), RH-04 (every entry but the relay is served), RH-09 (passes on the old
  code as well; a probe of 66 requests with a library token and an API token answered the same before and after),
  HND-01 to HND-03, and the full server suite.
- Server: devices and setup keys, the connect endpoint's connections, the speech models, the workspace integrations and
  their Google sign-in are served through the `/v1` handler registry from the new `src/handlers/services.js`, with
  their code unchanged; workspace and oauth still need a full sync token. 90 gate entries now go through the
  registry. Clean code audit SRV-01, fifth step. Tests: RH-04, RH-08 (passes on the old code as well), and the
  devices, connect, models and workspace suites.
- Server: snapshot and delta sync, the shared spaces' live channel and the shared spaces' routes are served through the
  `/v1` handler registry from the new `src/handlers/sync.js`, with their code unchanged; the live channel and the spaces
  still answer 404 when they are off. The registry's `under(prefix)` lists the entries of a path tree, so the spaces'
  one handler is registered for each of their entries. 64 gate entries now go through the registry. Clean code audit
  SRV-01, fourth step. Tests: RH-01 (`under`), RH-04, RH-07 (passes on the old code as well), and the sync, delta,
  live and spaces suites.
- Server: the push channel and presence (`src/w10-data.js`) and attachments (`src/handlers/attachments.js`) are served
  through the `/v1` handler registry, with their code unchanged. A PUT to `/v1/attachments/blobs/<name>` still reaches
  the blob upload first whatever the name, so a name that is not a SHA-256 is refused with the blob upload's 400 and no
  ordinary file is written there. 34 gate entries now go through the registry. Clean code audit SRV-01, third step.
  Tests: RH-04, RH-06 (passes on the old code as well), and the HTTP and wave 10 suites.
- Server: the record routes (tasks, Taskwarrior import, projects, document pages) and the library's secrets (API tokens,
  phrase sign-in, capture tokens, the secret URLs, MCP secrets) are served through the `/v1` handler registry: each
  family names the gate entries it serves, and its code is unchanged. A request one of their handlers does not serve
  gets the same 404 that `v1` gave before. `v1` loses its two family calls and the PASS markers. 29 gate entries now go
  through the registry. Attachments waits: a PUT to `/v1/attachments/blobs/…` reaches the blob upload of
  `src/w10-data.js` first, so attachments moves together with it. Clean code audit SRV-01, second step. Tests: HND-01
  to HND-03 (every named entry is an authenticated gate entry, none named twice), RH-04, and the HTTP suite.
- Server: `/v1` handlers can be registered under the id of the inbound gate entry they serve (the new
  `src/route-handlers.js`, `createHandlerRegistry`). Only an authenticated `/v1` entry can have a handler, only one, and
  the server refuses to start otherwise. `v1` looks the request's entry up after every check that comes before a
  handler, so 401, 403 and the gate's refusals still answer first. The gate now keeps the path parameters of its match
  (`req.inbound.params`, frozen) instead of dropping them. The first routes moved: Taskwarrior contexts, people and
  search. They answer as before: RH-05 passes on the code from before the move too. HEAD on `/v1/search` stays a 404,
  as it always was. Clean code audit SRV-01, first step. Tests: `server/test/route-handlers.test.js` RH-01 to RH-05,
  HND-01 to HND-03, IG-01, SA-01, RO-01 to RO-07.
- Server: `src/app.js` is down to 115 lines and now only assembles the server. Two parts moved out unchanged:
  `/v1` into `src/v1.js` (`createV1`), with its checks first in their order (signalling relay, capture-only, role gate,
  scope, inbound gate), and route's stages into `src/request-stages.js` (`createStages`). Both get one `ctx` built in
  `createApp` (the parts from `src/compose.js`, sign-in, the handler families, CORS). Draining and the cluster node,
  built after the stages, are read through `ctx.late` when a request runs. The dead `now` helper in `v1` is gone.
  Both files are listed with the sign-in code in `AGENTS.md`, in the security tables of `docs/SECURITY-MODEL.md`, and
  owned in CODEOWNERS (RM-02). IG-02 reads the literal paths in `src/request-stages.js` and fails if it finds none.
  Clean code audit SRV-02 step 5. Tests: RP-03 (the stage order), RO-01 to RO-07, and the HTTP suite.
- Server: three handler families moved unchanged out of `src/app.js` into `src/handlers/`: `attachments.js`
  (`/v1/attachments`: the path rule, the view and editor rules of restricted projects, uploads under the storage
  budget, orphans), `records.js` (tasks, Taskwarrior contexts and import, projects, people, search, document pages)
  and `secrets.js` (API tokens, recovery-phrase sign-in, capture tokens, the secret URLs, named MCP secrets). `v1` keeps
  every check before them in its order and hands each family the request; a family answers only its own routes and
  passes the rest back. `src/app.js` falls from 1,177 to 655 lines. `secrets.js` and `request-pipeline.js` are listed
  with the sign-in code in `AGENTS.md` and owned in CODEOWNERS (RM-02); `inbound-routes.test.js` IG-02 reads the new
  files. Clean code audit SRV-02 step 4. Tests: `server/test/handlers.test.js` HND-01 to HND-03, and the HTTP suite.
- Server: `route` in `src/app.js` runs its checks as a list of named stages through the new
  `src/request-pipeline.js` (`createPipeline`): each stage answers the request or passes it on, and the first answer
  ends it. The 31 stages keep the old order and code (request signing, admin, accounts, health, the HA gate, per-IP
  limits, the edge, then the routes, `/v1` and the web app). The order is pinned by name in
  `server/test/request-pipeline.test.js` RP-03, next to RO-01 to RO-07; RP-01 and RP-02 cover the runner. Clean code
  audit SRV-02 step 3.
- Tests: `server/test/refusal-order.test.js` RO-01 to RO-07 pins the order of refusals on `/v1`: each request fails
  two checks and must get the earlier one's answer (throttle, 401, stale epoch, per-token limit, capture-only, API
  token scope, the inbound gate, then the handler). Written before the request pipeline is split into stages (clean
  code audit SRV-02 step 3); moving the gate ahead of the capture-only and scope checks fails RO-05 and RO-06.
- Tests: O-CT-01 (the cluster's file lock) runs on a fake clock. `createFileLock` takes `now` (default `Date.now`) for
  the lock's expiry; with a 300 ms lifetime, a slow run under V8 coverage could let the lock expire between two calls.
- Server: sign-in moved unchanged into the new `src/auth.js` (`createAuth`): bearer and HTTP Basic credentials, the
  device proof rule, API token scopes, the audit actor and the path secrets of calendar feeds, MCP and the broker. The
  routes, and the order in which they call these checks, stay in `src/app.js`. The new file is listed with the
  sign-in code in `AGENTS.md` and `docs/SECURITY-MODEL.md` and owned in CODEOWNERS (checked by RM-02). Clean code
  audit SRV-02 step 2. Tests: `server/test/auth.test.js` AUT-01 to AUT-06, and the HTTP suite.
- Server: the parts of the server are built in the new `src/compose.js` (`buildContext(config, opts, late)`), moved
  unchanged out of `createApp` in the same order: store, bus, service, audit, integrations, spaces, devices,
  administration, the inbound gate, the edge, accounts and billing. What they reach that the app builds afterwards
  (draining, the cluster node, the sign-in functions) goes through `late` callbacks, read only when called.
  `src/app.js` falls from 1,393 to 1,191 lines and drops the imports it no longer uses. Clean code audit SRV-02
  step 1. Tests: `server/test/compose.test.js` CMP-01, CMP-02, and the whole HTTP suite through `createApp`.
- Server: the service declares `onWrite(fn)`: after each write path (`WRITE_PATHS`: putData, mutate, capture,
  emailIn, formIn, delta) it works out the writing device once, skips a delta that changed nothing, and runs the hooks,
  none of which can fail the write. The bus event library-changed (`src/bus/wire.js`) and the event-stream nudge
  (`src/w10-data.js`) register there instead of each wrapping six service methods with their own copy of the device
  check. The scheduler declares `onTick(fn)` for the GOV.UK Notify text-message pass in place of wrapping
  `integrations.tick`. The reassignment ratchet is now at 0. Tests: `server/test/write-hooks.test.js` WH-01 to WH-03,
  `bus-wiring.test.js` BW-03, `qd-notify.test.js`, `arch-reassign.test.js` ARR-01.
- Server: three more Store extension points replace the last wrappers of Store methods: `secretFilter` (a legacy
  token past its lifetime is unknown to every lookup, `src/untied-tokens.js`), `onSecretsChanged` (the libraries of
  accounts follow each change to the secrets map, `src/accounts.js`) and `onUpdated` (outgoing webhooks after each
  library write, `src/w10-int.js`). Same order and same answers as before; the reassignment ratchet falls from 6 to 3.
  Tests: `server/test/store-secret-hooks.test.js` SHK-05 to SHK-07, with the untied-token, accounts and webhook suites.
- Server: the Store declares its secret extension points (`secretOptions`, `onSecretCreated`, `onSecretRevoked`),
  run in order of registration. The recovery, device and library tags, the audit line and the cluster cache
  invalidation register there instead of each reassigning `store.createSecret` or `store.revokeSecret`; the app
  registers them in the same order as before (tag, create, audit, bus event), so what a call does can be read in
  `store.js` and `createApp`. The Store constructor now also declares the `deltaHook` and `onSecrets` slots. A new
  ratchet, `server/test/arch-reassign.test.js`, counts functions assigned to another module's `store`, `service` or
  `integrations` methods (declared Store slots excepted): 6 left, and the count may only fall. Tests:
  `server/test/store-secret-hooks.test.js` SHK-01 to SHK-04, `arch-reassign.test.js` ARR-01, ARR-02.
- Server: shutdown is one list. Each background part (event streams, live streams, signalling, IMAP, cluster, edge,
  accounts, billing, the app's own bus) registers its stop once, and one `server.close` wrapper runs them in reverse
  order of registration before the server stops listening. This replaces nine nested rebindings of `server.close`
  and the separate `attach` hook in `src/w10-data.js`. A bus passed in by the caller is still left running. Tests:
  `server/test/app-close.test.js` ACL-01, ACL-02.
- App: the server identity code is now two files in the same Lazy group "trust". `js/sync/server-trust.js` keeps the
  pins, the signed-answer checks and the device proofs; the warning dialog, the fingerprint line and Settings → Sync →
  Server identity moved to the new `js/sync/server-trust-ui.js`, so a review of the trust checks no longer reads screen
  code and the Node test of the protocol loads none. The two hard-stop messages are written once (`msg(code)`), and the
  screen uses the page's one escaper instead of a copy. No check moved and every answer, message and screen is the
  same. Tests: `app/test/server-trust.test.js` STR-01 to STR-13 and SRV-AUTH-01, `server-trust.smoke.js` STS-01 to STS-06,
  `features.smoke.js`.
- App: inside `trustedFetch` (`js/sync/server-trust.js`) four phases are now named local functions, called at the place
  where their code was: `recheckV2` (the once-a-session v2 offer of an older pin), `remember` (the credentials that
  asked), `signProof` (the device proof) and `verifyHead` (the checks before a body is read: signed, by the pinned or a
  vouched-for key, for this nonce, a stream signature only on a stream). The order of the checks is the same. Tests:
  `server-trust.test.js` (a test per refusal reason), `server-trust.smoke.js`, `n-ha-failover.test.js`,
  `wave11-sec.test.js`, and the `trusted-fetch` mutation preset above its floor.
- App: `js/sync/sync-delta.js` has a local `n0(x)` for the 30 copies of `Number(x) || 0` (a count, sequence or time, 0
  when missing). It is not the merge library's `num`, which also refuses numeric strings, so every value reads as
  before. Start-up code fell by 216 B and the start-up baseline was lowered with it. Tests: `sync-delta-refusals`,
  `sync-delta-enc`, `sync-delta-client`, `sync-delta`, `crdt-converge`, `r13`, `r14`, the sync property tests and the
  `enc-sync` mutation preset.
- Server: every refusal of the passkey checks (`src/webauthn.js`) now has its own test, with the exact error code and
  message, so later changes to those checks cannot change a refusal unnoticed. No code changed. Test:
  `server/test/webauthn-refusals.test.js` WAR-01 to WAR-15.
- Server: `HttpError.coded(status, code, message, extra)` builds an error answer with a machine-readable code
  (`{error, code, ...}`), the same as the long form. The connector API and the signalling relay used it through private
  copies, which are gone; the status page's admin routes use it. Every answer is unchanged: same status, message and
  body. Test: `server/test/http-error-coded.test.js` HEC-01 to HEC-03.
- App: a test checks that the two settings checkers, the presets table and the settings file's table, give the same
  shape to every key both name. It found three differences, listed in the test and left as they are for now: presets
  do not offer the "condensed" density, presets accept only day / week / month as the review unit where the settings
  file accepts any short word, and hidden sidebar entries are capped at 60 in a preset and 200 in a settings file.
  Test: `app/test/settings-schemas.test.js` SSC-01 to SSC-03.
- App: one call to your own Trellis Sync server with its token, `W6D.serverJSON` (`js/calendar/ics-fetch.js`), replaces
  the copies the Web Push settings and the worklog upload each had. The requests, answers and refusals are the same,
  and the helper adds one check: the token is only sent to the server's own address, so a path that would point the
  call at another host is refused before anything is sent. Start-up code is 124 token bytes smaller (the budget was lowered to match). Test:
  `app/test/server-json.test.js` SJ-01 to SJ-04.
- App: an `html` tagged template (`js/core/html-tag.js`, loaded lazily) builds markup with every value escaped unless
  it is marked as already safe. The Plane Home quick links widget, its edit-link dialog and the status updates widget
  use it; their HTML is unchanged for the same input, hostile input included. Test: `app/test/html-tag.test.js` HT-01
  to HT-06.

### Server reliability fixes
- Warm standby: a file on the primary that exists but cannot be read for a moment (too many open files, an I/O error)
  is no longer reported to the standby as deleted. Before, the change feed, the manifest and the safety-net scan took
  any read error for a delete, and the standby removed its copy until the file changed again. Now only "no such file"
  is a delete: the feed reads the file again (the standby lags meanwhile), and the manifest and the scan stop and try
  again later. Test: n-ha.test.js "a file that is there but cannot be read now (EMFILE)".
- With a before-write hook set, a write no longer parses every stored task to find what changed: tasks the write did not
  touch are skipped, and the others are compared with their stored JSON (`src/lib-cache.js` `storedJson`). On Node 24
  the whole-library parse held the write lock for seconds on a library of about 1,500 tasks. Test: TW3H-06.
- State files that exist but cannot be read or parsed now stop the server with an error naming the file
  (`state_damaged`), instead of being read as empty: `_admin.json`, `_saas.key`, `_epoch.json`, `_setup.json`,
  `_transport.json`, `_untied-tokens.json`, `billing.json` and the control node's `moves.json`. Only a missing file gives
  the default. A copy of the damaged file is kept as `<name>.damaged-<time>`; recovery steps are in docs/OPERATIONS.md
  "Damaged state files". An unreadable `_saas.key` is never replaced by a new key. These files are now all written
  atomically and durably (temporary file, fsync, rename, folder fsync) through one writer (`src/durable-file.js`).
- An answer to a public form now nudges open event streams and emits `trellis.event.library-changed` (kind `formIn`),
  like every other write; before, connected devices learnt of it only at their next sync. A test checks that every write
  path of the service reaches both after-write hooks.
- The gauge `trellis_sse_connections_limit{channel="events"}` reports the configured `TRELLIS_SYNC_EVENTS_MAX`; it
  always showed the default 1000.
- A failed write to the audit log now logs `audit write failed` at error level (error code and place, never the
  record) and increments the new counter `trellis_audit_write_failures_total`. The request still goes on, and the
  append stays synchronous.
- The SMTP client reads replies with limits (4096 characters per line, 200 lines per reply or replies held) and ends
  the connection with an `smtp_protocol` error beyond them, as the IMAP reader does. It also refuses a sender or
  recipient address that contains a line break (`bad_address`), as a second layer behind the callers' checks.
- The cluster node no longer reads the test-only variable `TRELLIS_CLUSTER_TEST_SLOW_FINAL_MS`; tests slow a move's
  final copy through an injected hook (`createApp` option `clusterHooks`) instead. The variable is removed from the
  environment reference.
- `sendPush` (Web Push) requires the caller's fetcher and no longer falls back to the built-in `fetch`; the server
  already passes its SSRF-safe fetcher.
- Cluster moves: after the flip, a failed activation on the destination is no longer hidden by a successful release on
  the source. Each step keeps its own error; the move is then recorded as done with an "after the flip" note instead of
  a clean finish.
- On/off switches read by the sync server's `src/config.js` share one strict grammar: `1`, `true`, `yes`, `on` and `0`,
  `false`, `no`, `off`, in any letter case; unset or empty keeps the default. Before, `false`, `no` and `OFF` left five
  features on (publishing, link previews, calendar fetching, delta sync and its clean-up), and `on` turned four others
  off (for example `TRELLIS_SYNC_LIVE=on`). **Any other word now stops the server at start-up** with a message naming the
  variable; check your environment for misspelled values before upgrading. `TRELLIS_SYNC_TRUST_PROXY` still takes a
  number of hops.

### Added
- Places on tags and a Nearby list while Trellis is open (OmniFocus 9, web part). Turn on Settings → Choose how Trellis
  works → Features → Nearby (off by default). Then a tag's Details has a Place… button: type or paste coordinates
  ("48.8584, 2.2945", a `geo:` link or a maps link that contains coordinates), or use your current location, and choose a
  radius. A small drawing previews the circle. Nearby (in Extras) lists the available tasks of tags whose place you are
  inside, nearest first. Your location is read only while Nearby is open, or once when you click "Use my current
  location", and only with the browser's permission. It is never saved, synced or sent. No map or geocoding service is
  contacted. A tag's place syncs to your own devices with the tag, but never goes into shared spaces, guest views,
  published copies or the settings file (docs/SECURITY-MODEL.md "Places on tags"). No geofencing or notifications.
- Project pages: each task row shows the project's task identifier (`HOME-12`) when the project has one, as other lists
  already did (Vikunja VK-T26).
- Settings → Choose how Trellis works → Lists and sorting → "Show deadlines as days left": due dates on rows also say
  "4 days left" or "2 days ago" in any look, not only the Things look (Things 26). Unset, it follows the Things look as
  before; "Work like Things" turns it on. The setting syncs with your other choices.
- Finish day: when you have tracked time and the day isn't finished, the page asks once whether to warn you before
  closing Trellis with the day unfinished (Turn on / No thanks). Each device asks only once, and never when the warning is
  already set (Super Productivity SP-FD08).
- `trellis calc <expression>`: works out a date expression (`eom+2d`, `now+1wk`, `fri`) in local time or a duration
  (`2h30min` → `PT2H30M (2h 30min)`), with `--json`; an expression that reads as neither exits with status 2 and the usage.
- Taskwarrior uuid prefixes: the first 8 or more hex digits of a task's Taskwarrior uuid (the one export writes, or an
  imported task's own) name it as a `trellis` id word (`trellis 3f2a91bc done`) and in `uuid:` filters, in the command line
  and the app's filter box. A prefix that matches several tasks is refused with the count. `trellis info` shows an imported
  task's own uuid.
- Task sources: a title template, a project template and a label map for each issue source (Settings → Integrations → Task
  sources → "Title, project and labels"; also on the sync server, `PATCH /v1/integrations`). Placeholders `{title}`,
  `{repo}`, `{number}`, `{id}`, `{state}`, `{labels}`, `{url}`; the project template's project is made on first use; labels
  map to a tag, a priority or a property of the project. A preview shows an example and flags unknown placeholders and
  unreadable map lines. Templates apply when an issue becomes or updates a task.
- AI on pictures (with your own OpenAI-compatible endpoint that makes pictures): "Restyle with AI…" in a page picture's
  toolbar and block menu, and on a picture on a whiteboard, redraws it as a sketch, clay, watercolour or anime, or as your
  own prompt says (the endpoint's `/images/edits`). The whiteboard menu also has "Generate image…", from a prompt or from
  the selected sticky notes and texts. Each shows a preview first, then Insert, Replace or Discard; the result is stored like
  an uploaded picture. Hidden while AI is off or the endpoint makes no pictures; inside claude.ai the item says image
  output isn't available there.
- Folder sync in the web page and the installed web app in Chrome and Edge: Settings → Sync → "Folder on this computer
  (Chrome / Edge)" syncs through a folder you pick, for example inside Dropbox, OneDrive or Syncthing, one file per device in
  a "Trellis Sync" folder, as the apps' folder sync does. End-to-end encryption is on by default for it. The browser asks
  for permission again after a reload: Sync now asks at once, otherwise automatic sync pauses and Settings shows "Allow
  access". Firefox and Safari can't open folders, so the option stays hidden there.
- Shared spaces: a guest on one project. In a project's roles dialog an admin invites a guest who can view, comment on,
  or also add tasks to that one project (they land in its Inbox or Triage section); the guest sees nothing else of the
  space.
- Shared spaces: the owner can turn on end-to-end encryption for an existing space ("Turn on end-to-end encryption…" on
  the members screen). The server deletes its readable copy, the owner's device uploads the space sealed, and each member's
  device is let in again after comparing fingerprints.
- Shared spaces: a device restored with the recovery phrase re-joins the spaces you belong to (with sync encryption on):
  plain spaces at once, encrypted ones once an admin lets the new device in. The spaces screen also offers it.
- Shared spaces: each member is a person (Human) object of the space, listing the tasks assigned to them and where they
  are mentioned; an @mention in the space chat opens it.
- Agendas: a standing agenda for each person and each recurring meeting (with its next date and how often it meets), and
  one-off meeting agendas, all started from a template (1:1, team, board, review, simple, or your own: edit one as an
  outline or save any agenda as a template). Items arrive three ways: a quick add with `@Name` for a person or a meeting's
  @handle ("Raise the budget overrun @Sam"), "Add to agenda…" on any task (a live link that shows the task's current title,
  status and due date), or talking points typed on the agenda. In the meeting, tick items as discussed, note the outcome
  and turn any item into a task or a waiting-for on that person; Finish meeting keeps a dated record, rolls undiscussed
  items over to next time and can complete the discussed tasks. An agenda can be shared as a read-only link (tasks show
  their title and status only). Agendas sync between your devices and stay out of shared spaces. More → Agendas, or the
  Agenda button on a person.
- Agendas, with Features → AI on: minutes and actions from the meeting. Record it, upload the audio (transcribed by the
  offline model when chosen, else your AI provider) or import a transcript from Zoom, Teams, Meet or Otter (.vtt, .srt,
  .txt; no AI needed); Draft minutes returns a summary, an outcome per agenda item, new topics and actions with owners and
  dates, which you review and edit before anything changes. Applying fills in the outcomes, creates your tasks and other
  people's waiting-fors and keeps the minutes with the meeting record; shared minutes leave out the transcript unless you
  include it, and never the audio. The panel says where audio and transcripts go before they are sent; recordings are
  discarded unless you keep them.
- Sync server: an optional message bus for work between processes and nodes (`TRELLIS_BUS`): `memory` (in-process, the
  default, unchanged behaviour), `amqp` (RabbitMQ), `kafka`, or `hybrid` (jobs and cluster broadcasts on RabbitMQ, events on
  Kafka). Webhook, push and email jobs go through a durable outbox, so a broker outage delays them instead of losing them;
  cluster map changes, revocations and cache invalidation reach every node; library changes, audit and connect events go to
  a replayable log. Every message is signed (HMAC, keys derived from `TRELLIS_BUS_KEY`), job payloads are sealed with
  AES-GCM, and the receiver checks size, age, topic and payload shape before any handler runs; failed jobs retry with
  back-off and then go to a dead-letter queue. The RabbitMQ (AMQP 0-9-1) and Kafka clients are written from the public
  protocol specifications, with no new dependencies. Plain TCP to a remote broker needs `TRELLIS_BUS_ALLOW_PLAINTEXT=1`.
  See docs/OPERATIONS.md "Message bus". CI runs the adapters against real RabbitMQ and Kafka (a non-blocking job for now).
- Sync: freshness signals, so a sync server that holds back or freezes data gets noticed. Each device seals a small
  confirmed-write mark into its encrypted batches and sends an empty encrypted heartbeat at least every 12 hours. Settings →
  Sync → "Last confirmed writes" lists each of your devices with the last time this device could verify it end to end, next
  to what the server claims. Sync warns when a device the server reports as active stays silent here, when a device that
  used to sync regularly freezes, or when your own changes don't reach your other devices (threshold adjustable). Without
  end-to-end encryption the list says the times are only the server's word.
- Link providers: creating tasks from `trellis://add`, `add-project`, `paste` and the JSON command's create is off until you
  pair an app (`trellis://pair?client=…`, a dialog you answer; Settings → Integrations → Link providers). Each app gets its
  own token (expires after 7, 30, 90 or 365 days, revocable, kept on this device only as a hash, never synced or exported),
  "Ask each time" (default) or "Add silently", create-only scope, at most 30 links a minute and 50 items a batch; created
  tasks record which app made them. The token goes back only to an app callback scheme, never to a web, script or file
  address. Updates keep the existing URL token. See docs/native.md.
- Sync server: a generic connect endpoint for future providers (`POST /v1/connect/:provider/:operation`). A provider is a
  declarative manifest (auth, operations, typed inputs, a mapping of `{from}` / `{const}` values only), with a built-in
  `custom` provider configured as data. Off by default per library; each connection has its own token (shown once, stored
  hashed, expiry required, optional project limit, revocable), optional HMAC signing with a 5-minute window and single-use
  nonces, Idempotency-Key replays, a per-connection rate limit, provenance and an audit entry; operations touch only
  records the connection created. `GET /v1/connect/openapi.json` describes it; server/README.md "Connecting a new provider".
- Tests: an exhaustive model check of the warm-standby failover rules (`server/test/n-ha-model.test.js`): every ordering of
  lease requests, renewals, expiry, partitions, crashes, restarts, promotions and bounded clock drift between two servers
  and a witness, about 1.4 million states in four scenarios, checking that at most one server takes writes, that epochs
  only rise and are never shared, and that acknowledged writes survive a failover (by the device re-push after it). Broken
  variants of the rules are each caught with a shortest counterexample. It found the three failover bugs under Fixed.
- CI: a visual regression check on pull requests (`scripts/visual.js`): 12 key views at desktop and phone width, rendered
  from the PR head and from its merge base on the same runner and diffed pixel by pixel; the report (base, head and diff
  side by side) is an artifact. It never fails on visual changes, only when a view cannot render. `--self-check` renders
  twice and expects identical pixels.
- CI: a coverage ratchet (`scripts/coverage.js`, the `coverage` job): line, branch and function coverage of `app/lib`,
  `app/js` and `server/src` from the server suite and the app unit tests, failing when lines or branches drop more than
  half a point below `scripts/coverage-baseline.json` (app/lib 98.3 % lines, server/src 93.2 %).
- Tests: a mutation tester (`scripts/mutate.js`, nightly in `.github/workflows/mutation.yml`) for the sync and failover
  core, and the tests it called for: mutation scores rose from 62–76 % to 89–99 % for hlc, seq-text, sync-delta, the
  witness and the lease/fencing code, and from 46 % to 73 % (sampled) for sync-merge. Equivalent mutants are listed in
  docs/testing.md.
- CI: the performance benchmark (`scripts/perf.js`) runs nightly and on demand (`.github/workflows/perf.yml`) with a
  summary table against the budgets; informative until a few runs show the runners' spread.
- CI: 148 more smoke suites take their browser from `app/test/browser-lib.js`, so they can run in any engine; Chromium-only
  checks (clipboard permissions, CDP, media permissions) are guarded per check instead of keeping a whole suite on Chromium.
  The Firefox / WebKit job now runs the 127 suites that pass in both engines (was 10), in four shards per engine; a manual
  `cross-browser-all` job runs every eligible suite to find more. The harness shows every list row in Firefox and WebKit
  (they leave `content-visibility: auto` rows out of `innerText`) through a constructed stylesheet that a strict CSP
  allows, and tracks script and fetch loads on `file://` pages, where Firefox reports no request events.
- Sync server: an optional witness for a primary / standby pair (`trellis-sync-server witness`, then
  `TRELLIS_SYNC_WITNESS_URL`, `TRELLIS_SYNC_WITNESS_TOKEN` and `TRELLIS_SYNC_WITNESS_LEASE_MS` on both servers). A primary
  takes writes only while it holds the witness's time-bounded write lease (else `503 standby`, reason `no_lease`, which
  devices already fail over on), and a promotion is refused while the old primary still holds it, so a network partition
  can no longer leave both servers taking writes. Without a witness the pair behaves as before.
- Cluster: the control leader snapshots the shared rate counts and abuse windows (`_shared-limits.json`, every
  `TRELLIS_CONTROL_LIMITS_SNAPSHOT_MS`, also mirrored to Lease followers), so a control fail-over keeps them instead of
  starting from zero.
- CI runs a curated subset of the smoke suites in Firefox and WebKit (`cross-browser` job; core render, editor, sync,
  accessibility, calendar, whiteboard). `TRELLIS_BROWSER=firefox|webkit` (default `chromium`) picks the engine for the
  suites that use `app/test/browser-lib.js`. The job is allowed to fail (`continue-on-error`) until it has run green:
  the subset is not yet verified in those engines (docs/testing.md).
- Per-deliverable SBOMs on every release: `trellis-web-<tag>-sbom.cdx.json` (the web app's pinned vendored libraries)
  and `trellis-sync-server-<tag>-sbom.cdx.json` (`node scripts/sbom.js --part web|server`), next to the full CycloneDX
  SBOM; the container image's SPDX SBOM is attached to the release too, with its own build-provenance attestation.
- Reproducible web build check: CI builds the PWA twice and compares every file's SHA-256 (docs/RELEASING.md).
- Fuzzing: new targets for the admin-passkey CBOR decoder (differential against a reference decoder, forged
  assertions), the inert-image rewrite of inbound mail and task sources, the account-export ZIP64 writer (strict reader
  plus `unzip -t`, `zipinfo` and Python's zipfile) and CalDAV iCalendar; new structure-aware strategies for the
  Markdown + DOMPurify sanitiser target; time budget per target (`--seconds`, `FUZZ_SECONDS`), `FUZZ_SEED` /
  `FUZZ_TARGETS` / `FUZZ_OUT`, and a nightly `fuzz` workflow that uploads failing inputs (docs/testing-fuzz.md).
- App lock: with encryption at rest on, the lock's passkey can now open the encrypted data on this device. A key derived
  from its WebAuthn PRF output wraps the data key next to the passphrase, which stays as the fallback. Adding it needs the
  current passphrase; changing the passphrase keeps it; removing the passkey removes it. Where the browser has no PRF
  support, passkey unlock stays hidden while the data is encrypted.
- Accessibility: task lists are screen-reader lists ("item 2 of 3, level 2") named after their heading; the calendar
  month view is an ARIA grid with one Tab stop (arrow keys, Home/End and PageUp/PageDown move between days); whiteboard
  shapes can be resized from the keyboard (Alt + arrow keys), and moves and resizes are announced.
- Sync: automatic syncs now show the "server restored from a backup" prompt too, as a banner that does not take focus,
  once per restore.
- Server admin: a Cluster tab on the control node (nodes, health, libraries; drain, weight, mark down, remove,
  rebalance, move and cancel-move, each confirmed and audited).
- Hosted service in a cluster: people on any node can accept organisation invitations and use the organisation; passkey
  challenges work once across the whole cluster; sign-up, sign-in, reset, invite and mail limits and the abuse controls
  count cluster-wide on the control node (set `TRELLIS_SYNC_ABUSE*` there too), falling back to per-node limits when it
  can't be reached. The admin console's Accounts and Billing tabs list every node's accounts and subscriptions.
- Hosted accounts: the account screen works from the app served on another origin or in a native shell
  (`TRELLIS_SYNC_SAAS_APP_ORIGINS`), with bearer sessions over CORS without credentials; passkeys only from listed https
  origins under the RP id.
- Organisations: removing a member, or leaving, also removes them from the organisation's shared spaces.
- Hosted accounts: links in account mails (sign-in, verification, invitations, organisation invitations, reset) open
  the listed app origin (`TRELLIS_SYNC_SAAS_APP_ORIGINS`) the request came from; billing mails link to the origin of the
  last sign-in. Other requests keep getting `TRELLIS_SYNC_PUBLIC_URL`; no other link target is possible.
- Organisations: a space membership joined with only the invite link is now tied to the account when the join was made
  while signed in, or once the person's device syncs with the server (`POST /v1/spaces/:id/link`), so removing them from
  the organisation removes them from that space too. Existing member tokens keep working.
- End-to-end encrypted spaces: when an organisation removes someone, the space is marked as needing a new key (shown on
  the members screen) and the first owner's or admin's device that opens it removes their key and rotates at once; a
  pending member is dropped. docs/SECURITY-MODEL.md explains the window that remains until then.
- Microsoft Planner: task notes sync both ways through the Planner description, written with its ETag (a conflicting
  change is read again and retried once); remote images stay held as for Microsoft To Do.
- "Download my data" uses ZIP64 for exports over 4 GB or with more than 65,535 files.
- Abuse controls now also cover publishing pages and creating webhooks.
- Billing: open invitations are billed as seats; organisation plans can raise members' own library limits
  (`memberLimits`); withdrawing an account deletion resumes the subscription; opt-in Stripe Tax
  (`TRELLIS_SYNC_BILLING_AUTOMATIC_TAX=1`).
- Billing for the hosted service (sync server, package p-billing; off unless `TRELLIS_SYNC_BILLING=stripe` with
  `TRELLIS_SYNC_SAAS=1`; docs/saas.md "Billing"): plans from a strictly validated JSON file
  (`TRELLIS_SYNC_BILLING_PLANS`, a built-in `free` plan), Stripe Checkout and Customer Portal through a built-in HTTPS
  client (no dependency; idempotency keys; keys from the environment or `_FILE`, never logged), a signed webhook at
  `/billing/stripe/webhook` (HMAC check with timestamp tolerance, constant-time compare, secret rotation, replay
  protection) handling checkout, subscription and invoice events, a grace period after a failed payment, then a downgrade
  to free with an e-mail; organisation subscriptions follow the member count; deletion cancels the subscription. Per-plan
  storage, data size, spaces, space members, devices and organisation limits are now enforced per account library. The
  app's Settings → Sync → Account gains a Plan part (upgrade buttons per plan and interval, "Manage billing"); the admin
  API gains `/admin/api/billing` (subscriptions, comp a plan, audited). In a cluster the routing proxy sends each webhook
  to the customer's node.
- Administration consoles on the server's admin page: Accounts (search, details, comp a plan, schedule or cancel
  deletion), Billing (mode, plans, subscriptions), Abuse (bans, reports) and Status (post, update and resolve incidents and
  maintenance), shown only for the features the server has (`GET /admin/api/features`), under the page's strict CSP with
  every value rendered as text.
- Hosted service edge (sync server; all off by default; docs/OPERATIONS.md "Hosted service: status page and abuse
  controls"): a public status page (`TRELLIS_SYNC_STATUS_PAGE=1`; HTML without script in light and dark, JSON and an Atom
  feed; component states including each cluster node's readiness by id, uptime over 24 hours, 7 and 90 days from
  per-minute samples, incidents and scheduled maintenance posted by administrators and audited; `TRELLIS_SYNC_STATUS_PATH`
  to move it); abuse controls (`TRELLIS_SYNC_ABUSE=1`) with sliding-window limits per address and per /24 or /56 network
  for sign-up, sign-in, password reset, invites, publishing and webhook creation, temporary bans with an admin API,
  disposable and allow / deny e-mail domain lists, optional proof-of-work challenges solved in the browser instead of a
  third-party CAPTCHA, and `trellis_abuse_*` metrics; and "Report abuse" on published pages, with reports kept for the
  operator, who can dismiss them or unpublish the page.
- Hosted accounts for running Trellis Sync as a service (off unless `TRELLIS_SYNC_SAAS=1`; docs/saas.md): self sign-up
  with e-mail and passphrase (scrypt) and e-mailed verification and reset links, optional passkey sign-in, HttpOnly
  `SameSite=Strict` cookie sessions with CSRF checks, one personal library per account with a random id, device
  credentials registered from the account; organisations with e-mail invitations (signed, expiring, single use), owner /
  admin / member roles, removal, ownership transfer, seats, a `free` plan and linked shared spaces; the GDPR export (ZIP)
  and account deletion with a 7-day grace period, then a hard delete of data, index entries, attachments and created
  spaces; `trellis-sync-server account list | export | delete | cancel-delete` and `/admin/api/accounts`; cluster routing
  of account requests. In the app, Settings → Sync → Account appears when the page's own server runs hosted accounts.
  Billing plugs in through `accounts.limitsFor` / `setLimitsProvider` / `seats` / `onEvent`.
- OmniProject hub (docs/integrations/omniproject.md): a task source `omniproject` that brings in the items assigned to you
  in Jira, ServiceNow, SAP and OmniProject's other connectors as linked tasks ("Jira via OmniProject", with a link back),
  keeping only id, title, status, due date and link; the hub's connectors and projects; reminders sent through
  OmniProject's notification routing, with the Automation Slack webhook as fallback; a signed webhook address that
  refreshes the source when OmniProject reports a change; Settings → Integrations → OmniProject. Write-back is ready
  but today's OmniProject refuses changes from API tokens. A spec for a Trellis connector on the OmniProject side:
  docs/integrations/omniproject-connector-spec.md.
- Microsoft 365 and Google Workspace for organisations (optional, off until configured; docs/integrations/microsoft-365.md
  and google-workspace.md): a connection held by the sync server (OAuth with PKCE, tokens kept and refreshed on the server,
  never returned); Outlook calendar two-way for tasks with due dates; OneDrive, SharePoint and Google Drive file links
  (task menu → Link a cloud file); starred or labelled Gmail to Inbox tasks; push instead of polling for Microsoft To Do
  (Graph change notifications) and Google Calendar / Drive (watch channels), renewed before they expire; the daily digest
  and reminders posted to Microsoft Teams or Google Chat; admin sign-in with Entra ID (single- or multitenant, with the
  tenant checked) or Google (limited to a Workspace domain with `TRELLIS_SYNC_OIDC_HOSTED_DOMAIN`). Settings →
  Integrations → Microsoft 365 and Google Workspace.
- Nextcloud and CalDAV (wave Q): Login Flow v2 sign-in; task lists (VTODO) and one calendar per account sync both ways
  with ETags and sync tokens; link Nextcloud files to tasks; daily backups to a Nextcloud folder; a Deck source from the
  same sign-in; reminders and a daily digest in Nextcloud Talk (signed bot) or Matrix; any other CalDAV server such as
  Open-Xchange. Sign-in presets `TRELLIS_SYNC_OIDC_PRESET` (keycloak, nextcloud, proconnect) and
  `TRELLIS_SYNC_OIDC_CLAIMS`; `TRELLIS_SYNC_NEXTCLOUD=0` turns it all off. See docs/integrations/nextcloud.md and
  docs/integrations/opendesk-lasuite.md.
- Public API `/api/v1` (off unless `TRELLIS_SYNC_PUBLIC_API=1`): personal access tokens with scopes (`tasks:read`,
  `tasks:write`, `projects:read`, `projects:write`, `tags:read`, `comments:read`, `comments:write`, `webhooks:manage`),
  expiry and last use (shown in Settings and the admin page); tasks, projects, tags, comments, search and webhooks with
  cursor pagination, ETags and If-Match, idempotency keys, RFC 9457 problem details, per-token rate limits, a CORS
  allowlist and audit entries. OpenAPI 3.1 at `/api/v1/openapi.json`; docs/api/README.md.
- Outgoing webhooks are turned off after repeated failed deliveries (`TRELLIS_SYNC_HOOK_DISABLE_AFTER`, default 3).
- Government sign-in presets for server administration: GOV.UK One Login (`private_key_jwt`, vectors of trust,
  userinfo, back-channel logout), EU Login, FranceConnect, and Keycloak-broker presets for BundID / the German eID and
  SPID / CIE, with eIDAS level-of-assurance mapping and a minimum level (`TRELLIS_SYNC_OIDC_PRESET`,
  `TRELLIS_SYNC_OIDC_MIN_LOA`). See docs/integrations/government-uk.md and government-eu.md.
- GOV.UK Notify for e-mail reminders and digests, and text message (SMS) reminders and digests
  (`TRELLIS_SYNC_NOTIFY_API_KEY_FILE`, `/v1/integrations/govuk-notify`).
- Sync server warm standby (high availability, step 1): `GET /ready` (and `ready`, `role`, `epoch` in `/v1/health`); a
  second server with `TRELLIS_SYNC_ROLE=standby` (or `trellis-sync-server standby --from URL`) copies the primary through a
  token-protected replication API (`TRELLIS_SYNC_REPLICA_TOKEN`) and reports its lag; `trellis-sync-server promote` or the
  admin page's Availability tab promotes it; epoch fencing (`TRELLIS_SYNC_PEER`, `X-Trellis-Epoch`,
  `X-Trellis-Min-Epoch`). See docs/OPERATIONS.md "High availability (warm standby)".
- Apps: an optional backup server address in Settings → Sync; syncs fail over to it when the main server stops answering
  or is a standby, show "Synced through the backup server", and go back with "Use the main server again" once the main
  server is the primary again. Devices remember the highest server epoch and refuse an older server.
- docs/SCALING-PLAN.md: the plan for step 2, one library per node.
- Operations (package o-ops):
  - Prometheus metrics on a separate, token-protected listener (`TRELLIS_METRICS`, `TRELLIS_METRICS_ADDR`,
    `TRELLIS_METRICS_TOKEN[_FILE]`); fixed-list labels with series caps.
  - Request ids (`X-Request-Id`, `rid` in log lines; trusted only from the proxy) and optional OTLP traces
    (`TRELLIS_OTLP_TRACES_URL`, `_SAMPLE`, `_AUTH_FILE`).
  - A graceful SIGTERM drain (`TRELLIS_SHUTDOWN_GRACE_MS`, default 20 s; `/ready` answers `503 draining`; live streams
    get a reconnect hint). `server.js backup` records `_backup-status.json` for the backup-age alert.
  - SLOs (99.9 % sync availability, p99 < 300 ms) with multi-window burn-rate alerts, 32 alerts with runbooks
    (docs/RUNBOOKS.md), Alertmanager routes, five Grafana dashboards and a Compose observability profile
    (`deploy/observability/`, `server/docker-compose.observability.yml`).
  - Helm chart `deploy/helm/trellis` (modes single, ha, cluster) and rendered manifests `deploy/k8s/`, validated against
    the Kubernetes 1.31 schemas and run on k3s.
  - Compose files for ha (`docker-compose.ha.yml`) and cluster (`docker-compose.cluster.yml`).
  - A container release workflow: multi-arch image on GHCR, Trivy gate, cosign keyless signature, SBOM and provenance
    attestations (docs/OPERATIONS.md "Verify the image").
- Sync server cluster (scaling step 2): `trellis-sync-server proxy` (a routing proxy that sends each request to the node
  holding its library: tokens and secrets through a hash index the nodes publish, publish links, space joins, pairing,
  CalDAV / WebDAV; health checks of each node and its standby), `trellis-sync-server control` (the node map, library moves
  with a short write pause and no data loss, drain, rebalance, the admin page and single sign-on across nodes, leadership
  by a file lock or a Kubernetes Lease) and `trellis-sync-server cluster …` (init, add-node, move, drain, rebalance,
  status, history). A server becomes a node with `TRELLIS_NODE_ID`; nothing changes without it. See docs/OPERATIONS.md
  "Cluster" and docs/SECURITY-MODEL.md §5e.
- `scripts/loadtest/`: a dependency-free load tester (steady sync, burst after an outage, pairing, attachments, event
  stream soak; open-loop arrivals; several worker machines with one aggregator) and docs/CAPACITY.md, the capacity model
  with this machine's measurements.
- Terraform / OpenTofu (package o-tf, `deploy/terraform/`, provider matrix in its README):
  - Modules: `trellis-vm-cloudinit` (the hardened Compose setup as cloud-init, roles single / primary / standby,
    nightly rclone backups, keys-only SSH; for on-prem targets ufw and a virtual IP with `trellis-vip`, which checks
    for a duplicate address before taking it), `trellis-k8s` (the Helm chart with a write-only Secret, optional
    Traefik, cert-manager, ClusterIssuer and backup CronJob) and `k3s-cloudinit`.
  - Examples: AWS (EKS, EC2), Google Cloud (GKE, Compute Engine), Azure (AKS, VMs), Hetzner, OVHcloud, DigitalOcean,
    Scaleway, STACKIT, IONOS, Open Telekom Cloud, OpenStack / Sovereign Cloud Stack, Proxmox VE, XCP-ng (Xen
    Orchestra), VMware vSphere and bare metal (cloud-init files applied by hand, from a seed ISO or over SSH; k3s on
    existing servers; the chart on an existing cluster). Each has single and HA layouts with a promote script, backups,
    TLS, a state backend example and `terraform test` suites with mock providers (`scripts/tf-check.sh`).
- `node scripts/test-all.js` (`npm run test:all-tiers`): every test tier the machine can run (unit, smoke shards in
  parallel, server, build, fuzz, regex lint, typecheck, deploy, containers, k3s, Terraform, load-test smoke, HA chaos)
  with a summary table, `--only`, `--skip`, `--fast` and a `--json` report; tiers that cannot run are skipped with the
  reason. docs/testing.md lists the tiers and what CI runs; CI has a manual "All test tiers" run.
- Property-based and model-based tests of sync and merge (docs/testing.md "Property-based and model-based tests"). A
  zero-dependency property harness (`scripts/prop/prop.js`: seeded generators that compose, shrinking to a minimal
  counterexample, `PROP_SEED` / `PROP_RUNS` / `PROP_ONLY`, and a reproduce line on failure) drives app/test/sync-props.test.js:
  the hybrid logical clock (monotonic, causal, clamped), the merge laws (commutative, idempotent, associative up to the
  operation-time bump), convergence in any delivery order, no lost writes, deletes that win and never come back, delta
  sync = snapshot sync, seq-text convergence and intent, the tombstone collection watermark and clamping of future times,
  all on Trellis-shaped records with hostile strings and clock skew. An explicit-state model checker
  (`scripts/prop/model-check.js`) explores every interleaving of 2 or 3 replicas with bounded edits and deletes over a
  network that reorders, duplicates and drops messages (app/test/sync-model.test.js), with a larger bound in the nightly
  fuzz run. Deletes stay whole-record by decision: the one case the checker found where a second delete
  can be undone by a per-field merge of edits the deleting device never held is documented in app/CONTRACT.md "Deletes"
  and pinned by SMC-K1.

### Security
- Security audit fixes (docs/SECURITY-MODEL.md "Security audit fixes (December 2026)"), each with a regression test:
  - Encrypted sync (the e2e library and e2e spaces) never falls back to the plain snapshot exchange; with no sealed
    exchange the sync stops.
  - Signed answers v2 bind each answer to the request's credential and the HA epoch; pinned devices that see v2 refuse v1.
  - Server: lock-outs hold under concurrent guesses; a credential that must prove possession is refused over Basic under
    every policy; secrets made with a device credential go with the device; file answers come from one open file; more
    secret routes and token prefixes are redacted in logs; quotas, device and organisation limits are taken under locks;
    the `__Host-` account cookie only over https; password reset timing no longer reveals whether an account exists.
  - Spaces: prototype-named ids refused, role changes end live streams at once, attachment changes follow project roles,
    e2e spaces stop reporting delivery counts, sealed comments are capped, and a space's budgets follow its owner's plan.
  - Integrations: the workspace token goes only to its own host, stored secrets stay with their origin, task-source host
    names are checked on every call, and webhooks and e-mail in refuse or strip control characters.
  - App: remote images inside spaces wait for a click in every renderer (whiteboard notes, transclusions, view cells,
    history, PNG export); share-target POSTs add nothing until Add; the "removed from sync" notice needs this tab's own
    wipe record; the plug-in bridge checks own properties; no-network plug-ins run in a worker.
  - App records: ids with markup characters or whitespace are refused at every entry point (Store, delta sync, backup
    import, server), and field types are enforced at the Store; one bad record can no longer stop the screen drawing.
  - Two-click confirms keep their armed state in memory; space and sharing actions run only from the app's own panels;
    a member's role change needs a confirm click.
  - Spaces: remote attachments, covers and PDF embeds wait for a click.
  - Content Security Policy: exact pinned CDN files instead of whole hosts; the desktop shell drops `'unsafe-inline'`.
  - Mermaid 10.9.1 → 10.9.8, loaded lazily with strict settings, label markup passed as text, and its SVG sanitised
    before insertion (tracked in VENDOR and the SBOM).
  - Command line: shell completion treats names as data and quotes its replies.
  - Android: app-data backup and device-to-device transfer are off.
  - Deploy: the Caddyfiles drop a client's request and trace ids; the Helm chart documents the ingress-nginx equivalent.
- Security audit follow-up: the residuals of the audit fixes (docs/SECURITY-MODEL.md "Residuals closed"), each with a
  regression test:
  - Digest and reminder mail need a confirmed address (`/v1/integrations/email/verify` and `/confirm`); otherwise
    `403 mail_unverified`. Settings → Integrations → Email has the confirm step.
  - Tokens made before device tags are listed under Settings → Sync → Devices and can be removed there or with a device;
    `TRELLIS_SYNC_LEGACY_TOKEN_DAYS` retires them (default `0`, off).
  - Signed answers v1: `TRELLIS_SYNC_SIG_V1` (off for a new data directory, on for an existing one, recorded in
    `_transport.json`). Cookie sessions sign their session id. The app and command line always ask for v2.
  - Outgoing webhooks, the before-hook, Nextcloud, OmniProject and websocket targets are checked again when called.
  - The request id in logs is always the server's own; `TRELLIS_SYNC_UPSTREAM_IDS` and `TRELLIS_PROXY_UPSTREAM_IDS` log a
    proxy's id as `upstream_rid`.
  - Attachments are served only while a visible record lists them by id.
  - Remote attachments on imported or connector records wait for a click outside spaces too; the app sends no referrer.
  - Follow-ups to the audit fixes: a Zettelkasten note's source (author, title, year…) is kept by the record checks; an
    old cached answer made for another of the page's credentials is treated as a stale copy (retried), not as an
    interception; the page Share dialog's guest invite works again under the own-panel rule.
  - A primary makes its server identity key when it starts, and a new or rotated key reaches a standby at once: with v1
    signatures off a new primary made its key only on first use, after a standby's first copy, so a promoted standby
    showed another identity and devices could not sync through it.
- DOMPurify 3.5.0 → 3.5.1, a sanitiser hardening release: option copies that the browser mirrors into `<selectedcontent>`
  during in-place sanitising are now cleaned too, and the root element is no longer cloned and hoisted. Vendored copy, CDN
  pin and SRI hash (`app/index.html`, `scripts/build-web.js`), `package.json` and the lockfile all move together. The
  tarball matches the registry's published integrity.
- Shared spaces, project guests: enforced on the server. A guest reads its project only through routes that return a
  fixed list of task fields; every other route (sync, search, pages, files, history, chat, exports, the API) stays denied,
  and other ids answer the same 404 as missing ones. Revoking the share or the guest ends access at once.
- Shared spaces, turning on encryption: owner only, refused while guests, people waiting or published items exist; every
  invite is revoked and every plain file of the space is deleted from the server except its membership file. Plain writes
  and replays are refused afterwards; there is no way back to plain. Backups made before the switch still hold the plain
  copy (docs/SECURITY-MODEL.md 5b⁗).
- Shared spaces, re-joining after a restore: member tokens kept in the personal library are sealed under a key derived
  from the sync encryption key and are written only while sync encryption is on. Re-joining a plain space replaces the
  token (the old one stops working); an encrypted space admits the restored device only after an admin's device lets it in.
- Shared spaces, review fixes. A re-joined membership keeps its ties to the library, the device and the recovery-phrase
  sign-in it came through, so an organisation removing the person, removing that device or turning the phrase sign-in off
  still ends it; on the library's own server it is also tied to the restoring device. Two re-joins with one token can no
  longer both succeed. A write whose body was still arriving when the owner turned on encryption is refused instead of
  putting a readable copy back on the server, and the server never stores a readable copy of an encrypted space's library,
  whoever writes it. The app checks a space with its server before uploading a plain file to it. A guest's 60 new tasks an
  hour can no longer be exceeded with a burst of parallel requests. A person page another member made first, posing as
  someone, is not shown as that person.
- Sync server and app: protection against an attacker in the network path, even one with a valid certificate (a TLS
  inspection box, a rogue CA). The server has an identity key (`DATA_DIR/_server-key.json`, or
  `TRELLIS_SYNC_SERVER_KEY_FILE`; `trellis-sync-server key init | show | rotate`) and signs every sync answer and every live event
  frame, bound to the request's own nonce. The app and the `trellis` CLI pin that key per server address, the first time
  or through pairing, and stop with a clear alert, never a wipe, on an unsigned, altered or replayed answer. Key rotation
  is followed automatically through a statement both keys signed; any other key change needs the user to compare
  fingerprints (shown in Settings → Sync → Server identity, on both pairing screens and on the admin page). Device
  credentials are bound to a non-extractable key on the device: each request carries a signed proof covering method, path,
  body, time and nonce, so a token copied off the wire is useless (`TRELLIS_SYNC_REQUIRE_PROOF`, default `enrolled`;
  existing devices bind themselves after their next signed answer). HSTS is sent for two years whenever the request is
  known to be https, with preload only on request (`TRELLIS_SYNC_HSTS_PRELOAD=1`). Authenticated requests over plain http
  from public addresses get `426 https_required` (`TRELLIS_SYNC_ALLOW_HTTP=1` to allow them). A device keeps one proof key
  per server identity, so failover to a backup and moves between cluster nodes that share the key file keep working; a
  standby's 503 for the key document counts as an outage, not as an older server. A cluster node refuses to start without
  `TRELLIS_SYNC_SERVER_KEY_FILE` (or when the file is missing): make it once with `key init --file` and give every node the
  same file (the Helm chart's Secret now needs `server-key` in cluster mode; the Compose cluster shares it through a volume).
  See docs/SECURITY-MODEL.md 5h.
- Sync: end-to-end encryption is on by default for remote sync providers (a sync server that isn't on this device, WebDAV,
  Dropbox, OneDrive, Google Drive and connectors). Setting one up asks for a sync passphrase in the same flow, or offers to
  join a library that already has one; nothing syncs until you choose. Skipping takes an explicit "Continue without
  end-to-end encryption" with a plain consequence and a confirmation, and a "Not end-to-end encrypted" marker then stays in
  sync status, settings and shared spaces. Existing unencrypted remote setups get the choice once. Local folders and servers
  on this device are unchanged.
- Red team (December): a malicious direct-sync peer could make an honest device delete records by signing a forged
  tombstone watermark and answering with a pruned snapshot (PEER-01, high). A peer's watermark is now bounded by the
  clock and trusted only up to what its owner has signed, and coming back from the stale state never deletes a record just
  because the snapshot lacks it.
- Sync server: one inbound gate checks every request before any handler runs (method, URL, encoding, control characters,
  query keys, headers, content type, size, then each route's body schema with unknown keys and prototype keys refused);
  live-channel and signalling messages have one schema per type. A route-coverage test fails if a route has no schema.
- App: one shared validator (`app/lib/inbound.js`) checks every outside input where it arrives (deep links, launch
  parameters, native events, window and tab messages, push data, the share target, files, drops and pastes, sync and
  backup data, the live channel, peer frames, AI and integration answers); a coverage test fails on an unchecked listener.
  The URL scheme has its own allow-list gate before every action.
- Sync server: a capture upload made of many tiny multipart parts could stall the server for over a second from a
  capture-only token; parts are now capped (`TRELLIS_SYNC_MULTIPART_MAX_PARTS`, default 1000, 413) and the e-mail parser
  reads parts one at a time. Uncaught exceptions now log and exit for the supervisor to restart; a live-channel ping can no
  longer leave an unhandled rejection. Wrong tokens on `/v1/health` count towards the auth-failure limit.
- Sync server: generated links no longer trust an unknown `Host` header; without `TRELLIS_SYNC_PUBLIC_URL` a Host must name
  this server or be listed in the new `TRELLIS_SYNC_ALLOWED_HOSTS`, else links use localhost.
- App: a space member could plant a zero-click tracking image with a protocol-relative address (`//host/x.png`); every
  image is now held unless it resolves to this page's origin or localhost, in notes and in the editors.
- App: the static page's Content-Security-Policy no longer allows inline scripts (its two inline scripts are allowed by
  hash, checked by a test); `data:` is gone from object-src and frame-src. Plug-ins load their code as blob: scripts.
- App: notification clicks, icons and badges accept only same-origin addresses, and Complete / Snooze only call a sync
  server this device subscribed with. Tokens and ids use crypto randomness with no `Math.random` fallback. A forged
  sign-in redirect can no longer cancel or finish a Google sign-in. The idle app lock engages when the page returns from the
  back/forward cache or comes back into view, not only on the next timer tick.
- Android: app data is excluded from cloud backup and device-to-device transfer (`mobile/scripts/setup-native.js`).
- Inbound mail and task sources (NET-02): remote images could still load from an embed line whose address held a
  `"`, `]` or more than 2048 characters, from two links joined into an embed once their titles were removed, or from
  `!\[` inside a link label (the Markdown renderer unescapes it); such images are now written `\!\[`, which shows the
  same text, and titles never span lines.
- App regular expressions no longer backtrack super-linearly (ReDoS) on crafted imports, synced notes, Markdown, e-mail
  addresses, colours or queries: overlapping runs split or made possessive; `npm run lint:regex` (eslint-plugin-regexp
  no-super-linear-backtracking over app/ and server/) runs in CI.
- The document parser (app editor and the server's document conversion) no longer takes quadratic time on runs of `[`,
  `[[` or `![` (100 KB took 12 s): link text, wiki links and image alt text are found from an index of the brackets,
  with the same results (checked against the old patterns on 450,000 random inputs).
- Notes with raw HTML no longer keep forms, buttons, frames or embeds when the Markdown libraries are loaded (the fallback
  renderer already dropped them); found by the browser fuzzer once it ran with DOMPurify, as users have it.
- Very deeply nested HTML is shown as text before DOMPurify parses it too (it took seconds per paste before).
- No regular expression is built from user text any more: LIKE (`%`, `_`) and `*` filters use a linear wildcard matcher
  (`Filter.wildcard`) instead of `.*` regexes that backtracked polynomially on crafted filters; citation-style locator
  terms, page ids in backlinks and block ids from links are escaped or compared as text (test regex-safety).
- Input-sanitisation audit (tests `server/test/input-safety.test.js` ISF-01…09, `app/test/input-safety.test.js` ISA-01…03):
  - Inbound e-mail (forwarding services and the IMAP watcher), link previews and CalDAV request bodies no longer stall the
    server: tag-stripping and embed-title patterns that took seconds to hours on a body of repeated `<`, `](`, `<meta `,
    `<!--` or `<prop-filter ` are linear now, and the text is cut to its kept length before any of them run.
  - The IMAP client caps what one command's answer may hold in memory (literals and untagged lines), so a mail server that
    keeps streaming is disconnected instead of running the process out of memory.
  - The static web app's folder redirect is built from the resolved folder, so `//other.site/..%2Fjs` can't become an
    off-site redirect.
  - A malformed `%` escape in a page, context or CalDAV path is a 400, not a server error.
  - Backup restore refuses a backup whose files (or folders) are symbolic links.
  - Task sources follow a "next page" link only on the same address as the source, so a hostile self-hosted server can't
    send your token to another host.
  - A task title or comment such as `[x](https://a/(https://b/style=…)` no longer nests a link inside another link's address
    (a shared-space member could cover the screen with an invisible link).
  - CSV exports (database grid, Mindwtr, Todoist-style, OpenProject) write a cell that starts with `=`, `+`, `-` or `@` with a
    leading `'`, so a title can't run as a spreadsheet formula; plain numbers are unchanged.

### Fixed
- Mail capture (IMAP): an empty literal (`{0}`) in a server response took no place in the list of literals, so every
  later literal in that response was read under the wrong index. The watcher's own reading was not affected (it takes
  the last non-empty literal), which it keeps. Test W13I-14; found by the new `imap-reader` fuzz target.
- Mail capture (IMAP): the response reader copied everything it had buffered on every chunk and searched each line from
  its start again, so a server that sent a long line a byte at a time made the reader do quadratic work (25 s for a
  512 kB line). It now keeps a buffer that grows by doubling and goes on searching where it stopped: the same line
  fails in about 0.2 s, and responses split at every byte read the same as in one piece. Test W13I-15; the
  `imap-reader` fuzz target no longer feeds over-long streams in 4 kB chunks to stay fast.
- App: on the whiteboard, an AI action with AI not set up showed "AI is not available: {why}", braces and all; the
  toast now gives the reason. The Plane home widgets labelled tasks with no assignee "Leave empty: unassigned" and tasks
  with no project "No project (Inbox)", texts meant for a form; they now read "No assignee" and "No project". Tests:
  I18L-04 (a call whose text has a placeholder passes the values; fails without the fix), I18L-02.
- App: "Generate" for a new sync passphrase could, rarely, fill in six words that the page then refused as containing
  a name, when a known name (a library, a device, an e-mail's user name) appeared only across two words ("alice" in
  "camera-license"). The generator now draws again until the page accepts the phrase; the name check is unchanged. The
  random case also made LCR-07 fail now and then. Tests: LCR-07 (fails without the fix), l-crypto smoke.
- Tests: the upgrade suite (k-upgrade) began failing once its frozen fixtures were more than seven days old, because
  the page auto-archived their done tasks and dropped due reminders; the page now runs on a clock pinned to a minute
  after the fixtures were made. Outside Chromium, a browser context that allows service workers no longer gets the
  test harness's CDN route, since request interception kept the service worker from controlling the page in Firefox
  (platform.smoke.js).
- The banner shown when a security file fails to load (`sec.broken*`) printed raw keys: once the app seals itself the full
  English catalogue never loads, so those strings are now in the start-up English core. Tests that drew a project view,
  opened the drawer or the area dialog now wait for the lazy groups that draw them (list-markup LM-04, net-sec NS-03,
  wave9-data W9D-08), wave9-pages W9P-01 waits for the debounced save, and locales/en.json follows the catalogue's order
  again after the merges (parity).
- The Upcoming greeting showed a raw key after midday when the full English catalogue could not load: only "Good
  morning" was in the start-up English core. The afternoon, evening and night greetings are now there too (startup-lazy
  SLZ-06 failed after 12:00).
- The New area and Edit area dialogs lost their "Inside" (folder) choice when the project pages had not loaded yet: the
  dialog opens once that group arrives, but the choice was added straight away, before the dialog existed. It is now added
  after the dialog opens (startup-lazy SLZ-04b; wave9-data W9D-08 failed in Firefox, WebKit and the bundled build).
- Tests: d-collab DCOL-02 counted a space sync still running from the first 30 s tick as a second tick on slow CI
  runners; it now waits for that request to finish. DCOL-01 records the editor's write requests from before the edit, so
  a request the save itself starts is caught (and reported with its stack) too.
- Space chat: when the chat redrew before Send (its messages finishing loading, a new message arriving, a sync), a file
  picked in the composer was dropped, so the message went without it, and the text being typed was wiped. Both are now
  kept, with the caret and focus, and put back into the redrawn form; picked files stay until the message is sent.
- Passphrases: a passphrase made with "Generate a passphrase" (encryption, changing the sync passphrase, the app lock) was
  emptied from both fields by a Settings redraw that landed just after it, such as a lazy section or a server answer
  arriving; typed text already survived those. Generated text now counts as typed, and the "write it down" note stays.
- Start-up: opening or reloading the app on a page another script adds (such as #tomorrow) could leave the page's
  header (title and quick add) empty when the library took a moment to open; the header is now drawn once the page is
  known.
- Tests: the browser smoke suites wait for the condition they check instead of a fixed time in the places that failed
  under load or in Firefox and WebKit (redteam-client RTC-02c, wave10-ai W10A-01, l-crypto LCS-02, edgeless-live
  ELV-01, collab COLL-04 / COLL-06c, wave9-data W9D-03, integrations-extra GX-S03, wave9-ui W9U-03, wave11-notes
  W11N-02), and about 400 fixed sleeps in 34 suites became condition waits (5,055 → 4,647). RTC-02c's stray request
  came from the test helper `UX.roundTrip`, which parsed the note into the live page and so fetched its images; it now
  parses into an inert document. New shared waits in `app/test/wait-lib.js` (`until`, `value`, `poll`, `settle`;
  `until` lets a queued redraw finish before it returns), re-exported by `browser-lib.js`; every browser context now
  answers the app's pinned CDN libraries from `app/vendor`, so no suite depends on the real CDN. `scripts/run-tests.js
  --repeat=N` runs suites N times and reports each that failed in any run, `--stress[=W]` runs them beside W busy
  processes, and `--sleeps` counts the fixed sleeps left (docs/testing.md "Finding flaky suites", "Waiting").
- Sync: a task, project or page trashed in the same millisecond as its last edit, or trashed on a device whose clock runs
  behind the device that made that edit, came back at the next sync (the very version it trashed undid the delete). A
  trash now takes an `updatedAt` 1 ms past the version it trashes. Found by the new merge property tests.
- Sync: a restore made on a device whose clock runs behind the device that trashed the item was undone at the next
  snapshot sync, while delta sync kept it restored, so devices could disagree. A restore now takes an `updatedAt` 1 ms
  past the trash it undoes.
- Sync: a delete made after seeing every edit could still be undone when two devices had merged the same edits in a
  different order: one held the deleted version under a newer timestamp (a merge's 1 ms bump), and that copy passed for a
  concurrent edit. The delete window now compares the copies' contents without that timestamp. Found by the new sync
  model checker.
- Sync: merging a page whose body held a very long run of spaces, tabs or blank lines took seconds on every device and
  on the server (two regular expressions in the block splitter backtracked quadratically); it is linear now.
- Attachments over 5 MB couldn't be stored in Safari Private Browsing or other WebKit sessions that keep no data: the
  device's large-file store saved each 4 MB chunk as a Blob, which WebKit refuses to put in IndexedDB there. Chunks are
  now stored as bytes (chunks already stored as Blobs still open), and turning encryption at rest on or off reseals them
  the same way. Found by the Firefox / WebKit run of wave7-data, wave10-data, wave12-notes and redteam-crypto2.
- Forecast, Planning and Outline: the selected day, the selected journal item and the held outline row drew white (light
  theme) or near-black (dark theme) text on the pale accent background, below the WCAG contrast minimum; they now use the
  accent colour, as other selected items do (k-a11y KA11Y-01 / KA11Y-04 on the Forecast page).
- Settings: a redraw started by a lazily loaded file could wipe a field being typed into in Safari and other WebKit
  browsers (seen on Settings → Sync → turn encryption on: the passphrase lost its first characters). The "wait while
  typing" rule only held when no event was being handled, and WebKit still reports a finished event (a script's load, a
  keystroke) to the code that runs after it. It now holds for everything except a click or key that is being handled, and
  any redraw that does happen puts the typed text, caret and focus back.
- Settings → Import: choosing a Jira, Linear or Asana file could do nothing when the page redrew just before (more often in
  WebKit): the importer adds its file input after the step that puts kept file inputs back had already run. That step now
  runs after every other, including those of files loaded later (`AFTER_LAST`).
- Settings: redraws after background work are batched into one per frame. Opening Settings → Sync redrew the whole page
  about 80 times in a second as its sections and server answers arrived; it now redraws a handful of times. A click or key
  still redraws at once.
- Live sync: a change made while a device's live channel was closed (for example while it reconnected after getting its
  own credential on first sync) was not picked up until the next scheduled sync. The server's `hello` event now says when
  and by which device the space last changed, and a device that missed that change runs one catch-up sync on reconnect.
  Writes that change nothing are not counted, so reconnecting does not cause needless syncs.
- Shared spaces (end-to-end encrypted): the clean-up of removed-item markers (a removed checklist step or page block)
  never ran in a browser, only in Node: `spaces-e2e.js` looked its libraries up on `globalThis`, where a classic script's
  top-level `const` is not found, so no device stated what it had applied and nothing was ever collected. It runs now.
  The rule is unchanged: a marker goes only after every counted device, viewers included, has stated that it applied
  the removal (spaces-e2e E2E-11, SPE-04, SPE-05). Whole-record deletion is not affected. Not covered by a browser test:
  page-block markers, removed members, key rotation during collection, and a device silent for more than 90 days (the
  documented residual: an item it still holds can come back).

- Week start: every view now reads it through one function (`calWeekStart()`), which allows Sunday, Monday or Saturday.
  Before, a Sunday start reached saved filters and quick add as Monday, a Saturday start reached the Planned view as
  Monday, and a stored value outside those three was used as it stood by reports and month grids while the calendar fell
  back to Monday (fixes-ui FX-20, arch ARCH-7).
- AI: an error answer whose JSON body is `null` showed "Cannot read properties of null"; it now shows the provider error
  with the HTTP status. Five AI strings ("Thinking…", "Discard", "Generate" and two error messages) showed their key
  ("errHttp") since the start-up trim moved them out of the embedded English catalogue; they have their English again
  (wave9-ai W9A-20), and `app/test/lazy-strings.test.js` fails when a script shows such a string without its English.
- Code map: 60 names declared inside a block (`if (typeof window …) {` in `js/tasks/time-tracking.js`) were listed as
  globals that no other script can reach; block-scoped declarations are no longer listed (codemap CODEMAP-9).
- CI: a smoke suite that fails is run once more. Failing twice fails the job; failing then passing is listed as flaky
  in the log and the job summary (`scripts/retry-lib.js`, `--no-retry` turns it off). The smoke shards' 30-minute limit
  now covers the tests only (a slow browser install had cancelled passing shards), and the coverage job names the
  failed tests.
- Sync server: `GET /v1/health` reads the replica token after `bearer` in any letter case, as every other route does.
- Tests: the shared-space background sync (every 30 s) read its test switch only when the app started, so a suite that
  turned timers off afterwards could still be synced mid-test; DCOL-01 failed that way on slow CI runners. The switch is
  now read at each tick (DCOL-02).
- Sync server, warm standby with a witness: a write that passed the lease check and then waited (a slow upload) could
  commit after the lease ran out, while the witness had already handed the lease to a promoted standby. Every commit now
  re-checks the lease (`503`, reason `no_lease`).
- Sync server: after a promotion, the app restarted in place could lose the lease it had just taken, because the old
  app's release could reach the witness after the new app's request; the restart no longer releases it.
- Sync server, pair without a witness: a fenced server that was promoted again could reuse the other primary's epoch; it
  now starts above the epoch it was fenced by (`promote` and `standby` alike).
- Desktop: `serde_json` 1.0.157 (RUSTSEC-2026-0649, RUSTSEC-2026-0650).
- Shared spaces: a space joined on the desktop or mobile app is now tied to the hosted organisation's library (it read
  the web page's server setting, which is empty there, so an organisation's removal never reached such members). The
  tie is tried when a space is joined or opened and after a personal sync, no longer every minute, and backs off after
  a server error.
- Sync server: a task date that does not exist (`2026-02-31`, `T25:00`) is refused with `400` on every way in (the
  REST API, the broker, Taskwarrior and `.ics` imports), not only at CalDAV import.
- Sync server cluster: the control node's shared-limits snapshot was rewritten and fsynced every 5 s even when nothing
  changed (its own time was part of the comparison); it is written only on a change now, on the leader and on
  followers alike.
- Witness (HA): its state file is fsynced together with its folder, so a power cut cannot bring back an older lease
  epoch; wrong tokens count an IPv6 client by its /64.
- Sync server: the built-in web app is served again when its folder sits under a hidden directory (for example
  `~/.local/share/trellis/web`). Dot-files and dot-folders inside the web folder stay hidden, as before.
- The web build no longer depends on directory order: the service worker's file lists are sorted, so builds on different
  file systems or checkouts of the same commit are byte-identical.
- Account export: an item dated after 2107 (or with an invalid date) no longer aborts the ZIP mid-way (dates are clamped
  to the ZIP range); back-pressured writes no longer leak listeners; entries placed past 4 GiB now carry ZIP64 sizes so
  Info-ZIP's unzip extracts an entry following one of exactly 4 GiB - 1; the reader no longer mistakes a file name for
  the ZIP64 locator.
- Admin passkeys: a CBOR text string starting with U+FEFF keeps it (it was dropped).
- CalDAV: impossible dates and times (2026-02-31, 25:00) are refused instead of rolled over, a huge DURATION no longer
  gives an invalid due date, X-TRELLIS-START is checked like DTSTART, and years before 100 keep their value.
- Task sources: Microsoft To Do notes in two-way sync are now stored with remote images and embeds inert, so no
  tracking pixel loads; unchanged notes are never written back, and edits keep the remote's own markup.
- Sync server warm standby: a primary shutting down answers the standby's waiting change-feed request at once; it used to
  wait the request out and take the whole 20-second shutdown grace to stop.
- Sync server cluster: attachment deletes (one file, or an orphan clean-up) now wait for a library move's write pause
  like every other write; one could land after the final copy and be undone on the new node. Drain and node removal
  first place libraries the node holds but hasn't reported yet, so a node can't be removed with a new library on it; an
  unreachable node needs `cluster remove-node ID --force`.
- Windows desktop builds: a `.gitattributes` keeps LF line endings on checkout (the build matches markers and hashes files
  byte for byte); Linux release builds skip `.rpm` while the version is a pre-release.
- Desktop: ported to rand 0.10; zbus stays on 5 (6 removed the blocking API the Evolution calendar uses).
- Shared spaces: a page edited on several devices could stop syncing. A device and the sync server kept pushing it to
  each other because they wrote its block stamps in a different order, and every sync then ran its full eight rounds and
  woke the other devices. The stamps are now always written in one order.
- Live co-editing in shared spaces no longer loses or doubles text under load:
  - typing queued behind one slow message is no longer dropped as stale while that message is still being sent;
  - letters typed while the live connection reconnects are sent once it is back;
  - while the connection is down, typing waits for it (up to a minute) instead of falling back to saving the paragraph, which
    kept only one device's copy of a paragraph typed in on two devices;
  - a device that opens the page mid-session no longer adds another person's words a second time when its saved copy
    already held some of them, and a device giving way to another session no longer re-adds its own words that session
    already holds.
- Sync: a request to the Trellis Sync server whose answer stalls halfway now fails after the 30-second limit; it used to
  wait for ever, holding up every later sync of that space.
- Installed app (PWA): after an update from the old service worker, a cache the old worker writes again after the clean-up
  is removed (2 seconds after the update and on every page load).

### Changed
- Server: administrator single sign-on (`src/oidc.js`) now reaches the identity provider through the SSRF-safe fetcher,
  as the government sign-in client already did. **An identity provider on a private network address (a Keycloak or
  Authelia inside your network, or one on the same host) now needs its host in `TRELLIS_SYNC_OIDC_ALLOW_HOSTS`**;
  without it sign-in fails with `provider_unreachable` and nothing is sent to that address. Providers on public
  addresses need nothing. Redirects are still refused, and the time and size limits are unchanged (10 s, 1 MB).
  Clean code audit EXT-05, step 4. Tests: LO-05 (fails on the old client), FP-02, the OIDC and WebAuthn suites.
- Writes to a large library reuse an in-memory copy while `data.json` is unchanged on disk
  (`TRELLIS_SYNC_LIBRARY_CACHE_MB`, default 256, `0` off): a small write to a 45,000-task library takes about 200 ms
  instead of 970 ms.
- Passkeys on the sync server need `TRELLIS_SYNC_PUBLIC_URL` (or the `*_RP_ID` / `*_ORIGIN` settings); without them they
  work only on loopback and other requests answer 409 `passkeys_unconfigured`.
- Task sources: a host name is checked when each call is made rather than refused when saved.
- Desktop: a calendar feed's host needs one approval as a calendar source before its first fetch.
- A standby refuses every write by default.
- New setting `TRELLIS_SYNC_LIVE_MAX_SUBS_TENANT`: each tenant's share of live streams (docs/OPERATIONS.md).
- Translations: the 73 strings added by the latest feature wave (deadline countdowns and the finish-day offer, issue-source
  templates, Taskwarrior uuid prefixes, AI picture restyle and generate, web folder sync, project guest pages, space
  end-to-end encryption, re-joining shared spaces and person pages) are translated into all 29 languages, and
  `app/locales/pending.json` is empty again. These translations are machine-made and have not been reviewed by native
  speakers.
- Translations: the 321 strings that were still English only (agendas and meeting minutes, URL-scheme link providers,
  confirmed writes, end-to-end encryption prompts and sync-server identity) are translated into all 29 languages, so
  `app/locales/pending.json` is empty again. Like the earlier passes these translations are machine-made and have not
  been reviewed by native speakers.
- Start-up: the projects list page, the project header and its list, kanban and table views, the project, area and filter
  dialogs, and the task drawer's body and editors now load just after the first screen (or on first use) instead of at
  start-up, and most of the English text is no longer a start-up script: the page keeps the 484 strings the first screens show
  and downloads the whole English catalogue (js/i18n/i18n-en.js) alongside, running it before the first screen. About 540 KB less start-up code (-13.5 % bundled: 3,111,135 B raw /
  1,009,881 B gzip in 35 requests). Behaviour is unchanged; on a very slow connection a first click into a project or a
  task may briefly show "Loading…". The start-up budgets
  (`app/test/startup-baseline.json`, `scripts/bundle-baseline.json`) follow the code down; docs/build.md "Start-up weight"
  has the coverage measurements.
- Builds ship bundles (every target of `scripts/build-web.js`; `scripts/bundle.js`, docs/build.md): the ~240 start-up
  scripts become about 30 minified, content-hashed chunks (`b/startup-N.<hash>.js`; each file keeps its strictness and its
  global declarations, nothing is renamed), each Lazy group one bundle and every other lazily loaded file a bundle of its
  own, with `b/manifest.json` and a `window.TRELLIS_BUNDLES` map that lazy loading goes through. The web build's start-up
  falls from 242 script requests to 36 and from 4.12 MB to 3.60 MB (1.34 MB to 1.16 MB gzip); the PWA precaches 48 files
  instead of about 250. The service worker lists the bundles (cache revision 6). `--no-bundle` builds the old way for
  debugging. New build target `artifact` (`dist/artifact`): the page kept as the artifact fragment, bundled, about 220
  files instead of about 900. The smoke suites can run against a build (`TRELLIS_APP_DIR`, `run-tests.js --bundled`; new
  CI job "smoke-bundled"). The harness serves the build over HTTP on 127.0.0.1, as a deployment does, so the language
  switches fetch `locales/<code>.json` instead of failing on `file://`; the build-only skip list is empty again, and
  suites that count files or block the CDN look through the bundles and the vendored libraries. The container image's
  web stage also installs `typescript` (the bundler's parser) at the version `package.json` pins, so the image builds again. Four more
  suites assumed a `file://` page: against a served build p-accounts opens the build's own folder for its file:// check,
  wave10-int takes push support away for its no-push check, r10-notes allows the build's own `vendor/mermaid.min.js`, and
  ui-flows ignores the 404 a static host gives the hosted-account probe (`/account/api/info`).
- Developers: the pure library layer (`app/lib/`, 36 modules) is now written as ES modules in `app/src/lib/` with real
  `import` / `export`, and `scripts/esm-lib.js` generates each `app/lib/` file from its source (the same page global,
  declared the same way, and the same `module.exports` in Node; no build step for the app, and file:// still works). The
  sources pass a strict TypeScript check (`app/src/tsconfig.json`, part of `npm run typecheck`); CI fails when a generated
  file is stale (`node scripts/esm-lib.js --check`, tested by `scripts/esm-lib.test.js`). Edit `app/src/lib/<name>.js`, then
  run `node scripts/esm-lib.js` (and `cd server && node scripts/vendor.js ../app` for the vendored ones). The generated
  files carry no comments, so start-up code is about 4 KB lighter.
- Development: `npm run typecheck` now checks every app script (`app/js` and `app/lib`, no `// @ts-check` opt-in), not
  only the files that opted in. Shared declarations in `app/types/globals.d.ts` took the reported errors from about 10,300
  to 905; a per-file ratchet (`app/types/tsc-baseline.json`) keeps any file from getting more, and `node
  scripts/typecheck.js --update` lowers the baseline after a fix. A strict tier (`app/tsconfig.strict.json`, `strict` on)
  holds the store, storage, ids, CRDT, sync channels, delta sync, edit merge, encryption at rest, app lock and sanitizer
  at zero errors, next to the strict check of the `app/src/lib` sources. CI runs them all, plus the ratchet's own tests
  (`scripts/typecheck.test.js`). Types only: no change at run time.
- Start-up: 415 KB less code runs before the first screen (4.43 MB to 4.01 MB, comments excluded) and one script fewer.
  The Settings page, the slip-box views, page bodies, diagrams, saved-search dialogs, the Plane pages and importer, the
  Gantt and Timeline, the Taskwarrior formats, the task and view pages (Habits, Boards, Planned, Countdowns, Recurring,
  Forecast, History, Trash, Progress), the Jira / OpenProject / Azure DevOps / Linear sources, the quick-add words of other
  languages and the two-way calendar sync engine now load on first use or when the browser is idle; each start-up file
  keeps a small stand-in that loads its group, so routes, keys and menus work as before. 303 more English strings used only
  by lazily loaded code moved to `locales/lazy.json`; the string sweep (`scripts/i18n-sweep.js`) now keeps keys that code
  builds at run time or translates by their English value. The start-up budget (`app/test/startup-baseline.json`) was
  lowered with it, to within 2 KB of the measured weight, so it cannot creep back.
- Settings: a redraw of the page on screen replaces only the sections whose content changed and keeps the others as they
  are, so typing in one section survives updates to another (a sync answer, a lazily loaded section); opening another
  Settings page still draws it whole.
- The system share sheet, the installed app's share target and Android "Share to Trellis" now open the capture sheet with
  the shared text (`trellis://share`); nothing is added until you press Add.
- Sync server: behind a proxy without `TRELLIS_SYNC_TRUST_PROXY`, or reached by a LAN name that isn't listed, generated
  links fall back to localhost until `TRELLIS_SYNC_PUBLIC_URL` or `TRELLIS_SYNC_ALLOWED_HOSTS` is set.
- Tidy wave (no behaviour change): private copies of shared helpers now call the shared one across the app, the
  shared library, the server and the tests (for example ten `isObj` copies and nine logger wrappers in the server, the
  `$1` / `$all` DOM helpers in about 40 app files, base64 helpers in the peer-to-peer and shared-space code); dead
  functions and unreachable fallbacks are removed; a few functions that did several jobs are split into named steps
  (`spaceHTML`, the P2P `redraw`, `obsidian()` import, POST /v1/capture, `chartHTML`, the file index). 36 smoke suites
  start the sync server through one helper (`app/test/sync-server-lib.js`) and 16 open a device through
  `device-lib.js`. Start-up code is 8.5 KB smaller and duplicate functions fell from 187 to 151; both baselines are
  lowered.
- HA: a primary asks the witness for its lease at start-up without waiting for its peer check (a dead peer delayed
  writes by 5 s).
- Microsoft Planner sync sends fewer and parallel requests: the first reads together, names and notes together, task
  details through a rolling pool of 8, and a note edit is one request when the item's details ETag is known. The task
  and its note are written in parallel, so a failed task update no longer stops the note write.
- Accessibility: list names follow their translated headings everywhere (My Day and time-tracking suggestions, review
  candidates, Upcoming, project sections, References, Without dates), and list positions are numbered by one rule.
- Development: `scripts/run-tests.js --cross-browser` runs the cross-browser list, `scripts/sbom.js --all` writes all
  three SBOMs in one run, `scripts/fuzz/run.js --browser-only` runs the browser targets; the test browser export is
  `browserType`.
- Cluster: a circuit breaker on the nodes' calls to the control node (`TRELLIS_CLUSTER_CONTROL_BREAKER_MS`, default 5 s):
  while the control node is down a sign-in decides on the node at once instead of waiting up to three 2 s time-outs.
- The app starts with about 60 KB less code: the Google Drive and WebDAV sync transports load on the first sync with
  either provider, the signed sync channels of direct sync and shared spaces load with that feature, and about 600
  interface strings of screens that already load on first use moved out of the start-up English catalogue (they stay
  translated in every language). The whiteboard's canvas core is split into geometry, drawing, inspector and input
  files that load together as before. No change in behaviour.
- Accessibility: task lists now carry their list semantics in the markup they are drawn with (`role="list"` and its
  name, and on each row `role="listitem"`, `aria-level`, `aria-posinset` and `aria-setsize`), instead of having them
  patched on by a MutationObserver after every render. Screen readers get the same lists, from the first render on
  (before, they appeared only once the accessibility helpers had loaded), and windowed rows in long lists carry them
  before and after they load (new smoke: `app/test/list-markup.smoke.js`). New: [docs/ACCESSIBILITY-CONFORMANCE.md](docs/ACCESSIBILITY-CONFORMANCE.md), a WCAG 2.2 AA
  self-assessment, criterion by criterion, pending a manual screen-reader pass and an outside audit.
- The server image is hardened: `FROM scratch` with only node and its C/C++ runtime (no shell), the base pinned by digest
  (`NODE_IMAGE` build argument for mirrors), UID 1000, an `ENTRYPOINT`, a Node health check on `/ready` that counts a
  standby as healthy. Compose runs it read-only with no capabilities, `no-new-privileges`, limits and an init.
  **Upgrade note:** a Compose `command:` override is now passed to the server as arguments (drop a leading
  `node src/server.js`); `docker exec … sh` no longer works (docs/OPERATIONS.md "Docker hardening").
- The image's health check asks `/ready` instead of `/health`, and a stop drains for up to 20 s instead of 5.
- Sync server: libuv's thread pool defaults to 16 threads (`UV_THREADPOOL_SIZE`; was Node's 4), which cut the p99 of a
  delta pull under load from 1.4 s to tens of milliseconds in the benchmarks; one shared keep-alive timer for all event
  streams instead of one per stream; `TRELLIS_SYNC_EVENTS_MAX` sets the open event streams per process (default 1000, as
  before); `_secrets.json` changes go to an append-only journal once a server holds 5000 secrets or more
  (`TRELLIS_SYNC_SECRETS_JOURNAL_MIN`); a data directory from an earlier version reads unchanged.

### CI, tooling and deployment fixes
- The tests of the tooling scripts (bundle, coverage, mutation, property harness, retry, version, visual, CI policy)
  run as a `tools` tier of `scripts/test-all.js` and in CI's `build` job; before, nothing ran them.
- New `scripts/ci-policy.test.js` checks the workflows: actions pinned by commit SHA, `persist-credentials: false`,
  release and publish jobs behind the `release` environment, attestations that fail closed, cosign 3.1.6 or later,
  Dependabot's cooldown, service images pinned by digest, every tooling test in a tier, no tracked symlink or ignored
  file.
- Skipped unit checks are visible: they print `SKIP <id>: <reason>` and the test runner lists them after its summary.
  `TRELLIS_NO_SKIP=1` turns a skip into a failure; CI sets it in the `app-unit` and `server` jobs and fills
  `app/vendor` first. `shell.smoke.js` and `final.smoke.js` now assert their results instead of only printing them.
- The `ha-lease` mutation preset selects its code by `mutate:begin` / `mutate:end` markers in `server/src/ha.js`
  instead of line numbers that drifted; `scripts/mutate.js --region` and a test refuse a missing or broken marker.
  The nightly model check runs with `SMC_MAX_STATES=800000` so its largest bound completes.
- `mobile/scripts/setup-native.js` stops with an error when one of its patches to the generated Android or iOS project
  no longer matches, instead of silently leaving the file unchanged.
- Releases: the build-provenance attestation step fails the release when it fails (it was allowed to fail). Signing
  and publishing jobs (desktop, Android, iOS, checksums, the container publish) run in the `release` GitHub
  environment, so they can require approval and keep the signing secrets out of other jobs (docs/RELEASING.md). The
  container signature uses cosign v3.1.6.
- `scripts/version.js --check` also checks the Helm chart's `appVersion`; the start-up weight budget in
  `app/test/perf-budget.json` is tied to `startup-baseline.json` by a test and its stale numbers are corrected.
- `server/Caddyfile` sets `flush_interval -1` like the other proxy configurations, so live updates are not buffered; a
  test keeps the four Caddy configurations' shared directives the same.
- `server/node_modules` (a symlink) and four generated Tauri schema files are no longer tracked.
- Desktop: a settings file that cannot be saved now reports the error to the caller (regenerating the local API token
  keeps the old token if the new one cannot be saved). A missing settings file still means defaults; a damaged one is
  kept aside as `<name>.damaged-<time>.json` and reported instead of being silently replaced by defaults.
- Desktop calendar on macOS: the Trellis event marker must be followed by a boundary, as on Linux, so a similar marker
  in someone else's event is not taken for ours. The Rust and JavaScript tests share one set of test cases
  (`app/test/fixtures/native-contract/calendar-marker.json`).
- CI's RabbitMQ and Kafka service images are pinned by digest.
- Dependabot waits 7 days before proposing a new release (cooldown) and also updates the Terraform providers.
- Helm chart: the example Ingress no longer assumes ingress-nginx, which is no longer maintained upstream. It has no
  class (the cluster default) and no annotations unless set, and `values.yaml` lists what any controller must provide.
  An optional Gateway API HTTPRoute (`gateway.enabled`, `parentRefs`, `hostnames`, `timeouts`) attaches to an existing
  Gateway. The chart needs Kubernetes 1.33 or later (1.35+ recommended); the rendered manifests, schema tests and
  Terraform version checks follow. The Terraform module's default ingress class is the Traefik controller it can
  install.
### App reliability and safety fixes
- A failed save is reported (a `save:failed` event; the storage banner listens to it) instead of being swallowed: when
  leaving a workspace a failed save no longer reloads the page, flushing the open pages carries on past a failed one, and
  the device meta, journal, sync file clean-up, sync key import, change log, backups and space key upkeep all report.
  Automatic backups that keep failing, and a space key renewal that keeps failing, now show a warning in Settings.
- The browser builds' unused second sync path in `platform.js` is removed; sync runs through the one sync engine.
- AI: the sandbox / lock check and secret redaction now run inside image generation, speech to text and the model
  sampler used by the copilot and the suggestions, so no caller can skip them; an attachment is fetched for speech to
  text only from this page's own origin (or a data: / blob: address).
- Security checks that rely on another module now refuse when that module is missing: links without the link check,
  record writes without the record cleaner, and device pairing without the server-pin check.
- The Docs sidebar group redraws when its content changes at the same length.
- An API key or secret typed into the AI key field or the apps' secret fields is redacted from logs and messages from
  then on.
- The cover photo credit link and a Files property link go through the link allow-list.
- The Settings page, the Taskwarrior settings and the home chart widgets write only the keys of their own controls.
- Test hooks keep recorded AI prompts, exported files and sent notices for the last 20 entries only.
- Worklog upload to issue trackers is off in the sample-data sandbox.
### Server, MCP and project features
- Stored integration credentials are sealed at rest with the IMAP watcher's sealing (AES-256-GCM under
  `DATA_DIR/_imap.key`, the library as additional data): Nextcloud and CalDAV passwords (`dav-accounts.json`), Microsoft
  365 and Google Workspace tokens (`workspace.json`), task-source tokens (`integrations.json`), the Nextcloud Talk secret
  and Matrix token (`chat-notify.json`), the OmniProject secrets (`omniproject.json`) and webhook and Slack signing
  secrets (`w10i.json`). Field names are unchanged; the value becomes `{v, iv, tag, data}`. A primary seals the plain
  values an older server left once, on start, with the durable writer, which replaces the plain copy. A value that does
  not open (the key file lost or replaced) fails with `sealed_unreadable` instead of being read as empty. Sealing protects
  copies of the state files, not a host whose attacker can also read the key; a full backup includes the key
  (docs/OPERATIONS.md "Sealed integration credentials"). Going back to an older server needs those integrations to be
  connected again.
- MCP: named secrets per library with scopes (`read`, `capture`, `write`; read only by default), an optional project
  limit and an optional expiry, made with `POST /v1/mcp-keys` (listed with `GET`, revoked with `DELETE
  /v1/mcp-keys/<id>`) and sent as `Authorization: Bearer` to the fixed `/mcp`. Scopes are enforced per tool on the
  server, and `tools/list` shows only the tools a secret may call. Every `tools/call` writes an `mcp.call` audit record
  (secret name and id, tool, SHA-256 of the arguments, result size, outcome; never the argument text). JSON-RPC batches
  are refused when the request names protocol 2025-06-18 or later. The `/mcp/<secret>` address from `POST /v1/mcp-url`
  keeps working with every scope; it is now the legacy form, because the secret travels in the URL. A named secret works
  in the path only when made with `pathForm: true`. Throttling of failed secrets, the Origin check and the refusal to
  serve encrypted libraries run in the same order for both forms.
- MCP tools: `trellis_list_tasks` (a view or status, a project, a date range on due or start, text, `limit` and a
  `cursor`, concise or detailed records), `trellis_get_task` and `trellis_list_projects`. Every tool declares an
  `outputSchema`, and task records carry an `origin` (capture, email, webhook, form, imap, gmail, `source:<system>`)
  so a client can tell text that came from outside the library. The existing tools keep their names and arguments.
- Node.js 24 is the minimum (`engines` `>=24` for the root and the server, `.nvmrc`). The server image takes Node 24.24.0
  from `node:24-alpine` pinned by digest (`sha256:0b019592…`). CI runs the server suite on Node 24 and 26; the other jobs
  run on 24.
- `/.well-known/security.txt` (RFC 9116) on every sync server: Contact is the repository's private advisory form,
  Policy is SECURITY.md, Expires is one year out. `TRELLIS_SYNC_SECURITY_CONTACT` sets an operator's own https: or
  mailto: contact, or `off`. SECURITY.md has a disclosure policy (embargo, credit, advisories).
- Repository files: `AGENTS.md` (rules for coding agents), `skills/trellis/SKILL.md` (the CLI and the MCP tools), an
  `.mcpb` bundle manifest for the local MCP helper with a pack script (`server/mcpb/`; read-only unless the user allows
  changes, the token kept as a sensitive setting), `publiccode.yml`, `.github/CODEOWNERS` (the workflows, cryptography,
  merge, sign-in and file-write paths), `.editorconfig` and `.nvmrc`. Tests: `scripts/repo-meta.test.js`,
  `server/test/mcpb.test.js`.

### Page security, storage and AI features
- The page's Content Security Policy now has `base-uri 'none'` (nothing uses `<base>`), in the page, the built web
  outputs, the desktop shell and the sync server's header. The server's `object-src` no longer allows `data:`, matching the
  page. `object-src https:` stays (PDFs by web address) and `script-src blob:` stays (plug-in frames run their code as blob
  scripts); see docs/SECURITY-MODEL.md "Page security, storage and AI".
- Several open tabs of the web app: one tab at a time holds the writer role (Web Locks) and runs automatic sync; the others
  wait and take over when it closes. After a save, a tab sends the ids of the changed records (never their content) on a
  BroadcastChannel, and other tabs reload those records from storage, so a change in one tab shows in the others and is not
  overwritten by them. Browsers without Web Locks keep the old behaviour. Loaded after start-up (`js/core/tab-writer.js`).
- IndexedDB writes that record sync state (the change log and device meta) use `durability: "strict"`.
- Releases carry a web app file manifest (`trellis-web-<tag>-manifest.json`): the SHA-256 of every file of the PWA build,
  sorted, covered by SHA256SUMS and the build attestation. `node scripts/web-manifest.js write <dir>` makes one and
  `node scripts/web-manifest.js verify <manifest> <url>` compares a running server's files with it.
- The sync server sends `Integrity-Policy-Report-Only: blocked-destinations=(script)` with the web app's pages.
- AI: when the context sent to a model holds outside content (an imported or sent-in record, a shared space's record, an
  attached file or attachment), the context goes as one JSON value between fixed marker lines, apart from the request; the
  changes the answer leads to (writer Replace / Insert, action items, Add to page) go to the review list first, and a notice
  says so. Tasks made or changed by AI record the provider, model and time in their activity. Remote images in AI answers
  stay held.

### Sync, search and dictation features
- Sync repairs parent cycles. When two devices move records under each other at the same time (task A under B on one
  device, B under A on the other), every snapshot merge now breaks the cycle at the member whose parent change is newest.
  The same code runs on the app and the server, and both pick the same record. The repaired ids are in the merge stats
  (`cycleIds`). See app/CONTRACT.md "Parent cycles".
- A device that has not synced for more than 90 days (the tombstone lifetime) no longer brings back records that were
  deleted elsewhere while it was away. Such records come out in the Trash, where they can be restored, instead of live
  again. Records the device changed while away stay live. Snapshots now carry the device's last sync time (`syncedAt`),
  and the merge stats list the affected ids (`staleIds`). See app/CONTRACT.md "Devices away longer than the tombstone TTL".
- Search ranks matching notes and pages by relevance (BM25, with title words weighted three times body words). Filters
  still decide what matches, and equal scores keep the previous order (title matches first, then newest). The ranking
  module loads on the first search, so the start-up code does not grow.
- Dictation names where speech is recognised: the in-app speech model, on-device recognition by the browser, or the
  browser's speech service. It prefers on-device recognition where the browser offers it (`processLocally`,
  `SpeechRecognition.available`), and installs a missing language pack on request (`SpeechRecognition.install`). In an
  end-to-end encrypted space dictation uses on-device recognition or the in-app model, and the browser's speech service
  only after the user allows it on that device.

### Fixes to the new features
- Tabs: the writer tab is chosen from a definite Web Locks answer (`ifAvailable`), and a tab counts as the writer until
  that answer comes. A tab used to mark itself as waiting after a zero timer when the browser answered later (as some
  engines do), so an automatic sync started in that moment, such as the one after signing in, was skipped. Test: TWU-01..03.
- Space chat: across a redraw of the chat, the composer puts the picked file input itself back in place of the new empty
  one, and only copies the files to the new input where no input was kept, so the pick no longer depends on the browser
  letting a page set an input's files. Test: collab.smoke.js COLL-06c, which now runs with that setter turned off and
  checks that the pick took before it redraws.
- Dictation: when the open workspace's space cannot be looked up, it now counts as an encrypted space, so dictation does
  not fall back to the browser's speech service without the device setting that allows it. Test: DI-07.
- Only the writer tab syncs automatically. The web page's own automatic triggers (the 5-minute check, the sync when the
  page comes back into view and the sync 30 seconds after an edit) and the apps' sync driver (start, interval, edits,
  background sync) did not ask which tab is the writer, so a second tab still ran automatic syncs. The Sync now button
  still works in any tab. Test: app/test/sync-writer-tab.test.js.
- A failed automatic backup is counted once. When several triggers (returning to the page, the periodic check, a
  sweep) waited for the same backup run, each of them counted its failure, so Settings could say that backups keep
  failing after a single failed run. Test: app/test/save-errors.smoke.js SE-06.
- MCP `trellis_capture` with a capture-only or project-limited secret keeps the text as the title and the task in the
  Inbox, as a capture-only API token does on `POST /v1/capture`. Before, the text was read as quick add, so `+Name` could
  file the task into a project outside the secret's limit or create a new project. Test: server/test/mcp-keys.test.js
  MK-03.

## [2.0.0-beta.1] - unreleased

First public beta of Trellis 2. It merges the long-running `feat/sync-and-native` branch (966 commits since the 2.0 web app on
`main`); see pull request #1 for the full description and the per-round `Tested:` commits for test results.

### Added

**Sync and collaboration**
- Self-hosted Trellis Sync Server (`server/`, Node.js built-ins only): snapshot and delta sync with CRDT merge, end-to-end
  encryption, REST API, capture webhook, attachments, calendar feed, CalDAV tasks, e-mail reminders and digests, an MCP
  connector, an OmniProject broker binding, and the web app served at `/`.
- Shared spaces with roles, a signed roster, end-to-end encrypted spaces, live presence and character-level co-editing;
  per-member overlays and restricted projects (filtered on every read path, sync and live channel).
- Per-device sign-in and remote removal (Settings → Sync → Devices): per-device credentials, approval by PIN, passkey or
  recovery words, erase on removal, device notices; the library token becomes a setup key (`trellis setup-key rotate`).
- Recovery-phrase sign-in for new web devices (off by default, revocable, follows a changed phrase).
- Optional peer-to-peer sync between your own devices (WebRTC) and desktop LAN sync (mDNS), both off by default.

**Native shells and the installed web app**
- Tauri desktop app (Windows, macOS, Linux) and Capacitor mobile app (Android, iOS/iPadOS): native notifications, capture
  endpoint, local REST API, folder sync; Android quick-settings capture tile and launcher shortcuts.
- Installed web app (PWA): share target, file handlers, shortcuts (Quick entry with autofill), notification actions,
  background sync, widgets, floating timer, notes and sticky notes.
- `trellis` command-line client and terminal UI with bash/zsh/fish completion.

**Features**
- Block editor and pages, edgeless whiteboard, an object model with files as objects, database views with a filter builder,
  document export (ODF, DOCX, XLSX, PDF).
- Behaviour-parity waves for 14 reference tools (clean-room: behaviour only, no code copied). Round 11 audit
  (`docs/benchmarks/SCORECARD.md`): from 92.5% (Things 3) to 100% (Plane) coverage.
- Importers and integrations: Google Tasks two-way sync, Google Calendar two-way sync with your own client ID, Slack
  reminders and capture through the sync server, GitHub / GitLab / Microsoft 365 task sources.
- "Choose how Trellis works": per-user settings screen, presets modelled on other tools, a portable settings file.
- Offline voice transcription with a whisper.cpp WebAssembly engine and a model you host; audio stays on the device.
- 30 interface languages and an app lock.

**Release engineering**
- One version for every deliverable: `node scripts/version.js set <version>` / `--check` (package files, lockfiles, Tauri,
  Cargo, Android versionName/versionCode, iOS marketing version and build number, the sync server's `/health`).
- Software bill of materials: `node scripts/sbom.js` writes `dist/sbom.cdx.json` (CycloneDX 1.5); each release carries it.
- Releases carry `SHA256SUMS` and build-provenance attestations; optional Windows code signing next to the existing macOS,
  iOS and Android signing (`docs/RELEASING.md`).
- Dependabot for npm, Cargo, GitHub Actions and the server's Docker base image.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, issue and pull request templates, `docs/OPERATIONS.md` (running the sync server).
- Test tooling: a seeded fuzzer for every parser, importer and server input (`node scripts/fuzz/run.js`, 85 regression
  fixtures, a 17-second CI mode), an axe-core accessibility audit (WCAG 2.2 AA, every page in light and dark at desktop
  and phone width), upgrade fixtures from four older versions and the first sync server, a backup and restore drill and
  interrupted-sync tests.
- `trellis-sync-server backup | verify | restore`: a consistent backup while serving, checksums, and a restore that
  refuses to run under a live server.
- Settings → About → Copy diagnostic report: shown for review first, never sent; task text, names, addresses and secrets
  are removed.

### Changed
- Files grouped into feature folders with a generated code map (`docs/CODEMAP.md`); grab-bag files split.
- All 179 function overrides replaced by named extension points (`Hooks`, `Pipes`, `Layers`, registries, `RenderPass`),
  with order pins proving the order is unchanged; architecture, duplicate and comment-coverage ratchets.
- Optional features load lazily and can be switched off under Features (AI, plug-ins, two-way calendar sync, time
  tracking and others); start-up is about 240 scripts and 4.4 MB of code.
- The sync server now reports the same version as the apps (it reported 1.0.0).
- The in-app update check orders pre-releases before their release (2.0.0-beta.1 < 2.0.0).
- CI and release workflows: actions pinned by commit SHA, least-privilege permissions, timeouts.
- Accessibility: 3,602 serious or critical axe findings fixed (target size, contrast of user and preset colours, dialog
  names, labels, roles); dialogs, the capture sheet and the drawer trap Tab, close on Esc and return focus; j/k move real
  focus. Gaps are listed in `docs/ACCESSIBILITY.md`.
- Turning phrase sign-in off also removes the devices the recovery words added.
- The 271 strings that were English only are translated into all 29 languages (not yet reviewed by native speakers).

### Security
- Markdown sanitiser, client hardening and redaction filters cannot be removed or reordered once loaded, and fail closed.
- Fixes from red-team rounds R10–R19, the app-lock and Files review, the network features review, desktop LAN sync
  (mdns-sd 0.21.7 after a one-packet crash in 0.13), wave E and the shared-spaces review S11, each with a regression test.
- Nine security design decisions built and documented in `docs/SECURITY-MODEL.md` (lock wording, private push previews,
  ask-once link previews, refresh tokens in the OS keychain, the LAN own-segment rule and others).
- Desktop dependencies: `cookie` 0.18.3 (RUSTSEC-2026-0594) and `url` 2.5.9 (RUSTSEC-2026-0592).
- The server's Docker image now installs the vendored browser libraries at their pinned versions (it installed an older
  DOMPurify that the build refused, then fetched from the CDN).
- Every device-pairing route is rate limited: per IP (IPv6 by /64), per request and per library, with caps on open
  requests, a server-wide ceiling, an escalating lock after wrong codes (1, 5, 15, 60 minutes) that your devices are told
  about, and the same answer whether or not a library exists. Limits are set with `TRELLIS_SYNC_PAIR_*`.
- Server logs scrub every credential and token, and no longer record unlisted page addresses.
- 22 bugs found by fuzzing, among them: a forged copy of a shared-space roster change could suppress the genuine one
  (for example a member removal); deeply nested HTML could freeze the tab; huge repeat intervals hung the app; record ids
  such as `toString` broke sync merging; several quadratic-time regular expressions in quick add and importers.
- DOMPurify 3.5.0 (GHSA-hrxw-jjj6-2g2j; Trellis does not use the affected option).
- Sync server administration at `/admin`: an administrator account with a password and two-step verification (TOTP
  authenticator codes, each used once, with lock-out after wrong codes, and 10 single-use recovery codes), sessions that
  expire (12 hours idle, 7 days at most) and can be signed out, and CSRF protection. Create the first administrator with
  a library's setup key or `trellis-sync-server admin create` on the host.
- Once an administrator has two-step verification, the setup key is only for adding a library's first device: rotating
  it, seeing every device, revoking tokens and reading the audit log need an administrator. Until then the server warns at
  every start.
- Optional single sign-on for administrators with OpenID Connect (PKCE, state, nonce, RS256 / ES256 ID tokens, an
  allowed-subject list), set with `TRELLIS_SYNC_OIDC_*`.
- Passkeys and security keys (WebAuthn) for server administrators, checked by the server itself (origin, RP id,
  single-use challenge, user verification, signature, signature counter). A "require phishing-resistant MFA" policy
  (`TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT`, or a switch on the admin page) refuses TOTP once a passkey exists;
  recovery codes stay a break-glass path that opens only the Account tab and is audited. Single sign-on can require the
  provider's `amr` / `acr` (`TRELLIS_SYNC_OIDC_REQUIRE_AMR`, `TRELLIS_SYNC_OIDC_REQUIRE_ACR`). `trellis-sync-server admin
  passkeys` / `remove-passkey` recover a lost key on the host.
- The audit log is hash-chained across rotated files, records coarse client addresses (/24, /48) and covers sign-ins,
  administration and settings changes; `trellis-sync-server audit verify`, the admin page and `backup verify` find edited,
  deleted or inserted lines.
- Sync encryption keys come from the passphrase through Argon2id (64 MiB, 3 passes; hash-wasm 4.12.0, MIT, pinned with
  SRI). It runs in a worker, so the page doesn't freeze. Existing libraries keep opening, and move to Argon2id the next
  time a device with the passphrase syncs. Where WebAssembly is blocked, new keys use PBKDF2 at 600,000 iterations
  (310,000 before). Update every device first: earlier versions refuse Argon2id data with a clear message and never
  overwrite it. The `trellis` command line reads and writes both.
- New sync and app-lock passphrases need at least 12 characters and are checked against the 10,000 most common
  passwords, your server, device and workspace names and e-mail addresses. A strength meter and "Generate a passphrase"
  help. Existing passphrases still unlock.
- Changing the sync passphrase now completes on every device. Each key has a generation sealed in the data, and devices
  move to the newest one and stop writing under the old key. A server can't roll that back. Devices that follow stay
  signed in. Older keys stay read-only until you choose "Forget old keys".
- Optional encryption at rest: with a passphrase app lock, Settings → App lock can encrypt this device's tasks, projects,
  pages, settings, backups, page history and large attachments (AES-256-GCM; the key is unwrapped by the passphrase through
  PBKDF2-SHA256 with 600,000 iterations). Sync waits while the app is locked. Turning it on or off survives a crash halfway.
  A forgotten passphrase means erasing the device.
- Remembered sync keys, the sync-server token, this device's credential and the delta node key go to the OS keychain in the
  desktop and mobile apps; on the web they stay sealed under the non-extractable device key. Plane pull-request tokens move
  from plain browser storage into the same vault.

### Fixed
- Shared-space sync no longer drops items made during a sync, and deleted items no longer come back.
- Changing the sync passphrase on a delta-sync server rewrites the whole sealed copy.
- Seven places read a script-scope value through `window` and always got undefined (installed-app background sync, the
  CRDT clock floor in encrypted spaces, the file index and others); architecture check ARCH-6 now catches the pattern.
- Google Calendar sign-in from the web app completes after Google's redirect; page links inside callouts, toggles and
  columns render; Settings keeps a choice made just after it opens; practice mode sends no reminders; installed plug-ins
  get their whole API after a reload; Ctrl+Z undoes a block alignment; a file picked while the page loads is kept.
- About 30 flaky tests fixed, six of them real race bugs.
- Sync safety (found by the new tests): an encrypted library now accepts a sync server restored from backup after a
  warning, instead of refusing it as a rollback forever; a device is no longer locked out when the answer to a key
  rotation is lost; entering a new passphrase no longer breaks the other devices; the encrypted relay starts a new epoch
  after a restore.

### Known issues / not verified
- **Native code has never been compiled or run on a device in this project's test environment.** The desktop shell's
  Rust code is checked by CI (`cargo check`, unit tests) only when GitHub Actions runs; the Android and iOS projects,
  the native plug-ins (calendar, speech, share extension, App Intents) and the Android tile were written but not built.
  The installers in this release come from the release workflow and have not been smoke-tested by hand. `docs/native.md`
  has the manual checklist.
- **Integrations were tested only against local fakes**: Google (Calendar, Tasks, Drive, OAuth), Microsoft 365, GitHub,
  GitLab, Slack, Dropbox, AI providers and e-mail delivery. Real accounts may behave differently.
- **Translations are machine-made** and have not been reviewed by native speakers; strings added after wave F are
  English-only in the other languages until the next pass (`app/locales/pending.json`).
- Offline speech was exercised with a synthetic model, not a real Whisper model; the phone recognisers never ran.
- Real mDNS discovery between two machines, Google sign-in in the native shells and mobile LAN sync (not built, P7b)
  are untested or missing.
- The desktop and mobile apps' own self-hosted provider still keeps the library token in the keychain instead of a
  per-device credential (planned in `docs/native.md`).
- Releases are unsigned unless the signing secrets are configured; unsigned builds trigger OS warnings.
- `npm audit` reports a high-severity DOMPurify advisory (GHSA-hrxw-jjj6-2g2j, `SAFE_FOR_TEMPLATES` bypass, fixed in
  3.5.0). Trellis does not use `SAFE_FOR_TEMPLATES`, but the vendored copy should move to 3.5.x before 2.0.0.
- The Capacitor CLI used to build the mobile app (6.x) depends on `tar` versions with path-traversal advisories; it runs
  only on the build machine, and the fix needs Capacitor 8 (`@capacitor/cli` 8.x).
- `cargo audit` lists unmaintained crates in the Tauri / GTK stack (warnings, no fixed versions available).

[Unreleased]: https://github.com/walshd1/trellis/compare/v2.0.0-beta.1...HEAD
[2.0.0-beta.1]: https://github.com/walshd1/trellis/compare/main...v2.0.0-beta.1
