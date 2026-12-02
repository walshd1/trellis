Mindwtr: Coverage 97.2% (incl. partial 97.9%), rows 367, Present 343, Partial 5, Missing 0, Different 5, N/A 5, Native 9; bugs 5

# Full benchmark: Trellis vs Mindwtr (round 10)

- **Tool:** Mindwtr (GTD app, AGPL). **Source basis:** docs (Mindwtr's English user docs: start/, use/, data-sync/, import/, power-users/) + the previous report's checklist + knowledge. Mindwtr source code was not opened.
- **Date:** 2026-12-01 · **Trellis commit:** `19884b22` (frozen copy in `fullbench/r10/mindwtr/trellis`, no .git).
- **Auditor stance:** independent. Builder claims in the previous report (Waves A–E, hooks) were treated as unverified; every Present row below rests on a test I wrote and ran in this copy.
- **Tests:** 229 tests (226 pass) in `fullbench/r10/mindwtr/tests/` (t-*.js Playwright/Chromium files, t-server.js real sync server), one runner `tests/run-all.sh`, merged into `results-mindwtr.json` (per test and per row). Local fakes only: WebDAV server, Dropbox API, OpenAI-compatible AI endpoint, ICS feed host, page-title host, fake microphone. The PWA build (`node scripts/build-web.js pwa`) was served over http://localhost.
- **Network:** outside hosts blocked; none were needed.
- Clock pinned to 2026-11-16 10:00 for date tests (the sync/PWA tests use the real clock).

## Score

| Status | Rows |
|---|---|
| Present | 343 |
| Partial | 5 |
| Missing | 0 |
| Different by design | 5 |
| N/A (web) | 5 |
| Native — not testable here | 9 |
| **Total** | **367** |

**Coverage** = Present ÷ (all − N/A − Native) = 343/353 = **97.2%** · **Coverage incl. partial** = **97.9%** (round 9: 94.6% / 95.5% on 354 rows).

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Capture | 38 | 33 | 1 | 0 | 0 | 2 | 2 | 97% | 99% |
| Clarify | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Organize / lists | 45 | 44 | 1 | 0 | 0 | 0 | 0 | 98% | 99% |
| Focus | 25 | 25 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Projects & sections | 27 | 27 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Areas, contexts, tags, people | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Dates & status rules | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Recurrence | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Reminders & notifications | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Reviews | 14 | 13 | 1 | 0 | 0 | 0 | 0 | 93% | 96% |
| Search & filters | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Calendar | 18 | 16 | 1 | 0 | 1 | 0 | 0 | 89% | 92% |
| Board & Timeline | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Import, export, backup | 15 | 14 | 0 | 0 | 1 | 0 | 0 | 93% | 93% |
| Sync | 27 | 24 | 0 | 0 | 0 | 2 | 1 | 100% | 100% |
| Integrations | 15 | 11 | 1 | 0 | 1 | 0 | 2 | 85% | 88% |
| AI | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Keyboard shortcuts — Standard preset | 19 | 19 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Keyboard shortcuts — Vim preset | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Keyboard shortcuts — Emacs preset | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Settings | 29 | 26 | 0 | 0 | 1 | 0 | 2 | 96% | 96% |
| Accessibility & i18n | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Platforms | 12 | 8 | 0 | 0 | 1 | 1 | 2 | 89% | 89% |

## Checklist changes

- Previous table: 354 rows (kept, none removed).
- **Added 13 rows** from the round-10 Mindwtr gap work, each a user-facing Mindwtr behaviour from its docs: N1 page titles for captured URLs, N2 feed recurrence, N3 review look-back, N4 no-estimate filter/bulk estimate, N5 copy notes, N6 Outlook Tasks CSV, N7 REST versions/ETags/reopen/restore, N8 safe links, G1 mail charsets, G2 calendar Starts toggle, G3 review Contexts step, G5 Dropbox revoke, G6 sync-move attachment check.
- Re-scanned Mindwtr docs (reusable lists, commitments, markdown links, recurring tasks, keyboard): covered by existing rows (A21/A22/123, 251–253, 151–162).

## Changed vs previous report

| # | Feature | Round 9 | Round 10 | Reason |
|---|---|---|---|---|
| 12 | Trailing natural-language date becomes due — Only the end of the text  | Different by design | **Present** | Trailing date becomes due and only the end of the text is read (CAP-12). Default differs: Trellis has Clean up quick add text on, Mindwtr off; with it off the words stay in the title exactly as in Mindwtr. |
| 27 | Share sheet / share target to Inbox — Share text/links from other apps | Native — not testable here | **Present** | PWA share target (manifest share_target GET) creates an Inbox task with the shared title/text/URL (PWA-27-28). Native iOS Share Extension untested. PWA: yes (Chromium/Edge share target; not Safari). |
| 28 | URL-scheme capture (app://capture?title=…) — Deep-link capture and ope | Native — not testable here | **Present** | web+trellis:// protocol handler: capture?title=… adds a task with quick-add parsing, show?id=today opens a view (PWA-27-28). PWA: yes (protocol handlers in Chromium/Edge; Things-style trellis:// in the apps). |
| 54 | Move to section… (bulk) and Someday projects in sections — Picker incl | Present | **Partial** | Bulk Move to… lists the Someday sections and moves the selection (ORG-54). Missing: "New section…" in that picker, a "Move to section…" entry in the task menu, and Undo on the "Moved" notice. |
| 69 | Rename task inline from ⋯ menu — Enter saves, Esc cancels | Different by design | **Present** | Test passes: ORG-69 (t-org.js) |
| 119 | Columns view of sections with drag between — Side-by-side sections | Different by design | **Present** | Test passes: PRJ-119 (t-proj.js) |
| 129 | Deleting a project keeps its tasks (detached) — No cascading delete | Different by design | **Present** | Test passes: PRJ-129 (t-proj.js) |
| 132 | Area switcher control location (sidebar bottom / mobile header) — Sing | Different by design | **Present** | Test passes: AR-132 (t-areas.js) |
| 171 | App icon badge (iPhone/iPad) — Count on icon | N/A (web) | **Present** | Badge count via the Badging API (navigator.setAppBadge, Today count by default, setting for other counts) - RM-171 with a stubbed API. PWA: yes (installed PWAs on Chromium/Edge and iOS 16.4+ home-screen apps). |
| 181 | Review page: all tasks with status pills, Daily/Weekly buttons — Revie | Present | **Partial** | Review page has Daily/Weekly start buttons and per-status counts with a list of one status at a time (RV-181). Missing: rows carry no status pill / no single all-tasks list as in Mindwtr. |
| 197 | External ICS subscriptions (read-only overlay, cached) — Settings → In | Partial | **Present** | Test passes: CA-197-200 (t-cal.js) |
| 217 | Apple Reminders import — iOS list import | N/A (web) | **Different by design** | Mindwtr reads iOS Reminders natively; Trellis imports a Reminders .ics/CSV export (MS-217: list → project, due date). |
| 220 | Generic CSV column mapping — Fallback for other apps | Different by design | **Present** | Now a column-mapping dialog (was Different by design). |
| 225 | Dropbox OAuth sync — App-folder sync | Different by design | **Present** | Tested with a pasted access token against a local Dropbox fake; the OAuth PKCE redirect itself was not exercised. |
| 253 | Copy app link / Copy task ID — mindwtr://open?task=… | Present | **Partial** | Copy link works (row menu, IN-253). Missing: no Copy task ID entry in the row or editor menu. |
| 264 | Shift+Enter edit selected — Open in edit mode | Different by design | **Present** | Test passes: KB-264-267 (t-keys.js) |
| 283 | Font picker — System fonts | Partial | **Present** | No Local Font Access in headless Chromium: the name-field fallback was tested. |
| 302 | App lock (biometrics) — Lock on open/background | N/A (web) | **Different by design** | PIN/passphrase app lock on open and after inactivity (MS-302) instead of biometrics. PWA: partial (WebAuthn platform authenticator could add biometric unlock). |
| 320 | First-launch onboarding (Getting Started project, hints) — Guided star | Present | **Different by design** | No Getting Started project; first launch offers example tasks (Load example) and the ? sheet has a Quick tour (PL-320). |
| A35 | Calendar system setting (Regional formats): show dates in a non-Gregor | Missing | **Present** | Test passes: ST-A35 (t-set.js) |
| A36 | Undo notifications switch (turn the Undo toast after complete / delete | Missing | **Present** | Test passes: ST-A36 (t-set.js) |
| N1 | Page titles for captured web addresses (a bare URL gets the page's tit | (new row) | **Present** | Test passes: IN-N1 (t-int.js) |
| N2 | Calendar feed recurrence: RRULE ordinals (BYDAY=3MO), BYSETPOS, EXDATE | (new row) | **Present** | Test passes: CA-197-200 (t-cal.js) |
| N3 | Weekly review look-back Details: this week's completed tasks by projec | (new row) | **Present** | Test passes: RV-177-178 (t-review.js) |
| N4 | No-estimate filter value and bulk time-estimate control | (new row) | **Present** | Test passes: NG-N4 (t-set.js) |
| N5 | Task menu: Copy notes / Copy details | (new row) | **Present** | Test passes: IN-N5 (t-int.js) |
| N6 | Microsoft To Do / Outlook Tasks CSV import (English and Chinese header | (new row) | **Present** | Test passes: IO-N6 (t-io.js) |
| N7 | Server REST: per-task versions + list ETag, If-Match on complete/archi | (new row) | **Present** | Test passes: SRV-238-N7 (t-server.js) |
| N8 | Safe links: javascript:/data:/file: links in notes, drawer and attachm | (new row) | **Present** | Test passes: IN-N8 (t-int.js) |
| G1 | E-mail capture decodes MIME charsets (RFC 2047 words, quoted-printable | (new row) | **Present** | Test passes: SRV-G1 (t-server.js) |
| G2 | Calendar 'Starts' toggle: hide tasks on their start dates | (new row) | **Present** | Test passes: NG-G2 (t-set.js) |
| G3 | Optional Contexts step in the weekly review | (new row) | **Present** | Test passes: NG-G3 (t-set.js) |
| G5 | Dropbox sign-out revokes the token at Dropbox | (new row) | **Present** | Test passes: DBX-G5 (t-dbx.js) |
| G6 | Sync destination change warns about attachments that can't follow; kee | (new row) | **Present** | Test passes: SY-G6 (t-dbx.js) |

## Round-9 bugs re-checked

| Round-9 bug | Round 10 | Evidence |
|---|---|---|
| Subscribed calendars vanish after a reload (197/200) | **Fixed** | CA-197-200: events and category chips are there after a reload; a hidden category stays hidden (CA-200hide). A new, narrower bug remains (Bug 1). |
| In-row editor misplaced after the list scrolls (295/A37) | **Fixed** | ST-295, ST-A37: editor starts 0–12 px under its row |
| Jira recipe body loses its link (248) | **Fixed** | SRV-248: `POST /v1/tasks {title, props:{description}}` keeps the URL in the notes |
| Save-failure banner wording (A31) | **Fixed** | SY-A31: "Your latest changes could not be saved" with Try again, which clears it |

Flaky under load only: SY-228 and SY-230 (two-device sync tests) failed once with three lanes in parallel and passed when re-run alone.

## Bugs

### 1. Hiding a calendar category does nothing when the feed has an uncategorised recurring event (Medium)
- Steps: subscribe (Settings → Calendar) to an .ics feed with events in CATEGORIES Work and Family plus one event with an RRULE and no CATEGORIES; open Calendar → Week; click the "Family" chip.
- Expected: Family events disappear (as they do when the feed has no uncategorised recurring event).
- Actual: the chip turns off but "Kid birthday" (Family) stays on the grid, also after navigating away and back; after a page reload the toggle works. Without the RRULE event, or with a category on it, hiding works at once. Test CA-200bug (t-cal.js), control CA-200hide.

### 2. Internal task links show as raw tokens in list rows with Details on (Low)
- Steps: give a task notes `See [[task:<id>|Target task]]`; Next Actions → View → Details on.
- Expected (Mindwtr: Focus/List "Details on" render the label): "See Target task".
- Actual: the row preview shows `See [[task:…|Target task]]`. The editor preview renders it correctly (IN-251-252).

### 3. Project notes shown as raw Markdown in the project header (Low)
- Steps: project notes `Budget is **5k**`; open the project.
- Expected: rendered Markdown (bold). Actual: `Budget is **5k**` in the header (PRJ-116-117).

### 4. Reference search only filters after Enter (Low)
- Steps: Reference → type "sticker xz" in Search reference….
- Expected (Mindwtr): list narrows while typing. Actual: nothing changes until Enter (ORG-56-59).

### 5. The plain page drops its viewport meta when opened from a file (Low)
- Steps: open app/index.html from file:// in a phone-emulated browser (400 px, isMobile).
- Expected: 400 px layout. Actual: `meta[name=viewport]` is gone at runtime and the page lays out at 980 px (the http/PWA build keeps it and lays out at 400 px). Probably the claude.ai artifact path; it only matters for file:// on phones.


## Prioritised gap list

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first.

| # | Gap | Rows | Effort | Build hint |
|---|---|---|---|---|
| 1 | Category toggles ignored when the feed has an uncategorised recurring event | 200 | S | Re-key the calendar overlay cache after ics-expand runs; clear calEventsDayHTML.cache and re-apply hidden keys to expanded instances |
| 2 | Someday sections: "New section…" in the bulk picker, "Move to section…" in the task menu, Undo on "Moved" | 54 | S | Add `sd:new` to bulk-project options and a TASK_MENU entry; pass an undo closure to toast |
| 3 | Offline transcription has no engine or default model | 29 | L | Ship a whisper.cpp/transformers.js worker and a default model URL behind the existing worker protocol |
| 4 | Copy task ID in the task menu | 253 | S | One TASK_MENU item writing `t.id` to the clipboard |
| 5 | Review page: one list of all tasks with status pills | 181 | S | Add an "All" chip to review-home and a status pill in ROW_META when route is review-home |
| 6 | Render [[task:…]] links in row Details previews | 251 | S | Run the row-desc first line through the same link normaliser as md preview |
| 7 | Render Markdown in the project header notes | 117 | S | Use notesMarkdownHTML for `.pj-notes` |
| 8 | Reference search while typing | 57 | S | Debounced input handler instead of Enter-only |
| 9 | Pomodoro off by default; Clean up quick add text off by default in the Mindwtr style | 103, 12 | S | Mode-dependent defaults in defaultSettings / migrateDefaults |
| 10 | Mindwtr look: switch the editor to In-row with the look (currently only offered) | A37 | S | Apply MODES.mindwtr.detail when the look is picked from scratch |
| 11 | List h/l in the Vim help sheet | 280 | S | Add the rows to the vim keys table |


## PWA-possible rows (N/A or Native)

- 25 Global quick-add hotkey — System-wide capture window — Native — not testable here. PWA: no (no system-wide hotkey API for web apps)
- 26 Tray icon capture / tray count — Background tray with Focus count — Native — not testable here. PWA: partial (Badging API shows a count on the installed app icon; no tray icon or tray menu)
- 27 Share sheet / share target to Inbox — Share text/links from other apps — Present. PWA: yes (Chromium/Edge share target; not Safari).
- 28 URL-scheme capture (app://capture?title=…) — Deep-link capture and ope — Present. PWA: yes (protocol handlers in Chromium/Edge; Things-style trellis:// in the apps).
- 31 Home/lock-screen/macOS widgets — Focus list widgets with quick capture — N/A (web). PWA: no (manifest widgets are a Windows-only experiment; no iOS/Android home-screen widgets)
- 32 Android tile, voice actions, notification-bar capture, Tasker intents  — N/A (web). PWA: partial (manifest shortcuts give long-press app shortcuts on Android/desktop; no quick-settings tile, voice actions or Tasker intents)
- 171 App icon badge (iPhone/iPad) — Count on icon — Present. PWA: yes (installed PWAs on Chromium/Edge and iOS 16.4+ home-screen apps).
- 222 Folder / file sync (Syncthing, cloud drive folder) — data.json + attac — Native — not testable here. PWA: partial (File System Access API on Chromium desktop could read/write a sync folder; not Safari/Firefox/mobile)
- 226 iCloud / CloudKit sync — Apple-only native sync — N/A (web). PWA: no (CloudKit/iCloud sync is Apple-native only)
- 242 Desktop proxy URL — HTTP(S) proxy for sync — N/A (web). PWA: no (the browser uses the system proxy; a web page can't set one)
- 246 Apple Shortcuts actions (Capture, Open list, Get tasks) — App Intents — Native — not testable here. PWA: partial (Web Share Target and protocol handlers cover capture; no App Intents/Siri)
- 249 Local REST API (desktop, bearer token, full task CRUD) — Scripts on lo — Native — not testable here. PWA: no (a web page can't listen on localhost)
- 300 Global quick-add shortcut setting — Change or disable — Native — not testable here. PWA: no (no global shortcut API)
- 301 Launch at startup, tray, close behaviour, window decorations — Desktop — Native — not testable here. PWA: partial (window-controls-overlay title bar works in installed Chromium PWAs; no launch-at-login, tray or close-to-tray)
- 302 App lock (biometrics) — Lock on open/background — Different by design. PWA: partial (WebAuthn platform authenticator could add biometric unlock).
- 310 Desktop app (Windows, macOS, Linux) — Native Tauri app — Native — not testable here. PWA: partial (installed Chromium/Edge PWA gives a desktop window, offline, file/protocol handlers; not the native shell features)
- 311 Mobile apps (Android, iOS) — Native app — Native — not testable here. PWA: partial (installable on Android Chrome and iOS Safari home screen; push on iOS 16.4+; no native widgets)
- A32 Wearable companion (Apple Watch: capture, Focus, Pomodoro) — N/A (web). PWA: no (no watchOS/Wear OS web runtime)

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id, file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Capture | Quick-add input on every list view — Inline add field on list views; new items go to Inbox unless the view implies otherwise | `use/desktop.md` | **Present** | CAP-01 (t-capture.js) |  |
| 2 | Capture | @context, nested @a/b, quoted @"two words" — Adds contexts, slash makes hierarchy | `start/getting-started.md` | **Present** | CAP-02 (t-capture.js) |  |
| 2b | Capture | #tag, #"quoted tag" — Adds tags | `start/getting-started.md` | **Present** | CAP-02 (t-capture.js) |  |
| 3 | Capture | +Project, multi-word, +"Quoted" — Assigns to existing project, longest match | `start/getting-started.md` | **Present** | CAP-03 (t-capture.js) |  |
| 4 | Capture | !Area and /area:Name — Assigns to area | `start/getting-started.md` | **Present** | CAP-04 (t-capture.js) |  |
| 5 | Capture | %Person, %"Full Name" — Sets assignee, status unchanged | `use/areas-people.md` | **Present** | CAP-05 (t-capture.js) |  |
| 6 | Capture | /due: /start: /review: — Sets dates; ISO absolute dates | `start/getting-started.md` | **Present** | CAP-06 (t-capture.js) |  |
| 7 | Capture | /remind-due:<d> and /remind-start:<d> — Advance reminder at capture; needs timed date; 0m off | `use/desktop.md` | **Present** | CAP-07 (t-capture.js) |  |
| 8 | Capture | /energy: /priority: /estimate: (/duration alias) — Sets energy, priority, estimate; 1h30m form | `use/desktop.md` | **Present** | CAP-08 (t-capture.js) |  |
| 9 | Capture | /note:text and /link:url — Adds description / link | `start/getting-started.md` | **Present** | CAP-09 (t-capture.js) |  |
| 10 | Capture | /status tokens (/next /waiting /someday /reference /done /archived /inbox) — Sets status; explicit status wins over start-date rule | `start/getting-started.md` | **Present** | CAP-10 (t-capture.js) |  |
| 11 | Capture | Backslash escaping (\@ \# …) — Keeps symbol literal | `start/getting-started.md` | **Present** | CAP-11 (t-capture.js) |  |
| 12 | Capture | Trailing natural-language date becomes due — Only the end of the text is read; words kept unless Clean up is on (default off) | `use/desktop.md` | **Present** | CAP-12 (t-capture.js) | Trailing date becomes due and only the end of the text is read (CAP-12). Default differs: Trellis has Clean up quick add text on, Mindwtr off; with it off the words stay in the title exactly as in Mindwtr. |
| 13 | Capture | Detect natural-language dates toggle — Setting to keep dates literal | `use/desktop.md` | **Present** | CAP-13 (t-capture.js) |  |
| 14 | Capture | Localized date phrases (de, es, fr, ja, zh…) — Non-English date words detected when UI runs in that language | `use/desktop.md` | **Present** | CAP-14 (t-capture.js) |  |
| 15 | Capture | Day-first numeric dates (26.06., 26.06.2026) — Accepted date formats | `use/desktop.md` | **Present** | CAP-15 (t-capture.js) |  |
| 16 | Capture | Live preview chips under capture field, warning chip — Shows what was recognised before saving | `start/getting-started.md` | **Present** | CAP-16 (t-capture.js) |  |
| 17 | Capture | Start date on new capture puts task in Next — Unless a status is chosen; Someday/Waiting lists keep status | `start/getting-started.md` | **Present** | CAP-17 (t-capture.js) |  |
| 18 | Capture | Focus star beside Quick Add — Capture straight into Today's Focus (as Next) | `use/desktop.md` | **Present** | CAP-18 (t-capture.js) |  |
| 19 | Capture | Token autocomplete popup (@ # + ! % /) in capture and title — Suggestion list with arrow keys, Enter/Tab inserts | `use/desktop.md` | **Present** | CAP-19 (t-capture.js) |  |
| 20 | Capture | Add-task dialog keys (Shift+Enter keep open, Ctrl+Enter open editor) — Batch capture and open-in-editor shortcuts | `use/desktop.md` | **Present** | CAP-20 (t-capture.js) |  |
| 21 | Capture | Paste multi-line → one task per line; blank line keeps one task — Batch create with confirmation | `import/index.md` | **Present** | CAP-21 (t-capture.js) |  |
| 22 | Capture | Import .txt from capture UI — One quick-add line per task | `import/index.md` | **Present** | CAP-22 (t-capture.js) |  |
| 23 | Capture | Mind Sweep guided capture — Prompts across work/home/people/errands/someday | `use/gtd-workflow.md` | **Present** | CAP-23 (t-capture.js) |  |
| 24 | Capture | Quick Capture Destination picker — Shows/edits project, section or default Area before saving | `use/desktop.md` | **Present** | CAP-24 (t-capture.js) |  |
| 25 | Capture | Global quick-add hotkey — System-wide capture window | `use/desktop.md` | **Native — not testable here** |  | Desktop global capture hotkey (Tauri). PWA: no (no system-wide hotkey API for web apps) |
| 26 | Capture | Tray icon capture / tray count — Background tray with Focus count | `use/desktop.md` | **Native — not testable here** |  | Tray icon with Focus summary (desktop shell, W13N-03 builder test only). PWA: partial (Badging API shows a count on the installed app icon; no tray icon or tray menu) |
| 27 | Capture | Share sheet / share target to Inbox — Share text/links from other apps | `use/mobile.md` | **Present** | PWA-27-28 (t-pwa.js) | PWA share target (manifest share_target GET) creates an Inbox task with the shared title/text/URL (PWA-27-28). Native iOS Share Extension untested. PWA: yes (Chromium/Edge share target; not Safari). |
| 28 | Capture | URL-scheme capture (app://capture?title=…) — Deep-link capture and open-feature | `power-users/apple-shortcuts.md` | **Present** | PWA-27-28 (t-pwa.js) | web+trellis:// protocol handler: capture?title=… adds a task with quick-add parsing, show?id=today opens a view (PWA-27-28). PWA: yes (protocol handlers in Chromium/Edge; Things-style trellis:// in the apps). |
| 29 | Capture | Audio capture with transcription (cloud or offline Whisper, Smart Parse) — Mic in Quick Add and description | `use/desktop.md` | **Partial** | AI-29-30 (t-ai.js), CAP-29 (t-capture.js) | Cloud transcription works end to end: Ramble records (fake microphone), sends the audio to the provider's /audio/transcriptions, splits the text into tasks and keeps the recording as an attachment (AI-29-30). Offline mode ("On this device") only offers a model download from an address the user must supply; no engine or model ships, so offline transcription does not work out of the box (Mindwtr: offline Whisper). |
| 30 | Capture | Save audio attachments — Keep the voice note as attachment | `use/attachments.md` | **Present** | AI-29-30 (t-ai.js) |  |
| 31 | Capture | Home/lock-screen/macOS widgets — Focus list widgets with quick capture | `use/mobile.md` | **N/A (web)** |  | No widgets in a web page. PWA: no (manifest widgets are a Windows-only experiment; no iOS/Android home-screen widgets) |
| 32 | Capture | Android tile, voice actions, notification-bar capture, Tasker intents — OS capture surfaces | `use/mobile.md` | **N/A (web)** |  | Android OS capture surfaces. PWA: partial (manifest shortcuts give long-press app shortcuts on Android/desktop; no quick-settings tile, voice actions or Tasker intents) |
| 33 | Capture | Add Inbox item to a task's checklist — Right-click → Add to checklist…; inbox item trashed; Undo | `use/desktop.md` | **Present** | CAP-33 (t-capture.js) |  |
| 34 | Capture | Inbox session recap ("Completed in this session") — Collapsed list of items completed from Inbox this session | `use/desktop.md` | **Present** | CAP-34 (t-capture.js) |  |
| 35 | Clarify | Process Inbox guided wizard — Step-by-step GTD questions | `use/gtd-workflow.md` | **Present** | CL-35 (t-clarify.js) |  |
| 36 | Clarify | Quick (one-screen) processing mode — Compact alternative to guided | `use/desktop.md` | **Present** | CL-36 (t-clarify.js) |  |
| 37 | Clarify | Editable title with quick-add tokens; contexts add, status ignored, unknown +project stays — Refine during processing | `use/gtd-workflow.md` | **Present** | CL-37 (t-clarify.js) |  |
| 38 | Clarify | Not actionable → Trash / Someday / Reference / Incubate — Incubate = Someday + review date, returns to clarify | `use/gtd-workflow.md` | **Present** | CL-38 (t-clarify.js) |  |
| 39 | Clarify | Yes, but not yet → Start later — Next action with start date | `use/gtd-workflow.md` | **Present** | CL-39 (t-clarify.js) |  |
| 40 | Clarify | More than one step → make project + next action + extra actions back to Inbox — Project from capture | `use/gtd-workflow.md` | **Present** | CL-40 (t-clarify.js) |  |
| 41 | Clarify | Two-minute rule → Done — Do it now | `use/gtd-workflow.md` | **Present** | CL-41 (t-clarify.js) |  |
| 42 | Clarify | Delegate → Waiting For with note/person — Who should do it | `use/gtd-workflow.md` | **Present** | CL-42 (t-clarify.js) |  |
| 43 | Clarify | Pick contexts/tags, project and section during processing — Organize step | `use/gtd-workflow.md` | **Present** | CL-43 (t-clarify.js) |  |
| 44 | Clarify | Similar tasks hint (up to 3, incl. completed) — Duplicate warning, offline | `use/gtd-workflow.md` | **Present** | CL-44 (t-clarify.js) |  |
| 45 | Clarify | Saved links shown/added while processing — Open article before deciding | `use/gtd-workflow.md` | **Present** | CL-45 (t-clarify.js) |  |
| 46 | Clarify | Processing step toggles (2-min, project early, contexts, schedule, reference) — Shared settings | `use/desktop.md` | **Present** | CL-46 (t-clarify.js) |  |
| 47 | Clarify | Back to clarify (incubated items return on review date) — Shown in processing, stays Someday | `use/gtd-workflow.md` | **Present** | CL-38 (t-clarify.js) |  |
| 48 | Clarify | What's the next action? prompt after last project action (quick-add, Save & edit) — Keeps projects alive | `use/gtd-workflow.md` | **Present** | CL-48 (t-clarify.js) |  |
| 49 | Organize / lists | Next Actions full available list — Status next, available now | `use/gtd-workflow.md` | **Present** | ORG-49 (t-org.js) |  |
| 50 | Organize / lists | Waiting For list shows person name — Person visible even with details off | `use/desktop.md` | **Present** | ORG-50-51 (t-org.js) |  |
| 51 | Organize / lists | Waiting "Not due yet" group by review/start date — Deferred follow-ups folded | `use/weekly-review.md` | **Present** | ORG-50-51 (t-org.js) |  |
| 52 | Organize / lists | Someday/Maybe list — Incubated ideas | `use/desktop.md` | **Present** | ORG-52-53 (t-org.js) |  |
| 53 | Organize / lists | Someday sections (create, delete, group) — Named themes in Someday | `use/gtd-workflow.md` | **Present** | ORG-52-53 (t-org.js) |  |
| 54 | Organize / lists | Move to section… (bulk) and Someday projects in sections — Picker incl. New section; Undo | `use/desktop.md` | **Partial** | ORG-54 ✗ (t-org.js) | Bulk Move to… lists the Someday sections and moves the selection (ORG-54). Missing: "New section…" in that picker, a "Move to section…" entry in the task menu, and Undo on the "Moved" notice. |
| 55 | Organize / lists | Collapsible Projects heading in Someday/Waiting — Project rows within those lists | `use/gtd-workflow.md` | **Present** | ORG-55 (t-org.js) |  |
| 56 | Organize / lists | Reference list — Notes-first rows and editor | `use/desktop.md` | **Present** | ORG-56-59 (t-org.js) |  |
| 57 | Organize / lists | Reference multi-term literal search — All terms anywhere, case-insensitive | `use/desktop.md` | **Present** | ORG-56-59 (t-org.js) | Reference search filters on Enter, not while typing. |
| 58 | Organize / lists | Reference "Include archived projects" filter — Find material from closed projects | `use/desktop.md` | **Present** | ORG-56-59 (t-org.js) |  |
| 59 | Organize / lists | Reference checklists never complete the item — Tick entries as records | `use/desktop.md` | **Present** | ORG-56-59 (t-org.js) |  |
| 60 | Organize / lists | Group control on all lists (context/area/project/tag) — Per-list grouping incl. Inbox/Waiting/Someday/Reference/Done | `use/contexts-tags.md` | **Present** | ORG-60-61 (t-org.js) |  |
| 61 | Organize / lists | Per-list remembered grouping and folded groups — Each list remembers its grouping/folds per device | `use/desktop.md` | **Present** | ORG-60-61 (t-org.js) |  |
| 62 | Organize / lists | Done grouping by completion date (Today, Yesterday, Previous 7 days, months) — Log-style grouping | `use/desktop.md` | **Present** | ORG-62 (t-org.js) |  |
| 63 | Organize / lists | Sort control on lists (due, start, review, priority, estimate, title, created, completion) — Sort dropdown per list; per project synced | `use/desktop.md` | **Present** | ORG-63 (t-org.js) |  |
| 64 | Organize / lists | Details toggle (first description line in rows) — Show/hide description preview | `use/desktop.md` | **Present** | ORG-64 (t-org.js) |  |
| 65 | Organize / lists | List density Comfortable/Compact/Condensed + Ctrl+Shift+C — Row density setting and shortcut | `use/desktop.md` | **Present** | ORG-65 (t-org.js) |  |
| 66 | Organize / lists | Drag task onto sidebar status lists (Inbox, Someday, Waiting, Reference, History) — Change status by drop, Undo | `use/desktop.md` | **Present** | ORG-66 (t-org.js) |  |
| 67 | Organize / lists | Postponement hourglass badge after 3 pushes — Nudge to re-clarify | `use/desktop.md` | **Present** | ORG-67 (t-org.js) |  |
| 68 | Organize / lists | Copy Title / Copy task details / Ctrl+C on highlighted task — Clipboard actions with toast | `use/desktop.md` | **Present** | ORG-68 (t-org.js) |  |
| 69 | Organize / lists | Rename task inline from ⋯ menu — Enter saves, Esc cancels | `use/desktop.md` | **Present** | ORG-69 (t-org.js) |  |
| 70 | Organize / lists | Right-click context menus on tasks/projects — Task actions, Move to, Dates, Priority panels | `use/desktop.md` | **Present** | ORG-70 (t-org.js) |  |
| 71 | Organize / lists | Ctrl/Cmd-click and Shift-click multi-select — Select without Select mode; range select | `use/desktop.md` | **Present** | ORG-71 (t-org.js) |  |
| 72 | Organize / lists | History with Done and Archived tabs — Short-term log and filed history | `use/desktop.md` | **Present** | ORG-72-76 (t-org.js) |  |
| 73 | Organize / lists | Archived Tasks / Projects switch — Restore reactivates project; delete to Trash | `use/desktop.md` | **Present** | ORG-72-76 (t-org.js) |  |
| 74 | Organize / lists | Open archived task read-only — View notes without restoring | `use/desktop.md` | **Present** | ORG-72-76 (t-org.js) |  |
| 75 | Organize / lists | Correct completion timestamp after completing — Click Completed timestamp | `use/desktop.md` | **Present** | ORG-72-76 (t-org.js) |  |
| 76 | Organize / lists | Restore archived task to Inbox — Row restore action | `use/desktop.md` | **Present** | ORG-72-76 (t-org.js) |  |
| 77 | Organize / lists | Trash: restore, delete permanently (confirm), Clear Trash — Deleted tasks and projects | `use/desktop.md` | **Present** | ORG-77-79 (t-org.js) |  |
| 78 | Organize / lists | Trash multi-select restore/delete — Select / Select all | `use/desktop.md` | **Present** | ORG-77-79 (t-org.js) |  |
| 79 | Organize / lists | Trash auto-purge after 90 days — Fixed retention | `use/desktop.md` | **Present** | ORG-77-79 (t-org.js) |  |
| 80 | Organize / lists | Auto-archive Done after N days (default 7, Never) — Lowering the delay archives immediately | `use/desktop.md` | **Present** | ORG-80-81 (t-org.js) |  |
| 81 | Organize / lists | Archive retention (delete archived after N days, default Never, confirm) — Permanent cleanup policy | `use/desktop.md` | **Present** | ORG-80-81 (t-org.js) |  |
| 82 | Organize / lists | Cancel task (kept in Archive, marked Cancelled) — Not counted as completed | `use/gtd-workflow.md` | **Present** | ORG-82-83 (t-org.js) |  |
| 83 | Organize / lists | Cancel recurring series — Archive current occurrence, no next | `use/gtd-workflow.md` | **Present** | RC-157-158 (t-dates.js), ORG-82-83 (t-org.js) |  |
| 84 | Organize / lists | Cancel project (Closed: Completed or Cancelled; Reactivate restores) — Keeps record | `use/gtd-workflow.md` | **Present** | ORG-84 (t-org.js) |  |
| 85 | Organize / lists | Bulk actions: status, destination, add/remove tag, add/remove context, delete — Selection action bar | `use/desktop.md` | **Present** | ORG-85 (t-org.js) |  |
| 86 | Organize / lists | Bulk organize dates (Start/Due/Review, Today/Tomorrow) and create destination inline — Mobile bulk organize sheet | `use/mobile.md` | **Present** | OR-A05-A15-A30-86 (t-set.js) |  |
| 87 | Focus | Focus dashboard sections in order (Today's Focus, Today, Next Actions, Review Due, Upcoming) — Engage dashboard, not full inventory | `use/desktop.md` | **Present** | FOC-87-90 (t-focus.js) |  |
| 88 | Focus | Today's Focus star with configurable limit — Limit counts arrived stars only | `use/desktop.md` | **Present** | FOC-88-89 (t-focus.js) |  |
| 89 | Focus | Queued future-start stars — Star in Upcoming; joins on start day; no slot used | `use/gtd-workflow.md` | **Present** | FOC-88-89 (t-focus.js), FOC-89ui (t-focus.js) |  |
| 90 | Focus | Today section incl. overdue, due today, starting today; Later today group — Time-ordered | `use/gtd-workflow.md` | **Present** | FOC-87-90 (t-focus.js) |  |
| 91 | Focus | Include tasks starting today in Today (setting) — Synced GTD setting | `use/desktop.md` | **Present** | FOC-91 (t-focus.js) |  |
| 92 | Focus | Default Next Actions order (due-soon, undated, far-future; then priority, start, created) — Focus sort logic | `use/gtd-workflow.md` | **Present** | FOC-87-90 (t-focus.js) |  |
| 93 | Focus | Review Due with Mark reviewed / Review in 1 week — Tickler queue | `use/gtd-workflow.md` | **Present** | FOC-93 (t-focus.js) |  |
| 94 | Focus | Upcoming 7-day preview with appear date — Includes recurring next dates | `use/gtd-workflow.md` | **Present** | FOC-87-90 (t-focus.js) |  |
| 95 | Focus | Focus filters for contexts and tags (include/exclude) — Grouped picker | `use/desktop.md` | **Present** | FOC-95-97 (t-focus.js) |  |
| 96 | Focus | Saved Focus filters (chips, All, delete) — Reusable criteria incl. project, priority, energy, estimate | `use/desktop.md` | **Present** | FOC-95-97 (t-focus.js) |  |
| 97 | Focus | Task dates filter (Today, 7/14/30 days, All upcoming, Overdue + 7) — Date-range filter | `use/desktop.md` | **Present** | FOC-95-97 (t-focus.js) |  |
| 98 | Focus | Group next actions by (Next Actions only) — Context grouping with No context last | `use/desktop.md` | **Present** | FOC-98-99 (t-focus.js) |  |
| 99 | Focus | Focus only / Expand sections (fold others, counts visible) — Section folding with remembered state | `use/gtd-workflow.md` | **Present** | FOC-98-99 (t-focus.js) |  |
| 100 | Focus | Zen / focus mode (hide sidebar, 800px) — Ctrl+\\ | `use/desktop.md` | **Present** | FOC-100 (t-focus.js) |  |
| 101 | Focus | Manual reorder of Today's Focus — Drag grip; synced | `use/gtd-workflow.md` | **Present** | FOC-101 (t-focus.js) |  |
| 102 | Focus | Relative weekday dates in Focus rows (Today, Tomorrow, weekday) — Exact date on hover | `use/desktop.md` | **Present** | FOC-102 (t-focus.js) |  |
| 103 | Focus | Pomodoro panel (15/3, 25/5, 50/10, one custom) — Optional, off by default | `use/pomodoro-focus.md` | **Present** | FOC-103-107 (t-focus.js) | Pomodoro is enabled by default (Mindwtr: off by default); the panel only opens from the Timer button. |
| 104 | Focus | Link timer to task, Mark task done — Optional task link | `use/pomodoro-focus.md` | **Present** | FOC-103-107 (t-focus.js) |  |
| 105 | Focus | Time Spent from linked focus sessions — Single total per task | `use/pomodoro-focus.md` | **Present** | FOC-103-107 (t-focus.js) |  |
| 106 | Focus | Play button on task row starts session — Hover play button with session count | `use/pomodoro-focus.md` | **Present** | FOC-103-107 (t-focus.js) |  |
| 107 | Focus | Session-end alert switch and collapsible timer — Sound/notification; slim row | `use/pomodoro-focus.md` | **Present** | FOC-103-107 (t-focus.js) |  |
| 108 | Projects & sections | Projects with tasks, counts in sidebar — Multi-step outcomes | `use/desktop.md` | **Present** | PRJ-108 (t-proj.js) |  |
| 109 | Projects & sections | Sequential and Parallel flow — Only first available task reaches Focus | `use/desktop.md` | **Present** | PRJ-109-111 (t-proj.js) |  |
| 110 | Projects & sections | Sequential across sections / within sections / Per-section flow labels — Section-level sequencing | `use/desktop.md` | **Present** | PRJ-109-111 (t-proj.js) |  |
| 111 | Projects & sections | Later in sequence tasks muted with label — Queued tasks visible in project | `use/gtd-workflow.md` | **Present** | PRJ-109-111 (t-proj.js) |  |
| 112 | Projects & sections | Project status Active, Waiting, Someday, Archived — Status picker | `use/desktop.md` | **Present** | PRJ-112-113 (t-proj.js) |  |
| 113 | Projects & sections | Areas group projects; drag project onto area — Sidebar organisation | `use/desktop.md` | **Present** | PRJ-112-113 (t-proj.js) |  |
| 114 | Projects & sections | Drag task onto a project in the sidebar — Move with Undo toast | `use/desktop.md` | **Present** | PRJ-114 (t-proj.js) |  |
| 115 | Projects & sections | Project tags and tag filter — Filter project list by tag | `use/desktop.md` | **Present** | PRJ-115 (t-proj.js) |  |
| 116 | Projects & sections | References section in project (incl. tag-matched references) — Reference material below tasks | `use/desktop.md` | **Present** | PRJ-116-117 (t-proj.js) |  |
| 117 | Projects & sections | Project notes / support material — Planning notes | `use/desktop.md` | **Present** | PRJ-116-117 (t-proj.js) | Project notes are shown as raw Markdown in the project header (e.g. **bold**). |
| 118 | Projects & sections | Sections: add, rename, delete, reorder, + add task in section — Headings inside a project | `use/desktop.md` | **Present** | PRJ-118 (t-proj.js), PRJ-118b (t-proj.js) |  |
| 119 | Projects & sections | Columns view of sections with drag between — Side-by-side sections | `use/desktop.md` | **Present** | PRJ-119 (t-proj.js) |  |
| 120 | Projects & sections | Project start and due dates (Timeline span) — Project bars on Timeline | `use/desktop.md` | **Present** | PRJ-120-121 (t-proj.js) |  |
| 121 | Projects & sections | Project review date — Tickler for project review | `use/desktop.md` | **Present** | PRJ-120-121 (t-proj.js) |  |
| 122 | Projects & sections | Complete project (tasks completed, Completed section, Reactivate) — Header ⋯ menu | `use/desktop.md` | **Present** | PRJ-122 (t-proj.js) |  |
| 123 | Projects & sections | Duplicate project (sections and tasks, fresh copy) — Template projects | `use/reusable-lists.md` | **Present** | PRJ-123 (t-proj.js) |  |
| 124 | Projects & sections | Convert project to section of another project — Move simple project into destination; Undo | `use/desktop.md` | **Present** | PRJ-124 (t-proj.js) |  |
| 125 | Projects & sections | Create project from task (+ turn checklist items into tasks) — Expansion option, original trashed | `use/desktop.md` | **Present** | PRJ-125 (t-proj.js) |  |
| 126 | Projects & sections | Priority (starred) projects at top of area — Up to five | `use/mobile.md` | **Present** | PRJ-126 (t-proj.js) |  |
| 127 | Projects & sections | Project colour with Use Area colour inheritance — Override or inherit | `use/areas-people.md` | **Present** | PRJ-127 (t-proj.js) |  |
| 128 | Projects & sections | Link calendar event to project — Next scheduled commitment reference | `use/calendar-integration.md` | **Present** | PRJ-128 (t-proj.js) |  |
| 129 | Projects & sections | Deleting a project keeps its tasks (detached) — No cascading delete | `use/gtd-workflow.md` | **Present** | PRJ-129 (t-proj.js) |  |
| 130 | Areas, contexts, tags, people | Areas create, rename, colour, delete (tasks kept) — Responsibility buckets | `use/areas-people.md` | **Present** | AR-130 (t-areas.js) |  |
| 131 | Areas, contexts, tags, people | Area filter Selected → Excluded → Off across views; Inbox unified — Global area switcher | `use/areas-people.md` | **Present** | AR-131-133 (t-areas.js) |  |
| 132 | Areas, contexts, tags, people | Area switcher control location (sidebar bottom / mobile header) — Single dropdown summary with reset | `use/areas-people.md` | **Present** | AR-132 (t-areas.js) |  |
| 133 | Areas, contexts, tags, people | Area keyboard 1–9 and 0 — Switch/clear area filter | `use/keyboard-shortcuts.md` | **Present** | AR-131-133 (t-areas.js) |  |
| 134 | Areas, contexts, tags, people | Contexts view: click to filter, Ctrl-click multi-select, All/Any — Context/tag browser with task list | `use/desktop.md` | **Present** | AR-134-136 (t-areas.js) |  |
| 135 | Areas, contexts, tags, people | Drag task onto a context to add it — Undo toast | `use/desktop.md` | **Present** | AR-134-136 (t-areas.js) |  |
| 136 | Areas, contexts, tags, people | Parent context includes children — @work matches @work/meetings | `use/contexts-tags.md` | **Present** | AR-134-136 (t-areas.js) |  |
| 137 | Areas, contexts, tags, people | Context/tag manager (add before use, rename, merge, delete) — Settings → Manage | `use/contexts-tags.md` | **Present** | AR-137 (t-areas.js) |  |
| 138 | Areas, contexts, tags, people | People manager (notes, reference link, task count → search) — Reusable assignees | `use/areas-people.md` | **Present** | AR-138-140 (t-areas.js) |  |
| 139 | Areas, contexts, tags, people | Assigned to field with New Person — Create while assigning | `use/areas-people.md` | **Present** | AR-138-140 (t-areas.js) |  |
| 140 | Areas, contexts, tags, people | person:"Name" search (assignee or @name context) — Combined person list | `use/areas-people.md` | **Present** | AR-138-140 (t-areas.js) |  |
| 141 | Areas, contexts, tags, people | Saved Context filters (statuses, exclude projects) — Reusable context views and widget lists | `use/contexts-tags.md` | **Present** | AR-141 (t-areas.js) |  |
| 142 | Areas, contexts, tags, people | Autocomplete includes contexts from completed tasks — Suggestions while typing | `use/contexts-tags.md` | **Present** | CAP-19 (t-capture.js) |  |
| 143 | Dates & status rules | Dates never change status (except Inbox + start → Next) — Status and dates separate | `use/gtd-workflow.md` | **Present** | DT-143-145 (t-dates.js) |  |
| 144 | Dates & status rules | Start date defers availability (timed start hides until time) — Defer gate | `use/gtd-workflow.md` | **Present** | DT-143-145 (t-dates.js) |  |
| 145 | Dates & status rules | Someday/Waiting keep status when dated — Ticklers and follow-ups | `use/gtd-workflow.md` | **Present** | DT-143-145 (t-dates.js) |  |
| 146 | Dates & status rules | Review date tickler — Surfaces in Review Due | `use/gtd-workflow.md` | **Present** | FOC-93 (t-focus.js) |  |
| 147 | Dates & status rules | Relative start lead time follows due date (incl. recurrence) — Offset is source of truth | `use/gtd-workflow.md` | **Present** | DT-147 (t-dates.js) |  |
| 148 | Dates & status rules | Due date deadline emphasis and overdue styling — Display, sorting pressure | `use/gtd-workflow.md` | **Present** | DT-148 (t-dates.js) |  |
| 149 | Dates & status rules | Recurring task without start stays hidden until next date — Different from one-off due tasks | `use/recurring-tasks.md` | **Present** | DT-149-159 (t-dates.js) |  |
| 150 | Dates & status rules | Date picker quick suggestions (Today, Tomorrow, +2, +3, Next week, Next month, No date) — Beside month grid | `use/desktop.md` | **Present** | DT-143-145 (t-dates.js) |  |
| 151 | Recurrence | Daily / weekly / monthly / yearly with Repeat every N — Recurrence field | `use/recurring-tasks.md` | **Present** | RC-151 (t-dates.js) |  |
| 152 | Recurrence | Weekly weekdays; monthly several days; nth weekday; last weekday (Mon–Fri) — Custom monthly patterns | `use/recurring-tasks.md` | **Present** | RC-152-153 (t-dates.js) |  |
| 153 | Recurrence | Month-end anchor (31st → last day; 30th returns after Feb) — Anchor day | `use/recurring-tasks.md` | **Present** | RC-152-153 (t-dates.js) |  |
| 154 | Recurrence | Strict (fixed cadence, skip missed on late completion) — Default strategy | `use/recurring-tasks.md` | **Present** | RC-154-156 (t-dates.js) |  |
| 155 | Recurrence | Repeat after completion — Next from completion day | `use/recurring-tasks.md` | **Present** | RC-154-156 (t-dates.js) |  |
| 156 | Recurrence | Ends: Never / On date / After N (count includes current) — Stop series | `use/recurring-tasks.md` | **Present** | RC-154-156 (t-dates.js) |  |
| 157 | Recurrence | Skip this occurrence (fixed schedule only) — Archive without completing, create next | `use/recurring-tasks.md` | **Present** | RC-157-158 (t-dates.js) |  |
| 158 | Recurrence | Reset checklist for next occurrence (toggle, default on) — Checklist carry-over control | `use/recurring-tasks.md` | **Present** | RC-157-158 (t-dates.js) |  |
| 159 | Recurrence | Undated recurring task gets next start from completion day — No deadline added | `use/recurring-tasks.md` | **Present** | DT-149-159 (t-dates.js) |  |
| 160 | Recurrence | Show future occurrences in Calendar (preview only) — Planning preview | `use/recurring-tasks.md` | **Present** | RC-160 (t-dates.js) |  |
| 161 | Recurrence | Complete with actual earlier time affects next date — Right-click complete / long-press Done | `use/recurring-tasks.md` | **Present** | RC-161 (t-dates.js) |  |
| 162 | Recurrence | Recurrence icon visible with details hidden; full description in details — Row icon + description | `use/desktop.md` | **Present** | RC-151 (t-dates.js) |  |
| 163 | Reminders & notifications | Due and start reminders at explicit times — Device notifications | `use/desktop.md` | **Present** | RM-163-170 (t-rem.js) |  |
| 164 | Reminders & notifications | Before-start alert 5/15/30/60 min — Optional lead | `use/desktop.md` | **Present** | RM-164-166 (t-rem.js) |  |
| 165 | Reminders & notifications | Advance due reminder 5m … 1 week — One alert before due time | `use/desktop.md` | **Present** | RM-164-166 (t-rem.js) |  |
| 166 | Reminders & notifications | Repeat reminder after due (5–60 min) — Nag until handled | `use/desktop.md` | **Present** | RM-164-166 (t-rem.js) |  |
| 167 | Reminders & notifications | Default task reminders Send/Skip; per task Use default/Send/Skip/Start only/Due only — Reminder mode | `use/desktop.md` | **Present** | RM-167 (t-rem.js) | Default Send/Skip is the pair of global start/due switches rather than one default. |
| 168 | Reminders & notifications | Morning briefing and evening review digests — Separate switches and times | `use/desktop.md` | **Present** | RM-168-169 (t-rem.js) |  |
| 169 | Reminders & notifications | Weekly review reminder (day/time) — Notification to start review | `use/desktop.md` | **Present** | RM-168-169 (t-rem.js) |  |
| 170 | Reminders & notifications | System notifications — OS-level alerts | `use/desktop.md` | **Present** | RM-163-170 (t-rem.js) |  |
| 171 | Reminders & notifications | App icon badge (iPhone/iPad) — Count on icon | `use/mobile.md` | **Present** | RM-171 (t-rem.js) | Badge count via the Badging API (navigator.setAppBadge, Today count by default, setting for other counts) - RM-171 with a stubbed API. PWA: yes (installed PWAs on Chromium/Edge and iOS 16.4+ home-screen apps). |
| 172 | Reviews | Weekly Review wizard (Inbox, Stale, Calendar, Waiting, Projects, Someday, Complete) — Guided steps; empty steps skipped | `use/weekly-review.md` | **Present** | RV-172-173 (t-review.js) |  |
| 173 | Reviews | Stale items (14+ days, inactive projects; future review/start excluded) — Catch drift | `use/weekly-review.md` | **Present** | RV-172-173 (t-review.js) |  |
| 174 | Reviews | Projects step: add next action with quick-add, Save & edit, complete project in review — Without leaving the review | `use/weekly-review.md` | **Present** | RV-174 (t-review.js) |  |
| 175 | Reviews | Waiting step follows review/start date — Not due yet folded | `use/weekly-review.md` | **Present** | ORG-50-51 (t-org.js), RV-175-176 (t-review.js) |  |
| 176 | Reviews | Someday step with Not due yet group — Activate or delete | `use/weekly-review.md` | **Present** | RV-175-176 (t-review.js) |  |
| 177 | Reviews | Complete screen: week look-back counts and system status lines — Completed actions, projects moved, estimates/time | `use/weekly-review.md` | **Present** | RV-177-178 (t-review.js) |  |
| 178 | Reviews | Share my reflection card (PNG with note) — Optional share image | `use/weekly-review.md` | **Present** | RV-177-178 (t-review.js) |  |
| 179 | Reviews | Review resumes at saved step — Persisted step | `use/daily-review.md` | **Present** | RV-179 (t-review.js) |  |
| 180 | Reviews | Daily Review (Today+Calendar, Inbox, Waiting, Focus, Complete) — Lightweight reset; Focus step toggle | `use/daily-review.md` | **Present** | RV-180 (t-review.js) |  |
| 181 | Reviews | Review page: all tasks with status pills, Daily/Weekly buttons — Review workspace list | `use/desktop.md (screenshot review-workspace.webp)` | **Partial** | RV-181 ✗ (t-review.js) | Review page has Daily/Weekly start buttons and per-status counts with a list of one status at a time (RV-181). Missing: rows carry no status pill / no single all-tasks list as in Mindwtr. |
| 182 | Reviews | AI review analysis (Someday, Archive, Break down, Keep) — Suggestions in stale step | `use/weekly-review.md` | **Present** | AI-182 (t-ai.js) |  |
| 183 | Search & filters | Global search with / and Ctrl/Cmd+K — Search tasks and projects | `use/desktop.md` | **Present** | SR-183-185 (t-cal.js) |  |
| 184 | Search & filters | Operators status, -status, context, tag, @ # %, assigned, project, location/where, id, due, start, created, OR, leading - negation — Search grammar | `use/desktop.md` | **Present** | SR-183-185 (t-cal.js) |  |
| 185 | Search & filters | Date values today, tomorrow, 7d, 2w, 1m, ISO — Relative dates | `use/desktop.md` | **Present** | SR-183-185 (t-cal.js) |  |
| 186 | Search & filters | Search Filters panel (status, scope, area, due, location, context, tag; include Done/Archived) — Optional text | `use/desktop.md` | **Present** | SR-186 (t-cal.js) |  |
| 187 | Search & filters | Saved searches in sidebar; delete; own sort — Shortcuts for queries | `use/desktop.md` | **Present** | SR-187 (t-cal.js) |  |
| 188 | Calendar | Month, Week, Day, Schedule views — Planning surface | `use/calendar-integration.md` | **Present** | CA-188-190 (t-cal.js) |  |
| 189 | Calendar | Week view 2–7 days — Day-count control | `use/calendar-integration.md` | **Present** | CA-188-190 (t-cal.js) |  |
| 190 | Calendar | Timed due markers; date-only in all-day lane — Deadlines vs work blocks | `use/desktop.md` | **Present** | CA-188-190 (t-cal.js) |  |
| 191 | Calendar | Drag to reschedule / resize blocks (5-min snap) — Direct manipulation | `use/mobile.md` | **Present** | CA-191 (t-cal.js) |  |
| 192 | Calendar | Plan next actions panel (Day/Week) — Unscheduled next actions and due-unscheduled | `use/calendar-integration.md` | **Present** | CA-192-193 (t-cal.js) |  |
| 193 | Calendar | Schedule existing or new task with conflict check; earliest free slot — Uses estimate as duration | `use/calendar-integration.md` | **Present** | CA-192-193 (t-cal.js) |  |
| 194 | Calendar | Completed toggle (done tasks on completion day, muted, not draggable) — Look back | `use/calendar-integration.md` | **Present** | CA-194 (t-cal.js) |  |
| 195 | Calendar | Calendar state in URL (view, date, month) — Bookmarkable windows | `use/calendar-integration.md` | **Present** | CA-188-190 (t-cal.js) |  |
| 196 | Calendar | Remove from calendar (task menu) — Clear schedule | `use/desktop.md` | **Present** | CA-196 (t-cal.js) |  |
| 197 | Calendar | External ICS subscriptions (read-only overlay, cached) — Settings → Integrations → Calendar | `use/calendar-integration.md` | **Present** | CA-197-200 (t-cal.js) |  |
| 198 | Calendar | Create task from an external event — Copies title, time, location, notes | `use/calendar-integration.md` | **Present** | CA-197-200 (t-cal.js) |  |
| 199 | Calendar | Show in Areas for external calendars — Area-scoped calendars | `use/calendar-integration.md` | **Present** | CA-197-200 (t-cal.js), MS-199 (t-misc.js) |  |
| 200 | Calendar | ICS CATEGORIES split into calendars, feed colours — Per-category toggles | `use/calendar-integration.md` | **Partial** | CA-197-200 (t-cal.js), CA-200hide (t-cal.js), CA-200bug ✗ (t-cal.js) | Category calendars, colours and per-category toggles work and survive a reload (CA-200hide). Bug: when the feed also has an uncategorised recurring event (RRULE), hiding a category does not hide its events until the page is reloaded (CA-200bug). |
| 201 | Calendar | Push tasks to device calendar (one-way) — Dedicated Mindwtr calendar | `use/calendar-integration.md` | **Different by design** |  | Read-only calendar feed from the server (SRV-202) and Google/Outlook two-way sync instead of writing to the device calendar; the native mirror (W13N-08) is untested here. |
| 202 | Calendar | Calendar subscription feed from the server (generate, regenerate, revoke) — Read-only .ics of open scheduled tasks | `data-sync/self-hosted-cloud.md` | **Present** | CA-202 (t-cal.js), SRV-202 (t-server.js) |  |
| 203 | Board & Timeline | Board with Inbox, Next, Waiting, Someday, Done columns; drag changes status — Kanban by status | `use/desktop.md` | **Present** | BD-203-205 (t-cal.js) |  |
| 204 | Board & Timeline | Manual card order per column — Cleared when status changes | `use/desktop.md` | **Present** | BD-203-205 (t-cal.js) |  |
| 205 | Board & Timeline | Board search and quick filters (contexts/tags tri-state, due, projects) — Narrow cards | `use/desktop.md` | **Present** | BD-203-205 (t-cal.js) |  |
| 206 | Board & Timeline | Timeline: bars start→due coloured by project, today line, zoom day/week/month, drag/resize — Global dated overview | `use/desktop.md` | **Present** | BD-206-207 (t-cal.js), PRJ-120-121 (t-proj.js) |  |
| 207 | Board & Timeline | Timeline vertical reorder shares project order — Keyboard reordering | `use/desktop.md` | **Present** | BD-206-207 (t-cal.js) |  |
| 208 | Import, export, backup | Export backup (JSON) — Full data file | `data-sync/backup-restore.md` | **Present** | IO-208-209 (t-io.js) |  |
| 209 | Import, export, backup | Restore backup (validate, summary, replace, Undo) — Local replacement | `data-sync/backup-restore.md` | **Present** | IO-208-209 (t-io.js) |  |
| 210 | Import, export, backup | Merge backup (newer wins, deletions kept) — Combine instances | `data-sync/backup-restore.md` | **Present** | IO-210 (t-io.js) |  |
| 211 | Import, export, backup | Recovery snapshots list — Roll back import/restore later | `data-sync/backup-restore.md` | **Present** | IO-211 (t-io.js) |  |
| 212 | Import, export, backup | Export Mindwtr CSV / Import Mindwtr CSV — Spreadsheet round trip | `import/mindwtr-csv.md` | **Present** | IO-212 (t-io.js) |  |
| 213 | Import, export, backup | Todoist CSV and ZIP import — Projects, sections, labels, subtasks as checklist | `import/todoist.md` | **Present** | IO-213-216 (t-io.js) |  |
| 214 | Import, export, backup | TickTick CSV and ZIP import — Folders → areas, lists → projects | `import/ticktick.md` | **Present** | IO-213-216 (t-io.js) |  |
| 215 | Import, export, backup | DGT GTD JSON and ZIP import — Folders, contexts, checklists | `import/dgt-gtd.md` | **Present** | IO-213-216 (t-io.js) |  |
| 216 | Import, export, backup | OmniFocus CSV / JSON / ZIP import — Folders, defer → start, flags | `import/omnifocus.md` | **Present** | IO-213-216 (t-io.js) |  |
| 217 | Import, export, backup | Apple Reminders import — iOS list import | `data-sync/index.md` | **Different by design** | MS-217 (t-misc.js) | Mindwtr reads iOS Reminders natively; Trellis imports a Reminders .ics/CSV export (MS-217: list → project, due date). |
| 218 | Import, export, backup | Export as TaskNotes (ZIP of Markdown) — Obsidian TaskNotes plugin | `data-sync/index.md` | **Present** | IO-218 (t-io.js) |  |
| 219 | Import, export, backup | Import preview with counts and warnings; Undo import — Verify or roll back | `import/index.md` | **Present** | IO-213-216 (t-io.js) |  |
| 220 | Import, export, backup | Generic CSV column mapping — Fallback for other apps | `import/index.md` | **Present** | IO-220 (t-io.js) | Now a column-mapping dialog (was Different by design). |
| 221 | Import, export, backup | Attachment orphan cleanup — Manual cleanup in Settings → Data | `use/attachments.md` | **Present** | IO-221 (t-io.js) |  |
| 222 | Sync | Folder / file sync (Syncthing, cloud drive folder) — data.json + attachments in a folder | `data-sync/index.md` | **Native — not testable here** |  | "Folder on this device (apps only)" is disabled in the web and PWA builds. PWA: partial (File System Access API on Chromium desktop could read/write a sync folder; not Safari/Firefox/mobile) |
| 223 | Sync | WebDAV sync (Nextcloud etc.) — BYOS endpoint | `data-sync/webdav.md` | **Present** | PWA-223 (t-pwa.js) | WebDAV is offered only in the PWA/app builds (disabled in the plain page). |
| 224 | Sync | Self-hosted server sync (GET/PUT /v1/data, server-side merge) — Own sync endpoint | `data-sync/self-hosted-cloud.md` | **Present** | SRV-224-227 (t-server.js), SY-224app-229 (t-sync.js) |  |
| 225 | Sync | Dropbox OAuth sync — App-folder sync | `data-sync/dropbox.md` | **Present** | DBX-225 (t-dbx.js) | Tested with a pasted access token against a local Dropbox fake; the OAuth PKCE redirect itself was not exercised. |
| 226 | Sync | iCloud / CloudKit sync — Apple-only native sync | `data-sync/icloud.md` | **N/A (web)** |  | Apple-only. PWA: no (CloudKit/iCloud sync is Apple-native only) |
| 227 | Sync | Per-item merge with tombstones and delete-vs-live window — Revision-aware LWW; live edit kept within 30 s | `data-sync/index.md` | **Present** | SRV-224-227 (t-server.js) |  |
| 228 | Sync | Auto-sync triggers (startup, change, focus, heartbeat, retry backoff) — Background sync schedule | `data-sync/index.md` | **Present** | SY-224app-229 (t-sync.js), SY-228 (t-sync.js) |  |
| 229 | Sync | Sync status, last sync, history, conflict count — Settings → Sync | `data-sync/index.md` | **Present** | SY-224app-229 (t-sync.js) |  |
| 230 | Sync | Settings sync options (choose groups) — Theme, language, GTD, calendars, AI, filters | `data-sync/index.md` | **Present** | SY-230 (t-sync.js) |  |
| 231 | Sync | Sync encryption (passphrase, AES-256-GCM) — End-to-end for file/WebDAV/Dropbox | `data-sync/index.md` | **Present** | SY-231 (t-sync.js) |  |
| 232 | Sync | Server REST tasks: list/filter, create, get, patch, delete, complete, archive — Cloud API convenience routes | `developers/cloud-api.md` | **Present** | SRV-232 (t-server.js) |  |
| 233 | Sync | Server REST projects CRUD — Cloud API | `developers/cloud-api.md` | **Present** | SRV-233-234 (t-server.js) |  |
| 234 | Sync | Server REST areas and sections — Cloud API | `developers/cloud-api.md` | **Present** | SRV-233-234 (t-server.js) |  |
| 235 | Sync | Server search endpoint — GET /v1/search | `developers/cloud-api.md` | **Present** | SRV-235 (t-server.js) |  |
| 236 | Sync | Server capture webhook + capture-only tokens + captureId replay — POST /v1/capture | `power-users/capture-webhook.md` | **Present** | SRV-236 (t-server.js) |  |
| 237 | Sync | Server attachments and orphan cleanup — /v1/attachments/… | `developers/cloud-api.md` | **Present** | SRV-237 (t-server.js) |  |
| 238 | Sync | Server ETag / If-Match on task and project reads — Optimistic concurrency | `developers/cloud-api.md` | **Present** | SRV-238-N7 (t-server.js) |  |
| 239 | Sync | Server MCP adapter — AI clients via your server | `power-users/mcp.md` | **Present** | SRV-239 (t-server.js) |  |
| 240 | Sync | HTTPS required except private hosts — Transport rule | `data-sync/self-hosted-cloud.md` | **Present** | SY-240-A19 (t-sync.js) |  |
| 241 | Sync | Workspaces (separate libraries) — Personal/Work switcher | `use/desktop.md` | **Present** | SY-241 (t-sync.js) |  |
| 242 | Sync | Desktop proxy URL — HTTP(S) proxy for sync | `data-sync/index.md` | **N/A (web)** |  | Desktop proxy. PWA: no (the browser uses the system proxy; a web page can't set one) |
| 243 | Sync | Diagnostics / debug logs export — Bug report logs | `data-sync/diagnostics-logs.md` | **Present** | SY-243 (t-sync.js) |  |
| 244 | Integrations | Email capture (desktop IMAP folder watch) — Each message → Inbox task | `power-users/email-capture.md` | **Different by design** |  | Mindwtr desktop watches an IMAP folder. Trellis captures mail through the sync server's e-mail-in URL (SRV-245, SRV-G1). The server IMAP watcher (W13I) exists but was not exercised here (no IMAP fake). |
| 245 | Integrations | Email forwarding to self-hosted capture — n8n, Zapier, Power Automate recipes | `power-users/email-capture.md` | **Present** | SRV-245 (t-server.js) |  |
| 246 | Integrations | Apple Shortcuts actions (Capture, Open list, Get tasks) — App Intents | `power-users/apple-shortcuts.md` | **Native — not testable here** |  | iOS App Intents (builder W13N-09/10 only). PWA: partial (Web Share Target and protocol handlers cover capture; no App Intents/Siri) |
| 247 | Integrations | Obsidian vault tasks (watch, deep links, limited write-back) — Desktop file integration | `power-users/obsidian.md` | **Present** | IN-247 (t-int.js) |  |
| 248 | Integrations | Jira capture (automation email/web request) — One-way capture | `power-users/jira-capture.md` | **Present** | SRV-248 (t-server.js) |  |
| 249 | Integrations | Local REST API (desktop, bearer token, full task CRUD) — Scripts on localhost | `power-users/local-api.md` | **Native — not testable here** |  | Desktop local API (builder W13N-05..07 only). PWA: no (a web page can't listen on localhost) |
| 250 | Integrations | MCP server (local SQLite or cloud mode, read-only by default) — AI agent access | `power-users/mcp.md` | **Present** | SRV-250 (t-server.js) |  |
| 251 | Integrations | Internal links [[task:id/label]] with picker — Navigational links in notes | `use/markdown-links.md` | **Present** | IN-251-252 (t-int.js) | List rows with Details on show the raw [[task:id|label]] token instead of the label. |
| 252 | Integrations | Deleted link target struck through with Restore — Tombstone-aware | `use/markdown-links.md` | **Present** | IN-251-252 (t-int.js) |  |
| 253 | Integrations | Copy app link / Copy task ID — mindwtr://open?task=… | `use/markdown-links.md` | **Partial** | IN-253 (t-int.js) | Copy link works (row menu, IN-253). Missing: no Copy task ID entry in the row or editor menu. |
| 254 | Integrations | Attachments: files and links on tasks and projects — Copies vs links; drag files onto editor | `use/attachments.md` | **Present** | IN-254-255 (t-int.js) |  |
| 255 | Integrations | Paste image into description — Saved as attachment | `use/attachments.md` | **Present** | IN-254-255 (t-int.js) |  |
| 256 | AI | AI Clarify (vague task → next action + contexts) — BYOK, on demand | `power-users/ai-assistant.md` | **Present** | AI-256 (t-ai.js) |  |
| 257 | AI | AI Breakdown into checklist — Choose what to apply | `power-users/ai-assistant.md` | **Present** | AI-257 (t-ai.js) |  |
| 258 | AI | AI Copilot suggestions (contexts, tags, estimates) — While typing; approval required | `power-users/ai-assistant.md` | **Present** | AI-258 (t-ai.js) |  |
| 259 | AI | BYOK providers (OpenAI, Gemini, Anthropic, OpenAI-compatible local) — Provider, model, base URL, timeouts | `power-users/ai-assistant.md` | **Present** | AI-259 (t-ai.js) |  |
| 260 | Keyboard shortcuts — Standard preset | / open search — Focus search | `use/keyboard-shortcuts.md` | **Present** | SR-183-185 (t-cal.js) |  |
| 261 | Keyboard shortcuts — Standard preset | ? shortcut help (with quick-add table) — Preset-specific sheet | `use/keyboard-shortcuts.md` | **Present** | KB-261-263 (t-keys.js) |  |
| 262 | Keyboard shortcuts — Standard preset | gi / gn / gf — Go to Inbox / Next / Focus | `use/keyboard-shortcuts.md` | **Present** | KB-261-263 (t-keys.js) |  |
| 263 | Keyboard shortcuts — Standard preset | j / k move selection; Enter open — Row navigation | `use/keyboard-shortcuts.md` | **Present** | KB-261-263 (t-keys.js) |  |
| 264 | Keyboard shortcuts — Standard preset | Shift+Enter edit selected — Open in edit mode | `use/desktop.md` | **Present** | KB-264-267 (t-keys.js) |  |
| 265 | Keyboard shortcuts — Standard preset | e mark done/undone — Toggle completion | `use/keyboard-shortcuts.md` | **Present** | KB-264-267 (t-keys.js) |  |
| 266 | Keyboard shortcuts — Standard preset | x select for bulk — Selection | `use/keyboard-shortcuts.md` | **Present** | KB-264-267 (t-keys.js) |  |
| 267 | Keyboard shortcuts — Standard preset | S toggle Today's Focus — Focus star | `use/keyboard-shortcuts.md` | **Present** | KB-264-267 (t-keys.js) |  |
| 268 | Keyboard shortcuts — Standard preset | F2 rename — Inline rename | `use/keyboard-shortcuts.md` | **Present** | KB-268 (t-keys.js), ORG-69 (t-org.js) |  |
| 268b | Keyboard shortcuts — Standard preset | Delete key (#) moves the task to Trash — Move to Trash | `use/desktop.md` | **Present** | KB-264-267 (t-keys.js) |  |
| 269 | Keyboard shortcuts — Standard preset | z and Ctrl/Cmd+Z undo last complete/delete — Undo | `use/keyboard-shortcuts.md` | **Present** | KB-264-267 (t-keys.js) |  |
| 270 | Keyboard shortcuts — Standard preset | s then i/n/w/s/d/a sets status with undo toast — Status chords | `use/keyboard-shortcuts.md` | **Present** | KB-264-267 (t-keys.js) |  |
| 271 | Keyboard shortcuts — Standard preset | a / o / Insert add task (contextual) — Focus add input | `use/keyboard-shortcuts.md` | **Present** | KB-271-277 (t-keys.js) |  |
| 272 | Keyboard shortcuts — Standard preset | 1–9 area, 0 clear; Shift+A chord — Area filter keys | `use/keyboard-shortcuts.md` | **Present** | AR-131-133 (t-areas.js), KB-271-277 (t-keys.js) |  |
| 273 | Keyboard shortcuts — Standard preset | Ctrl+\\ focus mode; Ctrl+Shift+C density — Layout keys | `use/desktop.md` | **Present** | FOC-100 (t-focus.js), ORG-65 (t-org.js) |  |
| 274 | Keyboard shortcuts — Standard preset | Ctrl+Alt+S manual sync — Run sync | `use/keyboard-shortcuts.md` | **Present** | KB-271-277 (t-keys.js) |  |
| 275 | Keyboard shortcuts — Standard preset | Ctrl/Cmd+C copy highlighted task title(s) — Clipboard | `use/keyboard-shortcuts.md` | **Present** | ORG-68 (t-org.js) |  |
| 276 | Keyboard shortcuts — Standard preset | Arrow navigation sidebar → project list → tasks — Pane traversal | `use/keyboard-shortcuts.md` | **Present** | KB-271-277 (t-keys.js) |  |
| 277 | Keyboard shortcuts — Standard preset | Context menu keys (Shift+F10, arrows, Enter, Esc) — Keyboard context menu | `use/keyboard-shortcuts.md` | **Present** | KB-271-277 (t-keys.js) |  |
| 278 | Keyboard shortcuts — Vim preset | Vim j/k, Enter, e edit, x done, dd delete — Vim bindings | `use/desktop.md` | **Present** | KB-278-280 (t-keys.js) |  |
| 279 | Keyboard shortcuts — Vim preset | Vim yy / yi copy title / title+description — Clipboard | `use/desktop.md` | **Present** | KB-278-280 (t-keys.js) |  |
| 280 | Keyboard shortcuts — Vim preset | Vim l / h pane navigation — Projects pane | `use/keyboard-shortcuts.md` | **Present** | KB-278-280 (t-keys.js) | h/l work when focus is in a pane; the Vim ? sheet does not list them. |
| 281 | Keyboard shortcuts — Emacs preset | Emacs keybinding preset — Third preset | `use/desktop.md` | **Present** | KB-281 (t-keys.js) |  |
| 282 | Settings | Appearance themes (System, Light, Dark, E-Ink, Nord, Dracula, Gruvbox, Sepia, OLED …) — Theme picker | `use/desktop.md` | **Present** | ST-282-A14 (t-set.js) |  |
| 283 | Settings | Font picker — System fonts | `use/desktop.md` | **Present** | ST-283 (t-set.js) | No Local Font Access in headless Chromium: the name-field fallback was tested. |
| 285 | Settings | Language (23 languages) — UI language | `use/desktop.md` | **Present** | ST-285-308 (t-set.js) |  |
| 286 | Settings | Date format — System or explicit format | `use/mobile.md` | **Present** | ST-286-287-A27 (t-set.js) |  |
| 287 | Settings | Week start — Calendar week layout | `use/daily-review.md` | **Present** | ST-286-287-A27 (t-set.js) |  |
| 288 | Settings | Sidebar views (hide entries) — Per-device nav pruning | `use/desktop.md` | **Present** | ST-288-A34 (t-set.js) |  |
| 289 | Settings | Notifications settings (task reminders, digests, weekly review) — Notification switches | `use/desktop.md` | **Present** | RM-163-170 (t-rem.js) |  |
| 291 | Settings | Priorities feature toggle — Show priority flags | `use/desktop.md` | **Present** | ST-291 (t-set.js) |  |
| 292 | Settings | Time estimates feature toggle (parsing off when disabled) — Optional estimate field | `use/desktop.md` | **Present** | DT-A10 (t-dates.js) |  |
| 294 | Settings | Inbox processing Guided/Quick and step toggles — GTD settings | `use/desktop.md` | **Present** | CL-36 (t-clarify.js) |  |
| 295 | Settings | Task editor layout (visible fields, sections, In-row vs Pop-up, open in Preview/Edit) — Editor customisation | `use/desktop.md` | **Present** | ST-295 (t-set.js) |  |
| 296 | Settings | Manage Areas / People / Contexts / Tags / Someday sections — One place for metadata | `use/desktop.md` | **Present** | AR-137 (t-areas.js) |  |
| 297 | Settings | Default schedule time — Prefills manual scheduling | `use/daily-review.md` | **Present** | CA-192-193 (t-cal.js) |  |
| 299 | Settings | Keyboard preset selector — Standard / Vim / Emacs | `use/desktop.md` | **Present** | KB-278-280 (t-keys.js) |  |
| 300 | Settings | Global quick-add shortcut setting — Change or disable | `use/desktop.md` | **Native — not testable here** |  | PWA: no (no global shortcut API) |
| 301 | Settings | Launch at startup, tray, close behaviour, window decorations — Desktop window options | `use/desktop.md` | **Native — not testable here** |  | Builder W13N-04 only. PWA: partial (window-controls-overlay title bar works in installed Chromium PWAs; no launch-at-login, tray or close-to-tray) |
| 302 | Settings | App lock (biometrics) — Lock on open/background | `use/desktop.md` | **Different by design** | MS-302 (t-misc.js) | PIN/passphrase app lock on open and after inactivity (MS-302) instead of biometrics. PWA: partial (WebAuthn platform authenticator could add biometric unlock). |
| 303 | Settings | About: version, check for updates, send feedback — About page | `use/desktop.md` | **Present** | ST-303-304-A24 (t-set.js) |  |
| 304 | Settings | Settings layout as categorised page — General, Notifications, GTD, Data & Sync, Advanced, About | `use/desktop.md` | **Present** | ST-303-304-A24 (t-set.js) |  |
| 305 | Accessibility & i18n | Keyboard focus outlines, aria labels, aria-live toasts — Accessible controls | `use/desktop.md` | **Present** | AX-305-307 (t-set.js) |  |
| 306 | Accessibility & i18n | Reduced motion — Respect OS setting | `—` | **Present** | AX-305-307 (t-set.js), AX-306 (t-set.js) |  |
| 307 | Accessibility & i18n | Screen-reader row actions (swipe equivalents) — Actions menu per row | `use/mobile.md` | **Present** | AX-305-307 (t-set.js) |  |
| 308 | Accessibility & i18n | Translations and RTL languages (Arabic, Persian) — Localised UI | `use/desktop.md` | **Present** | ST-285-308 (t-set.js) |  |
| 310 | Platforms | Desktop app (Windows, macOS, Linux) — Native Tauri app | `start/desktop-installation.md` | **Native — not testable here** |  | PWA: partial (installed Chromium/Edge PWA gives a desktop window, offline, file/protocol handlers; not the native shell features) |
| 311 | Platforms | Mobile apps (Android, iOS) — Native app | `start/mobile-installation.md` | **Native — not testable here** |  | PWA: partial (installable on Android Chrome and iOS Safari home screen; push on iOS 16.4+; no native widgets) |
| 312 | Platforms | Web app / PWA (manifest, service worker, offline shell) — Browser install | `power-users/web-app-pwa.md` | **Present** | PWA-312-314 (t-pwa.js) |  |
| 313 | Platforms | Browser local storage — Origin-scoped data | `power-users/web-app-pwa.md` | **Present** | PWA-312-314 (t-pwa.js) |  |
| 314 | Platforms | Offline use of the page — Works without network | `power-users/web-app-pwa.md` | **Present** | PWA-312-314 (t-pwa.js) |  |
| 315 | Platforms | Docker self-hosting — Web app and sync server | `power-users/docker-deployment.md` | **Present** | SRV-315web (t-server.js) | Docker itself can't run in this container. The image's steps were reproduced: PWA build served by the real sync server at / with its service worker; the Dockerfile builds the PWA (SRV-315web). |
| 316 | Platforms | Narrow-window compact navigation — Adaptive layout | `use/desktop.md` | **Present** | PL-316-317 (t-pwa.js) |  |
| 317 | Platforms | Mobile bottom tabs (Inbox, Focus, Capture, Review, Menu) with customisable slots — Core flows one tap away | `use/mobile.md` | **Present** | MS-317slot (t-misc.js), PL-316-317 (t-pwa.js) |  |
| 318 | Platforms | Swipe actions (Done/Focus right; Organize/Dates/Delete left) — Touch gestures | `use/mobile.md` | **Present** | PL-318-319 (t-pwa.js) |  |
| 319 | Platforms | Long-press for start date / selection — Touch shortcuts | `use/mobile.md` | **Present** | PL-318-319 (t-pwa.js) |  |
| 320 | Platforms | First-launch onboarding (Getting Started project, hints) — Guided start | `start/getting-started.md` | **Different by design** | PL-320 (t-pwa.js) | No Getting Started project; first launch offers example tasks (Load example) and the ? sheet has a Quick tour (PL-320). |
| A01 | Capture | Paste several lines into a checklist item to get one item per line (bullets, numbers, [x] recognised) | `use/desktop.md` | **Present** | CAP-A01 (t-capture.js) |  |
| A02 | Organize / lists | Project… picker on a task can create a new project inline | `use/desktop.md` | **Present** | ORG-A02 (t-org.js) |  |
| A03 | Focus | Starring an Inbox task clarifies it to Next; moving it back to Inbox drops the star | `use/desktop.md` | **Present** | FOC-A03-A04 (t-focus.js) |  |
| A04 | Focus | Focused Next tasks show a small star in lists and on the Board | `use/desktop.md` | **Present** | FOC-A03-A04 (t-focus.js) |  |
| A05 | Organize / lists | Done/Archived bulk moves: file Done to Archived early; Archived back to Done keeps the completion time | `use/desktop.md` | **Present** | OR-A05-A15-A30-86 (t-set.js) |  |
| A06 | Integrations | Description Markdown: lists and [ ] / [x] checkboxes (notes only, not the checklist) | `use/desktop.md` | **Present** | IN-A06 (t-int.js) |  |
| A07 | Areas, contexts, tags, people | Deleting a person keeps their tasks and clears the assignee | `use/gtd-workflow.md` | **Present** | AR-138-140 (t-areas.js) |  |
| A08 | Clarify | Reference choice in clarify offers Area and Project pickers (project hides area) | `use/gtd-workflow.md` | **Present** | CL-A08 (t-clarify.js) |  |
| A09 | Reviews | Weekly Review has a Process Inbox action that runs the normal clarify flow | `use/gtd-workflow.md` | **Present** | RV-A09 (t-review.js) |  |
| A10 | Dates & status rules | Time estimate presets (5 min to 4 h+) plus a custom value | `use/desktop.md` | **Present** | DT-A10 (t-dates.js) |  |
| A11 | Focus | Fold the Today's Focus heading on its own, count still visible | `use/gtd-workflow.md` | **Present** | FOC-98-99 (t-focus.js) |  |
| A12 | Projects & sections | Section headers carry notes (section notes) | `use/desktop.md` | **Present** | PRJ-118 (t-proj.js) |  |
| A13 | Projects & sections | Projects list grouped by area with next-action preview and a Someday/Waiting group | `use/desktop.md` | **Present** | PRJ-A13 (t-proj.js) |  |
| A14 | Settings | Choosing a theme applies it everywhere (manual dark), and dark layout holds at phone width | `use/desktop.md` | **Present** | ST-282-A14 (t-set.js) |  |
| A15 | Organize / lists | Select mode button in list headers for bulk actions | `use/desktop.md` | **Present** | OR-A05-A15-A30-86 (t-set.js) |  |
| A16 | Capture | Mindwtr token meanings out of the box: #tag, +Project, !Area, %Person (rows 2–5 were tested with the Mindwtr syntax selected) | `start/getting-started.md` | **Present** | CAP-02 (t-capture.js) |  |
| A17 | Organize / lists | Drop a task on Calendar in the sidebar to open the calendar (today) with the task in hand for scheduling | `use/desktop.md` | **Present** | OR-A17-A20 (t-set.js) |  |
| A18 | Settings | Open sandbox: a separate sample workspace for screenshots/recordings, with Reset and Exit; edits never sync or touch the real library | `data-sync/diagnostics-logs.md` | **Present** | ST-A18 (t-set.js) |  |
| A19 | Sync | "Allow insecure connections (HTTP)" switch to accept plain HTTP for a non-private sync host | `data-sync/index.md` | **Present** | SY-240-A19 (t-sync.js) |  |
| A20 | Organize / lists | Project pickers list active projects first, then Someday and Waiting projects under a "Someday / Waiting" heading | `use/desktop.md` | **Present** | OR-A17-A20 (t-set.js) |  |
| A21 | Projects & sections | Duplicate task: fresh copy keeps fields and checked checklist items; done source → copy in Inbox; out of Focus; own recurrence series | `use/reusable-lists.md` | **Present** | PRJ-A21-23 (t-proj.js) |  |
| A22 | Projects & sections | Reset checklist: unchecks every item in place and reopens a done task | `use/reusable-lists.md` | **Present** | PRJ-A21-23 (t-proj.js) |  |
| A23 | Projects & sections | Reorder checklist items with a drag handle (text and checkmark move with the item) | `use/reusable-lists.md` | **Present** | PRJ-A21-23 (t-proj.js) |  |
| A24 | Settings | Settings search box (type to find a setting; Enter opens its page and highlights the row) | `docs/feature-map/desktop.md (Settings search)` | **Present** | ST-303-304-A24 (t-set.js) |  |
| A25 | Settings | Text size for the whole interface | `docs/feature-map/desktop.md (Settings › General)` | **Present** | ST-A25-A26 (t-set.js) |  |
| A26 | Settings | Show task age in rows (Look & Feel setting) | `docs/feature-map/desktop.md (Settings › General)` | **Present** | ST-A25-A26 (t-set.js) |  |
| A27 | Settings | Time format setting (12-hour / 24-hour) independent of language | `docs/feature-map/desktop.md (Regional formats)` | **Present** | ST-286-287-A27 (t-set.js) |  |
| A28 | Reminders & notifications | Date-only start/due reminders at a chosen local time (off by default) | `docs/feature-map/desktop.md (#1570)` | **Present** | RM-A28 (t-rem.js) |  |
| A29 | Calendar | Calendar "Completed" toggle shows done and archived tasks on their completion day | `docs/feature-map/desktop.md (Calendar)` | **Present** | CA-194 (t-cal.js) |  |
| A30 | Organize / lists | Bulk selection: Export selected tasks as CSV | `docs/feature-map/desktop.md (Bulk selection)` | **Present** | OR-A05-A15-A30-86 (t-set.js) |  |
| A31 | Sync | Save-failure banner ("Your latest changes could not be saved") with Try again | `docs/feature-map/desktop.md (Save failure banner)` | **Present** | SY-A31 (t-sync.js) |  |
| A32 | Platforms | Wearable companion (Apple Watch: capture, Focus, Pomodoro) | `docs/adr/0026-watch-companion-boundary.md; README comparison` | **N/A (web)** |  | PWA: no (no watchOS/Wear OS web runtime) |
| A33 | Reminders & notifications | Task reminder actions: Complete and Snooze from the reminder | `docs/feature-map/mobile.md (Notification actions)` | **Present** | RM-A33 (t-rem.js) |  |
| A34 | Settings | Sidebar views: hide views you do not use from the sidebar (Look & Feel) | `docs/feature-map/desktop.md (Settings › General, Sidebar)` | **Present** | ST-288-A34 (t-set.js) |  |
| A35 | Settings | Calendar system setting (Regional formats): show dates in a non-Gregorian calendar | `docs/feature-map/desktop.md (Settings › General › Regional formats)` | **Present** | ST-A35 (t-set.js) |  |
| A36 | Settings | Undo notifications switch (turn the Undo toast after complete / delete / move on or off) | `docs/feature-map/desktop.md (Undo; Settings › General › Input)` | **Present** | ST-A36 (t-set.js) |  |
| A37 | Settings | Mindwtr desktop look: white sidebar in four sections (Focus / Lists / Organize / More), bold rows with a priority strip, a task opens for editing right under its row | `README screenshots, docs/feature-map/desktop.md (sidebar, task list, inline editor)` | **Present** | ST-A37 (t-set.js) | Choosing the Mindwtr look only offers ("Also switch to In-row?") the in-row editor; it is not switched on by itself. |
| N1 | Capture | Page titles for captured web addresses (a bare URL gets the page's title; private hosts refused; per-device switch) | `docs/feature-map, round-10 gap list` | **Present** | IN-N1 (t-int.js) |  |
| N2 | Calendar | Calendar feed recurrence: RRULE ordinals (BYDAY=3MO), BYSETPOS, EXDATE, RECURRENCE-ID overrides | `use/calendar-integration.md` | **Present** | CA-197-200 (t-cal.js) |  |
| N3 | Reviews | Weekly review look-back Details: this week's completed tasks by project or area | `use/weekly-review.md` | **Present** | RV-177-178 (t-review.js) |  |
| N4 | Focus | No-estimate filter value and bulk time-estimate control | `use/desktop.md (filters, bulk)` | **Present** | NG-N4 (t-set.js) |  |
| N5 | Organize / lists | Task menu: Copy notes / Copy details | `use/desktop.md (task menu)` | **Present** | IN-N5 (t-int.js) |  |
| N6 | Import, export, backup | Microsoft To Do / Outlook Tasks CSV import (English and Chinese headers) | `import/ (Outlook CSV)` | **Present** | IO-N6 (t-io.js) |  |
| N7 | Sync | Server REST: per-task versions + list ETag, If-Match on complete/archive, reopen/restore, people, capability flags | `developers/cloud-api` | **Present** | SRV-238-N7 (t-server.js) |  |
| N8 | Integrations | Safe links: javascript:/data:/file: links in notes, drawer and attachments are not clickable | `use/markdown-links.md (allowed schemes)` | **Present** | IN-N8 (t-int.js) |  |
| G1 | Integrations | E-mail capture decodes MIME charsets (RFC 2047 words, quoted-printable, windows-125x/ISO-8859) | `power-users/email-capture.md` | **Present** | SRV-G1 (t-server.js) |  |
| G2 | Calendar | Calendar 'Starts' toggle: hide tasks on their start dates | `use/calendar-integration.md` | **Present** | NG-G2 (t-set.js) |  |
| G3 | Reviews | Optional Contexts step in the weekly review | `use/weekly-review.md` | **Present** | NG-G3 (t-set.js) |  |
| G5 | Sync | Dropbox sign-out revokes the token at Dropbox | `data-sync/dropbox.md` | **Present** | DBX-G5 (t-dbx.js) |  |
| G6 | Sync | Sync destination change warns about attachments that can't follow; keeps records, marks them missing | `data-sync/ (attachments)` | **Present** | SY-G6 (t-dbx.js) |  |
