Things 3: Coverage 92.5% (incl. partial 94.0%), rows 71, Present 62, Partial 2, Missing 1, Different 2, N/A 1, Native 3; new bugs 0

# Trellis vs Things 3: full benchmark, Round 11

- **Tool:** Things 3 (Cultured Code). **Source basis:** knowledge-based (closed-source; public documentation and product knowledge; network blocked).
- **Date:** 2026-12-03 · **Trellis commit:** `e00e7ca3` (frozen copy `fullbench11/a11-a/tree`; PWA built from it with `node scripts/build-web.js pwa`, served by the frozen sync server over http).
- **Auditor:** A11-A, independent. Starting checklist: round-10 report `docs/benchmarks/FULL-THINGS.md` (19884b22).
- **Tests:** `fullbench11/a11-a/th/` — the round-10 auditor suite (`tests/*.js`, Things-relevant files re-run unchanged; `srv.js` rewritten because the round-10 helper was not kept) plus `tests/60-r11.js`. Single runner `th/run.js`, results `th/results-all.json` (test id → pass/fail + message). result entries: 141 (139 pass; the failures are the default-look probe TH-4, the To Do-only X-someday-examples and their group lines — no cited Present evidence fails). Playwright Chromium, en-US, 1280×860, clock 2026-11-16 10:00 except server/PWA tests. Any page error fails the group.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 10 (19884b22), as reported | 70 | 59 | 4 | 1 | 2 | 1 | 3 | 66 | 89.4% | 92.4% |
| **Round 11 (e00e7ca3)** | 71 | 62 | 2 | 1 | 2 | 1 | 3 | 67 | **92.5%** | **94.0%** |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Lists | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Structure | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| To-dos | 18 | 17 | 0 | 0 | 1 | 0 | 0 | 94.4% | 94.4% |
| Capture | 8 | 5 | 0 | 1 | 0 | 1 | 1 | 83.3% | 83.3% |
| Navigation | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Automation | 4 | 1 | 0 | 0 | 1 | 0 | 2 | 50.0% | 50.0% |
| Platform | 8 | 6 | 2 | 0 | 0 | 0 | 0 | 75.0% | 87.5% |

## Checklist completeness

- Kept the 70 round-10 rows (same numbering). **Added row 71** Reminders Inbox (Things imports to-dos from a chosen Apple Reminders list automatically, e.g. Siri captures): a user-facing Things capture feature the table missed; scored N/A (web).
- Re-scored for the installed-app wave: #58 Widgets N/A → Partial (Windows widgets in the PWA). #39 Quick Entry, #53 Shortcuts, #55 Siri stay Native (no PWA equivalent: no global hotkey, App Intents or Siri for web apps); #44 Share extension now takes files.

## Full table

Evidence lists every test that backs the row, with its round-11 result and file. For a Partial row a FAIL is the probe that shows the missing part; every Present row cites only passing tests.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id, result, file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Lists | Inbox for unsorted to-dos | knowledge-based | **Present** | X-inbox pass (10-lists.js:A-lists) |  |
| 2 | Lists | Today: to-dos whose When is today plus deadlines due, in one list | knowledge-based | **Present** | X-today pass (10-lists.js:A-lists) |  |
| 3 | Lists | This Evening: a manual bucket at the bottom of Today | knowledge-based | **Present** | TH-3 pass (40-things.js:J-th-lists) |  |
| 4 | Lists | Upcoming: future to-dos by day, then by month | knowledge-based | **Present** | R11-TH-4 pass (60-r11.js:R11-th-views); X-upcoming pass (10-lists.js:A-lists); TH-18 pass (40-things.js:J-th-lists); TH-5 pass (40-things.js:J-th-lists) | In the Things look (as Things): after the 30 day groups come week groups, Rest of <month>, one group per month and Later (R11-TH-4). In the default Trellis look these are off behind a Later chip, so the round-10 probe TH-4 (default look) still shows nothing past 30 days. |
| 5 | Lists | Upcoming shows future repeats of repeating to-dos | knowledge-based | **Present** | TH-5 pass (40-things.js:J-th-lists) |  |
| 6 | Lists | Calendar events shown read-only in Today and Upcoming | knowledge-based | **Present** | TH-6 pass (42-things3.js:L-th-calendar) | Round-9 regression fixed: imported calendars still show after a reload. |
| 7 | Lists | Anytime: everything available now | knowledge-based | **Present** | X-anytime pass (10-lists.js:A-lists); TH-7b pass (40-things.js:J-th-lists) |  |
| 8 | Lists | Someday: parked to-dos | knowledge-based | **Present** | X-someday pass (57-misc.js:U-misc) | A someday item with a later review date sits in a collapsed "Not due yet" group. |
| 9 | Lists | Logbook: completed and cancelled items by date | knowledge-based | **Present** | X-logbook pass (10-lists.js:A-lists); OF-37 pass (22-of-actions.js:D-of-actions) | Cancelled items are under History → Archived. |
| 10 | Lists | Trash | knowledge-based | **Present** | X-trash pass (10-lists.js:A-lists) |  |
| 11 | Lists | Today count badge on the app icon | knowledge-based | **Present** | OF-72 pass (25-of-ui.js:H-ui) | Badging API in the installed web app. |
| 12 | Structure | Areas holding projects and to-dos | knowledge-based | **Present** | TH-12 pass (40-things.js:J-th-structure); R11-TH-12 pass (60-r11.js:R11-th-views); X-move-area pass (57-misc.js:U-misc) |  |
| 13 | Structure | Projects with a progress pie | knowledge-based | **Present** | TH-13 pass (40-things.js:J-th-lists) |  |
| 14 | Structure | Headings inside projects | knowledge-based | **Present** | TH-14 pass (40-things.js:J-th-structure) |  |
| 15 | Structure | Heading actions: archive heading, convert heading to project | knowledge-based | **Present** | TH-15 pass (40-things.js:J-th-structure) |  |
| 16 | Structure | Project notes | knowledge-based | **Present** | OF-22 pass (21-of-proj.js:C-of-projects) |  |
| 17 | Structure | Project deadline | knowledge-based | **Present** | TH-17 pass (40-things.js:J-th-lists) |  |
| 18 | Structure | Project When date; later projects stay out of Today / Anytime | knowledge-based | **Present** | TH-18 pass (40-things.js:J-th-lists) |  |
| 19 | Structure | Someday projects hide their to-dos from Anytime | knowledge-based | **Present** | TH-19 pass (40-things.js:J-th-lists) |  |
| 20 | Structure | Complete or cancel a project (remaining to-dos follow) | knowledge-based | **Present** | OF-20 pass (21-of-proj.js:C-of-projects) |  |
| 21 | Structure | Convert a to-do into a project | knowledge-based | **Present** | TH-21 pass (40-things.js:J-th-structure) |  |
| 22 | To-dos | Notes with Markdown formatting | knowledge-based | **Present** | OF-35 pass (22-of-actions.js:D-of-actions) |  |
| 23 | To-dos | Checklists inside a to-do | knowledge-based | **Present** | TH-23 pass (41-things2.js:K-th-todos) |  |
| 24 | To-dos | Paste several lines into a checklist to make several items | knowledge-based | **Present** | TH-24 pass (41-things2.js:K-th-todos) |  |
| 25 | To-dos | When date: the day you plan to do it | knowledge-based | **Present** | TH-25 pass (40-things.js:J-th-lists) |  |
| 26 | To-dos | Deadline separate from When, with days-left indicator | knowledge-based | **Present** | TH-26 pass (40-things.js:J-th-lists); R11-TH-26 pass (60-r11.js:R11-th-views) | In the Things look the deadline shows "4 days left" / "2 days ago" (R11-TH-26); other looks show the weekday/date. |
| 27 | To-dos | Reminder at a time on the When date | knowledge-based | **Present** | OF-68 pass (25-of-ui.js:H-notify) |  |
| 28 | To-dos | Tags on to-dos, projects and areas | knowledge-based | **Present** | TH-28 pass (40-things.js:J-th-structure) |  |
| 29 | To-dos | Nested tags | knowledge-based | **Present** | OF-41 pass (23-of-more.js:E-of-tags-batch) |  |
| 30 | To-dos | Tag keyboard shortcuts | knowledge-based | **Present** | TH-30 pass (41-things2.js:K-th-todos) |  |
| 31 | To-dos | Filter any list by tag | knowledge-based | **Present** | TH-31 pass (41-things2.js:K-th-todos) |  |
| 32 | To-dos | Repeating to-dos: fixed schedule or after completion | knowledge-based | **Present** | OF-45 pass (23-of-more.js:E-of-repeat); OF-47 pass (23-of-more.js:E-of-repeat); R11-THBUG-planned pass (60-r11.js:R11-th-bugs); R11-THBUG-repeatmenu pass (60-r11.js:R11-th-bugs) | The next copy takes the When date forward with the deadline (R11-THBUG-planned); the Repeat mode menu works (R11-THBUG-repeatmenu). |
| 33 | To-dos | Repeating template you edit for future instances | knowledge-based | **Different by design** | – | The next copy is made on completion; edits go to the live instance (no separate template object). |
| 34 | To-dos | Repeating projects | knowledge-based | **Present** | TH-34 pass (40-things.js:J-th-structure) |  |
| 35 | To-dos | Duplicate | knowledge-based | **Present** | X-duplicate pass (41-things2.js:K-th-todos) |  |
| 36 | To-dos | Move to another project or area | knowledge-based | **Present** | X-move pass (41-things2.js:K-th-todos); X-move-area pass (57-misc.js:U-misc); TH-64 pass (41-things2.js:K-th-nav) |  |
| 37 | To-dos | Cancel a to-do (kept in Logbook as cancelled) | knowledge-based | **Present** | OF-37 pass (22-of-actions.js:D-of-actions) |  |
| 38 | To-dos | Drag to reorder to-dos in Today and in projects | knowledge-based | **Present** | X-drag-order-today pass (42-things3.js:L-th-drag); X-drag-order-project pass (42-things3.js:L-th-drag) |  |
| 39 | Capture | Quick Entry: a system-wide capture window | knowledge-based | **Native — not testable here** | – | desktop/src-tauri global shortcut + capture window. PWA: no (no global hotkeys); manifest shortcuts give a launcher Quick add only. |
| 40 | Capture | Quick Entry with Autofill (link / title from the frontmost app) | knowledge-based | **Missing** | – | Still no autofill in the desktop capture window (no frontmost-window code in desktop/src-tauri/src). PWA: no. |
| 41 | Capture | Magic Plus: drag + to insert a to-do or heading anywhere | knowledge-based | **Present** | TH-41 pass (42-things3.js:L-th-drag) |  |
| 42 | Capture | Type natural language in the When field | knowledge-based | **Present** | TH-42 pass (40-things.js:J-th-lists) |  |
| 43 | Capture | Mail to Things (personal address) | knowledge-based | **Present** | X-email-in pass (30-server.js:F-email-in) | Needs the self-hosted server. |
| 44 | Capture | Share extension | knowledge-based | **Present** | X-share pass (26-of-misc.js:I-share-pwa); R11-TH-44 pass (60-r11.js:R11-th-pwa) | Installed web app share target now takes files: a POST share with a photo becomes one Inbox task with it attached (R11-TH-44); iOS share extension native, untested. |
| 45 | Navigation | Type Travel: start typing to jump to a list or to-do | knowledge-based | **Present** | TH-45 pass (41-things2.js:K-th-nav) | Needs the Things keyboard preset. |
| 46 | Navigation | Quick Find search across to-dos, lists, tags | knowledge-based | **Present** | TH-46 pass (41-things2.js:K-th-nav); X-search pass (25-of-ui.js:H-ui) |  |
| 47 | Navigation | Rich keyboard control (arrows, Space for new, schedule keys) | knowledge-based | **Present** | TH-47 pass (41-things2.js:K-th-nav) |  |
| 48 | Navigation | Keyboard jump to Inbox / Today / Upcoming / Anytime / Someday / Logbook | knowledge-based | **Present** | TH-48 pass (41-things2.js:K-th-nav) | Alt+1…6 in a browser (Cmd+1…6 are browser keys). |
| 49 | Navigation | Multi-select and drag several items | knowledge-based | **Present** | TH-49 pass (41-things2.js:K-th-nav) |  |
| 50 | Navigation | Slim mode (hide sidebar) | knowledge-based | **Present** | TH-50 pass (41-things2.js:K-th-nav) |  |
| 51 | Navigation | Drag to-dos onto sidebar lists (Today, Someday, a project) | knowledge-based | **Present** | TH-51 pass (41-things2.js:K-th-nav); TH-49 pass (41-things2.js:K-th-nav) |  |
| 52 | Automation | URL scheme (add, update, show, json) | knowledge-based | **Present** | OF-63 pass (24-of-platform.js:G-url-taskpaper) | trellis:// instead of things:///; update needs the URL token; add / json create need a paired link provider's token (or the URL token). |
| 53 | Automation | Shortcuts actions | knowledge-based | **Native — not testable here** | OF-63 pass (24-of-platform.js:G-url-taskpaper) | New since round 9: App Intents (Capture, Add to Inbox, Open list, Get tasks) in mobile/native/ios/Intents; no edit / complete action; not built or run here. PWA: no. |
| 54 | Automation | AppleScript | knowledge-based | **Different by design** | X-rest pass (26-of-misc.js:I-rest-api) | REST API / MCP connector instead. |
| 55 | Automation | Siri | knowledge-based | **Native — not testable here** | – | The same App Intents are Siri phrases on iOS 16+ (native, not testable). PWA: no (no Siri / assistant integration for web apps). |
| 56 | Platform | Cloud sync between devices | knowledge-based | **Present** | X-sync pass (30-server.js:F-sync) |  |
| 57 | Platform | Mac, iPhone, iPad, Watch, Vision apps | knowledge-based | **Partial** | X-phone pass (25-of-ui.js:H-layout); R11-TH-57 pass (60-r11.js:R11-th-pwa) | Web, installable PWA (standalone, offline: R11-TH-57), Tauri desktop, Capacitor mobile; no Watch / visionOS; native shells not runnable here. |
| 58 | Platform | Widgets | knowledge-based | **Partial** | R11-TH-58 pass (60-r11.js:R11-th-pwa) | Installed web app on Windows 11 (Edge, experimental): Today widget and Quick add widget served by the service worker (R11-TH-58; worker handlers called directly, no widget host here). No widgets on Apple platforms, which is where Things has them. |
| 59 | Platform | Dark mode | knowledge-based | **Present** | X-dark pass (25-of-ui.js:H-layout); MS-51 pass (57-misc.js:U-misc) |  |
| 60 | Platform | Import from Apple Reminders | knowledge-based | **Present** | TH-60 pass (42-things3.js:L-th-misc) | From a Reminders .ics / CSV export. |
| 61 | Platform | Logbook timing: move completed items immediately or daily | knowledge-based | **Present** | TH-61 pass (42-things3.js:L-th-misc) |  |
| 62 | Platform | Works on a phone-width screen | knowledge-based | **Present** | X-phone pass (25-of-ui.js:H-layout) |  |
| 63 | Navigation | Undo (Cmd+Z) | knowledge-based | **Present** | X-undo pass (25-of-ui.js:H-ui); R11-THBUG-1 pass (60-r11.js:R11-th-bugs) | Round-10 bug 1 fixed: one Ctrl+Z undoes a repeating to-do's completion (R11-THBUG-1). |
| 64 | Navigation | Quick Move: keyboard picker to move a to-do | knowledge-based | **Present** | TH-64 pass (41-things2.js:K-th-nav); R11-TH-64 pass (60-r11.js:R11-th-views) | Areas are now Quick Move targets (R11-TH-64). |
| 65 | Structure | Show logged (completed) items inside a project | knowledge-based | **Present** | TH-65 pass (40-things.js:J-th-lists) |  |
| 66 | Navigation | Reorder projects and areas in the sidebar by drag | knowledge-based | **Present** | TH-66 pass (42-things3.js:L-th-side-look); R11-TH-66 pass (60-r11.js:R11-th-views) |  |
| 67 | To-dos | Reorder checklist items by drag | knowledge-based | **Present** | TH-67 pass (41-things2.js:K-th-todos) |  |
| 68 | Lists | Choose which calendars show in Today and Upcoming | knowledge-based | **Present** | TH-68 pass (42-things3.js:L-th-calendar) | Round-9 regression fixed. |
| 69 | Capture | Paste several lines into a list to create several to-dos | knowledge-based | **Present** | TH-69 pass (42-things3.js:L-th-drag) |  |
| 70 | Platform | Things look: quiet lists, small square checkboxes, the to-do opens in place as a card | knowledge-based | **Present** | TH-70 pass (42-things3.js:L-th-side-look) | Wave-12 builder claim confirmed: compact card (~290 px) 4 px under its row. |
| 71 | Capture | Reminders Inbox: to-dos added to a chosen Apple Reminders list (e.g. by Siri) flow into the Things Inbox automatically | knowledge-based | **N/A (web)** | – | A web page cannot read Apple Reminders and the iOS shell has no EventKit reminders code; only the one-off import from a Reminders export exists (#60). PWA: no. |

## Changed vs previous report

| # | Feature | Round 10 | Round 11 | Reason |
|---|---|---|---|---|
| 4 | Upcoming: future to-dos by day, then by month | Partial | **Present** | Upcoming now continues past the day range with week, month and Later groups (R11-TH-4, Things look). |
| 12 | Areas holding projects and to-dos | Partial | **Present** | The area page lists its loose to-dos above its projects and its quick add puts a to-do in the area (TH-12, R11-TH-12). |
| 58 | Widgets | N/A (web) | **Partial** | Installed-app wave: Windows widgets (Today, Quick add) work through the service worker; none on Apple platforms. |
| 66 | Reorder projects and areas in the sidebar by drag | Partial | **Present** | Area headers drag in the sidebar; the order is stored and survives a reload (TH-66, R11-TH-66). |
| 71 | Reminders Inbox: to-dos added to a chosen Apple Reminders list (e.g. by Siri) flow into… | (new row) | **N/A (web)** | A web page cannot read Apple Reminders and the iOS shell has no EventKit reminders code; only the one-off import from a Reminders export exists (#60). PWA: no. |

5 rows changed status.

## Round-10 bugs

| Round-10 bug | Round 11 | Test |
|---|---|---|
| 1 (Medium) Undo of completing a repeating task needs Ctrl+Z twice | **Fixed** | R11-THBUG-1 (60-r11.js): one Ctrl+Z → original back to next, one open copy; X-undo (25-of-ui.js) also shows the 1st press restoring it |
| 2 (Low) E-mailing a list puts UI glyphs (⋮⋮ ↑↓) into the message | **Fixed** | R11-THBUG-2 (60-r11.js): mailto body "Plan / [ ] Measure the cabinet doors / …" with no grip or arrow glyphs |

Cross-tool round-10 bugs from the brief that touch Things rows: the Repeat mode menu (keep a copy / move dates / add on each date) changes the mode with no page error (R11-THBUG-repeatmenu); completing a weekly repeating to-do moves both the When date and the deadline to the next week (R11-THBUG-planned). Both fixed.

## New bugs

None found.

## Installed-app (PWA) re-score of N/A and Native rows

- #39 Quick Entry (system-wide window) — Native. PWA: no global hotkey; launcher shortcut "Quick add" opens capture inside the app only.
- #44 Share extension — Present; PWA share target is now a multipart POST with files (R11-TH-44).
- #53 Shortcuts actions — Native (iOS App Intents, not built here). PWA: no.
- #55 Siri — Native. PWA: no.
- #58 Widgets — **Partial**: Windows 11 widgets (Today list, Quick add) via the PWA manifest and service worker (R11-TH-58); none on Apple platforms.
- #71 Reminders Inbox (new) — N/A (web). PWA: no.

## Prioritised gap list

Most user-visible first. S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Priority | Gap | Row status | Effort | Build hint |
|---|---|---|---|---|
| 1 | Quick Entry with Autofill (#40) | Missing | M | In the Tauri capture window read the frontmost window's title / URL (macOS Accessibility / AppleScript, Windows UI Automation) and prefill a link. |
| 2 | Widgets on Apple platforms (#58) and Watch / Vision apps (#57) | Partial | L | WidgetKit + watchOS companion over the App Group snapshot; the PWA's Today widget data is a ready model. |
| 3 | Reminders Inbox (#71) | N/A | M | EventKit reader in the iOS shell that moves items from a chosen Reminders list into the Inbox. |
| 4 | Siri / Shortcuts not verified on a device; no edit / complete intent (#53, #55) | Native | M | Add intents and run them in an iOS simulator in CI. |
| 5 | Upcoming months / deadline countdown only in the Things look (#4, #26) | Present (caveat) | S | Offer them as Upcoming / row options in every look (the Later chip exists). **Countdown done 2026-12-11 (WS1, G2):** Choose how Trellis works → "Show deadlines as days left" (C78) in every look. |
| 6 | Repeating template object (#33) | Different by design | M | Optional template record whose edits flow to future copies. |
