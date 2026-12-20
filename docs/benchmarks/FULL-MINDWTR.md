Mindwtr: Coverage 97.8% (incl. partial 98.3%), rows 367, Present 348, Partial 4, Missing 0, Different 4, N/A 3, Native 8; new bugs 0

# Trellis vs Mindwtr: full benchmark, Round 11

- **Tool:** Mindwtr (GTD app). **Source basis:** docs (Mindwtr's English user docs: start/, use/, data-sync/, import/, power-users/, feature map; from the round-10 checklist and knowledge, network blocked) — no Mindwtr code read.
- **Date:** 2026-12-03 · **Trellis commit:** `e00e7ca3` (branch feat/sync-and-native; frozen copy `fullbench11/a11-a/tree` from `git archive`, PWA built from it with `node scripts/build-web.js pwa`).
- **Auditor:** A11-A, independent. Starting checklist: round-10 report `docs/benchmarks/FULL-MINDWTR.md` (19884b22). Builder claims since round 10 were treated as unverified.
- **Tests:** 242 tests (242 pass) in `fullbench11/a11-a/mw/tests/` — the round-10 auditor suite (t-*.js, re-run unchanged against this commit) plus `t-r11.js` (round-10 bugs, Partial rows, installed-app wave). Single runner `mw/tests/run-all.sh` (one file after another, one browser), results `mw/results-mindwtr.json` (test → pass/fail + message, row → tests). Playwright Chromium, en-US, 1280×860, clock pinned to 2026-11-16 10:00 except sync/PWA tests. Local fakes only: WebDAV, Dropbox API, OpenAI-compatible endpoint, ICS host, page-title host, fake microphone, virtual WebAuthn authenticator; real sync server from the frozen copy; PWA served over http://localhost. Any page error fails a test.

## Score

| Round | Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|---|
| Round 10 (19884b22), as reported | 367 | 343 | 5 | 0 | 5 | 5 | 9 | 353 | 97.2% | 97.9% |
| **Round 11 (e00e7ca3)** | 367 | 348 | 4 | 0 | 4 | 3 | 8 | 356 | **97.8%** | **98.3%** |

Coverage = Present ÷ (rows − N/A − Native). Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Capture | 38 | 33 | 2 | 0 | 0 | 0 | 3 | 94.3% | 97.1% |
| Clarify | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Organize / lists | 45 | 45 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Focus | 25 | 25 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Projects & sections | 27 | 27 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Areas, contexts, tags, people | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Dates & status rules | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Recurrence | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders & notifications | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reviews | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Search & filters | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Calendar | 18 | 17 | 0 | 0 | 1 | 0 | 0 | 94.4% | 94.4% |
| Board & Timeline | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Import, export, backup | 15 | 14 | 0 | 0 | 1 | 0 | 0 | 93.3% | 93.3% |
| Sync | 27 | 24 | 0 | 0 | 0 | 2 | 1 | 100.0% | 100.0% |
| Integrations | 15 | 12 | 0 | 0 | 1 | 0 | 2 | 92.3% | 92.3% |
| AI | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Keyboard shortcuts — Standard preset | 19 | 19 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Keyboard shortcuts — Vim preset | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Keyboard shortcuts — Emacs preset | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Settings | 29 | 27 | 0 | 0 | 0 | 0 | 2 | 100.0% | 100.0% |
| Accessibility & i18n | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Platforms | 12 | 8 | 2 | 0 | 1 | 1 | 0 | 72.7% | 81.8% |

## Checklist completeness

- Kept all 367 round-10 rows (same ids); none added or removed. Re-checked Mindwtr's user docs topics (capture, GTD lists, reviews, recurrence, reminders, calendar, sync, integrations, keyboard presets, settings, platforms) against the table: covered by existing rows.
- Re-scored for the installed-app (PWA) wave as the brief asks: every N/A and Native row was re-examined against the PWA build. Changed: 31 widgets (N/A → Partial), 32 Android capture surfaces (N/A → Native: a native tile now exists; PWA part tested), 310 / 311 desktop and mobile apps (Native → Partial via the installed web app). Unchanged with reasons in the PWA section: 25, 26, 222, 226, 242, 246, 249, 300, 301, A32.

## Full table

Evidence lists every test that backs the row, with its round-11 result and file. For a Partial row a FAIL is the probe that shows the missing part; every Present row cites only passing tests.

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id, result, file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Capture | Quick-add input on every list view — Inline add field on list views; new items go to Inbox unless the view implies otherwise | `use/desktop.md` | **Present** | CAP-01 pass (t-capture.js) |  |
| 2 | Capture | @context, nested @a/b, quoted @"two words" — Adds contexts, slash makes hierarchy | `start/getting-started.md` | **Present** | CAP-02 pass (t-capture.js) |  |
| 2b | Capture | #tag, #"quoted tag" — Adds tags | `start/getting-started.md` | **Present** | CAP-02 pass (t-capture.js) |  |
| 3 | Capture | +Project, multi-word, +"Quoted" — Assigns to existing project, longest match | `start/getting-started.md` | **Present** | CAP-03 pass (t-capture.js) |  |
| 4 | Capture | !Area and /area:Name — Assigns to area | `start/getting-started.md` | **Present** | CAP-04 pass (t-capture.js) |  |
| 5 | Capture | %Person, %"Full Name" — Sets assignee, status unchanged | `use/areas-people.md` | **Present** | CAP-05 pass (t-capture.js) |  |
| 6 | Capture | /due: /start: /review: — Sets dates; ISO absolute dates | `start/getting-started.md` | **Present** | CAP-06 pass (t-capture.js) |  |
| 7 | Capture | /remind-due:<d> and /remind-start:<d> — Advance reminder at capture; needs timed date; 0m off | `use/desktop.md` | **Present** | CAP-07 pass (t-capture.js) |  |
| 8 | Capture | /energy: /priority: /estimate: (/duration alias) — Sets energy, priority, estimate; 1h30m form | `use/desktop.md` | **Present** | CAP-08 pass (t-capture.js) |  |
| 9 | Capture | /note:text and /link:url — Adds description / link | `start/getting-started.md` | **Present** | CAP-09 pass (t-capture.js) |  |
| 10 | Capture | /status tokens (/next /waiting /someday /reference /done /archived /inbox) — Sets status; explicit status wins over start-date rule | `start/getting-started.md` | **Present** | CAP-10 pass (t-capture.js) |  |
| 11 | Capture | Backslash escaping (\@ \# …) — Keeps symbol literal | `start/getting-started.md` | **Present** | CAP-11 pass (t-capture.js) |  |
| 12 | Capture | Trailing natural-language date becomes due — Only the end of the text is read; words kept unless Clean up is on (default off) | `use/desktop.md` | **Present** | CAP-12 pass (t-capture.js); R11-12-103-A37 pass (t-r11.js) | With the Mindwtr preset Clean up quick add text is off, as in Mindwtr: the words stay in the title and the trailing date is read (R11-12-103-A37). |
| 13 | Capture | Detect natural-language dates toggle — Setting to keep dates literal | `use/desktop.md` | **Present** | CAP-13 pass (t-capture.js) |  |
| 14 | Capture | Localized date phrases (de, es, fr, ja, zh…) — Non-English date words detected when UI runs in that language | `use/desktop.md` | **Present** | CAP-14 pass (t-capture.js) |  |
| 15 | Capture | Day-first numeric dates (26.06., 26.06.2026) — Accepted date formats | `use/desktop.md` | **Present** | CAP-15 pass (t-capture.js) |  |
| 16 | Capture | Live preview chips under capture field, warning chip — Shows what was recognised before saving | `start/getting-started.md` | **Present** | CAP-16 pass (t-capture.js) |  |
| 17 | Capture | Start date on new capture puts task in Next — Unless a status is chosen; Someday/Waiting lists keep status | `start/getting-started.md` | **Present** | CAP-17 pass (t-capture.js) |  |
| 18 | Capture | Focus star beside Quick Add — Capture straight into Today's Focus (as Next) | `use/desktop.md` | **Present** | CAP-18 pass (t-capture.js) |  |
| 19 | Capture | Token autocomplete popup (@ # + ! % /) in capture and title — Suggestion list with arrow keys, Enter/Tab inserts | `use/desktop.md` | **Present** | CAP-19 pass (t-capture.js) |  |
| 20 | Capture | Add-task dialog keys (Shift+Enter keep open, Ctrl+Enter open editor) — Batch capture and open-in-editor shortcuts | `use/desktop.md` | **Present** | CAP-20 pass (t-capture.js) |  |
| 21 | Capture | Paste multi-line → one task per line; blank line keeps one task — Batch create with confirmation | `import/index.md` | **Present** | CAP-21 pass (t-capture.js) |  |
| 22 | Capture | Import .txt from capture UI — One quick-add line per task | `import/index.md` | **Present** | CAP-22 pass (t-capture.js) |  |
| 23 | Capture | Mind Sweep guided capture — Prompts across work/home/people/errands/someday | `use/gtd-workflow.md` | **Present** | CAP-23 pass (t-capture.js) |  |
| 24 | Capture | Quick Capture Destination picker — Shows/edits project, section or default Area before saving | `use/desktop.md` | **Present** | CAP-24 pass (t-capture.js) |  |
| 25 | Capture | Global quick-add hotkey — System-wide capture window | `use/desktop.md` | **Native — not testable here** | – | Desktop global capture hotkey (Tauri). PWA: no (no system-wide hotkey API for web apps) |
| 26 | Capture | Tray icon capture / tray count — Background tray with Focus count | `use/desktop.md` | **Native — not testable here** | – | Tray icon with Focus summary in the desktop shell (not run here). PWA: partial (Badging API count; the new floating timer is a Document Picture-in-Picture window, not a tray). |
| 27 | Capture | Share sheet / share target to Inbox — Share text/links from other apps | `use/mobile.md` | **Present** | PWA-27-28 pass (t-pwa.js); R11-PWA-27 pass (t-r11.js) | Share target is now a multipart POST: shared title/text/URL and files become one Inbox task with the file attached (R11-PWA-27); GET shares still work. Native iOS Share Extension untested. PWA: yes (Chromium/Edge; not Safari). |
| 28 | Capture | URL-scheme capture (app://capture?title=…) — Deep-link capture and open-feature | `power-users/apple-shortcuts.md` | **Present** | PWA-27-28 pass (t-pwa.js) | web+trellis:// protocol handler: capture?title=…&token=… (a paired link provider) adds a task with quick-add parsing, show?id=today opens a view (PWA-27-28). PWA: yes (protocol handlers in Chromium/Edge; Things-style trellis:// in the apps). |
| 29 | Capture | Audio capture with transcription (cloud or offline Whisper, Smart Parse) — Mic in Quick Add and description | `use/desktop.md` | **Partial** | AI-29-30 pass (t-ai.js); CAP-29 pass (t-capture.js) | Cloud transcription works end to end (AI-29-30). Offline: the round-10 deferred wave added pluggable engines (window.TrellisSttEngines) next to the downloadable-model path, but no engine or model ships, so offline transcription still needs a model address the user supplies (Mindwtr: offline Whisper). |
| 30 | Capture | Save audio attachments — Keep the voice note as attachment | `use/attachments.md` | **Present** | AI-29-30 pass (t-ai.js) |  |
| 31 | Capture | Home/lock-screen/macOS widgets — Focus list widgets with quick capture | `use/mobile.md` | **Partial** | R11-PWA-31 pass (t-r11.js) | Installed web app on Windows 11 (Edge, experimental manifest widgets): a Today widget (data answered by the service worker from the page's Today list) and a Quick add widget (its action becomes an Inbox task); tested by calling the worker's handlers, no real widget host here. No iOS/Android/macOS home- or lock-screen widgets. |
| 32 | Capture | Android tile, voice actions, notification-bar capture, Tasker intents — OS capture surfaces | `use/mobile.md` | **Native — not testable here** | R11-PWA-32 pass (t-r11.js) | Native: Android Quick Settings tile (mobile/native/android/TrellisCaptureTile.java → trellis://capture?sheet=1), not built here. PWA: partial — launcher shortcuts (Quick add, Mind sweep, Search …) open capture, and reminder notification actions (Complete / Snooze) run through the worker (R11-PWA-32); no voice actions or Tasker intents. |
| 33 | Capture | Add Inbox item to a task's checklist — Right-click → Add to checklist…; inbox item trashed; Undo | `use/desktop.md` | **Present** | CAP-33 pass (t-capture.js) |  |
| 34 | Capture | Inbox session recap ("Completed in this session") — Collapsed list of items completed from Inbox this session | `use/desktop.md` | **Present** | CAP-34 pass (t-capture.js) |  |
| 35 | Clarify | Process Inbox guided wizard — Step-by-step GTD questions | `use/gtd-workflow.md` | **Present** | CL-35 pass (t-clarify.js) |  |
| 36 | Clarify | Quick (one-screen) processing mode — Compact alternative to guided | `use/desktop.md` | **Present** | CL-36 pass (t-clarify.js) |  |
| 37 | Clarify | Editable title with quick-add tokens; contexts add, status ignored, unknown +project stays — Refine during processing | `use/gtd-workflow.md` | **Present** | CL-37 pass (t-clarify.js) |  |
| 38 | Clarify | Not actionable → Trash / Someday / Reference / Incubate — Incubate = Someday + review date, returns to clarify | `use/gtd-workflow.md` | **Present** | CL-38 pass (t-clarify.js) |  |
| 39 | Clarify | Yes, but not yet → Start later — Next action with start date | `use/gtd-workflow.md` | **Present** | CL-39 pass (t-clarify.js) |  |
| 40 | Clarify | More than one step → make project + next action + extra actions back to Inbox — Project from capture | `use/gtd-workflow.md` | **Present** | CL-40 pass (t-clarify.js) |  |
| 41 | Clarify | Two-minute rule → Done — Do it now | `use/gtd-workflow.md` | **Present** | CL-41 pass (t-clarify.js) |  |
| 42 | Clarify | Delegate → Waiting For with note/person — Who should do it | `use/gtd-workflow.md` | **Present** | CL-42 pass (t-clarify.js) |  |
| 43 | Clarify | Pick contexts/tags, project and section during processing — Organize step | `use/gtd-workflow.md` | **Present** | CL-43 pass (t-clarify.js) |  |
| 44 | Clarify | Similar tasks hint (up to 3, incl. completed) — Duplicate warning, offline | `use/gtd-workflow.md` | **Present** | CL-44 pass (t-clarify.js) |  |
| 45 | Clarify | Saved links shown/added while processing — Open article before deciding | `use/gtd-workflow.md` | **Present** | CL-45 pass (t-clarify.js) |  |
| 46 | Clarify | Processing step toggles (2-min, project early, contexts, schedule, reference) — Shared settings | `use/desktop.md` | **Present** | CL-46 pass (t-clarify.js) |  |
| 47 | Clarify | Back to clarify (incubated items return on review date) — Shown in processing, stays Someday | `use/gtd-workflow.md` | **Present** | CL-38 pass (t-clarify.js) |  |
| 48 | Clarify | What's the next action? prompt after last project action (quick-add, Save & edit) — Keeps projects alive | `use/gtd-workflow.md` | **Present** | CL-48 pass (t-clarify.js) |  |
| 49 | Organize / lists | Next Actions full available list — Status next, available now | `use/gtd-workflow.md` | **Present** | ORG-49 pass (t-org.js) |  |
| 50 | Organize / lists | Waiting For list shows person name — Person visible even with details off | `use/desktop.md` | **Present** | ORG-50-51 pass (t-org.js) |  |
| 51 | Organize / lists | Waiting "Not due yet" group by review/start date — Deferred follow-ups folded | `use/weekly-review.md` | **Present** | ORG-50-51 pass (t-org.js) |  |
| 52 | Organize / lists | Someday/Maybe list — Incubated ideas | `use/desktop.md` | **Present** | ORG-52-53 pass (t-org.js) |  |
| 53 | Organize / lists | Someday sections (create, delete, group) — Named themes in Someday | `use/gtd-workflow.md` | **Present** | ORG-52-53 pass (t-org.js) |  |
| 54 | Organize / lists | Move to section… (bulk) and Someday projects in sections — Picker incl. New section; Undo | `use/desktop.md` | **Present** | ORG-54 pass (t-org.js); R11-54 pass (t-r11.js) |  |
| 55 | Organize / lists | Collapsible Projects heading in Someday/Waiting — Project rows within those lists | `use/gtd-workflow.md` | **Present** | ORG-55 pass (t-org.js) |  |
| 56 | Organize / lists | Reference list — Notes-first rows and editor | `use/desktop.md` | **Present** | ORG-56-59 pass (t-org.js) |  |
| 57 | Organize / lists | Reference multi-term literal search — All terms anywhere, case-insensitive | `use/desktop.md` | **Present** | ORG-56-59 pass (t-org.js); R11-BUG4-57 pass (t-r11.js) | Round-10 bug 4 fixed: Reference search narrows while typing (R11-BUG4-57). |
| 58 | Organize / lists | Reference "Include archived projects" filter — Find material from closed projects | `use/desktop.md` | **Present** | ORG-56-59 pass (t-org.js) |  |
| 59 | Organize / lists | Reference checklists never complete the item — Tick entries as records | `use/desktop.md` | **Present** | ORG-56-59 pass (t-org.js) |  |
| 60 | Organize / lists | Group control on all lists (context/area/project/tag) — Per-list grouping incl. Inbox/Waiting/Someday/Reference/Done | `use/contexts-tags.md` | **Present** | ORG-60-61 pass (t-org.js) |  |
| 61 | Organize / lists | Per-list remembered grouping and folded groups — Each list remembers its grouping/folds per device | `use/desktop.md` | **Present** | ORG-60-61 pass (t-org.js) |  |
| 62 | Organize / lists | Done grouping by completion date (Today, Yesterday, Previous 7 days, months) — Log-style grouping | `use/desktop.md` | **Present** | ORG-62 pass (t-org.js) |  |
| 63 | Organize / lists | Sort control on lists (due, start, review, priority, estimate, title, created, completion) — Sort dropdown per list; per project synced | `use/desktop.md` | **Present** | ORG-63 pass (t-org.js) |  |
| 64 | Organize / lists | Details toggle (first description line in rows) — Show/hide description preview | `use/desktop.md` | **Present** | ORG-64 pass (t-org.js) |  |
| 65 | Organize / lists | List density Comfortable/Compact/Condensed + Ctrl+Shift+C — Row density setting and shortcut | `use/desktop.md` | **Present** | ORG-65 pass (t-org.js) |  |
| 66 | Organize / lists | Drag task onto sidebar status lists (Inbox, Someday, Waiting, Reference, History) — Change status by drop, Undo | `use/desktop.md` | **Present** | ORG-66 pass (t-org.js) |  |
| 67 | Organize / lists | Postponement hourglass badge after 3 pushes — Nudge to re-clarify | `use/desktop.md` | **Present** | ORG-67 pass (t-org.js) |  |
| 68 | Organize / lists | Copy Title / Copy task details / Ctrl+C on highlighted task — Clipboard actions with toast | `use/desktop.md` | **Present** | ORG-68 pass (t-org.js) |  |
| 69 | Organize / lists | Rename task inline from ⋯ menu — Enter saves, Esc cancels | `use/desktop.md` | **Present** | ORG-69 pass (t-org.js) |  |
| 70 | Organize / lists | Right-click context menus on tasks/projects — Task actions, Move to, Dates, Priority panels | `use/desktop.md` | **Present** | ORG-70 pass (t-org.js) |  |
| 71 | Organize / lists | Ctrl/Cmd-click and Shift-click multi-select — Select without Select mode; range select | `use/desktop.md` | **Present** | ORG-71 pass (t-org.js) |  |
| 72 | Organize / lists | History with Done and Archived tabs — Short-term log and filed history | `use/desktop.md` | **Present** | ORG-72-76 pass (t-org.js) |  |
| 73 | Organize / lists | Archived Tasks / Projects switch — Restore reactivates project; delete to Trash | `use/desktop.md` | **Present** | ORG-72-76 pass (t-org.js) |  |
| 74 | Organize / lists | Open archived task read-only — View notes without restoring | `use/desktop.md` | **Present** | ORG-72-76 pass (t-org.js) |  |
| 75 | Organize / lists | Correct completion timestamp after completing — Click Completed timestamp | `use/desktop.md` | **Present** | ORG-72-76 pass (t-org.js) |  |
| 76 | Organize / lists | Restore archived task to Inbox — Row restore action | `use/desktop.md` | **Present** | ORG-72-76 pass (t-org.js) |  |
| 77 | Organize / lists | Trash: restore, delete permanently (confirm), Clear Trash — Deleted tasks and projects | `use/desktop.md` | **Present** | ORG-77-79 pass (t-org.js) |  |
| 78 | Organize / lists | Trash multi-select restore/delete — Select / Select all | `use/desktop.md` | **Present** | ORG-77-79 pass (t-org.js) |  |
| 79 | Organize / lists | Trash auto-purge after 90 days — Fixed retention | `use/desktop.md` | **Present** | ORG-77-79 pass (t-org.js) |  |
| 80 | Organize / lists | Auto-archive Done after N days (default 7, Never) — Lowering the delay archives immediately | `use/desktop.md` | **Present** | ORG-80-81 pass (t-org.js) |  |
| 81 | Organize / lists | Archive retention (delete archived after N days, default Never, confirm) — Permanent cleanup policy | `use/desktop.md` | **Present** | ORG-80-81 pass (t-org.js) |  |
| 82 | Organize / lists | Cancel task (kept in Archive, marked Cancelled) — Not counted as completed | `use/gtd-workflow.md` | **Present** | ORG-82-83 pass (t-org.js) |  |
| 83 | Organize / lists | Cancel recurring series — Archive current occurrence, no next | `use/gtd-workflow.md` | **Present** | RC-157-158 pass (t-dates.js); ORG-82-83 pass (t-org.js) |  |
| 84 | Organize / lists | Cancel project (Closed: Completed or Cancelled; Reactivate restores) — Keeps record | `use/gtd-workflow.md` | **Present** | ORG-84 pass (t-org.js) |  |
| 85 | Organize / lists | Bulk actions: status, destination, add/remove tag, add/remove context, delete — Selection action bar | `use/desktop.md` | **Present** | ORG-85 pass (t-org.js) |  |
| 86 | Organize / lists | Bulk organize dates (Start/Due/Review, Today/Tomorrow) and create destination inline — Mobile bulk organize sheet | `use/mobile.md` | **Present** | OR-A05-A15-A30-86 pass (t-set.js) |  |
| 87 | Focus | Focus dashboard sections in order (Today's Focus, Today, Next Actions, Review Due, Upcoming) — Engage dashboard, not full inventory | `use/desktop.md` | **Present** | FOC-87-90 pass (t-focus.js) |  |
| 88 | Focus | Today's Focus star with configurable limit — Limit counts arrived stars only | `use/desktop.md` | **Present** | FOC-88-89 pass (t-focus.js) |  |
| 89 | Focus | Queued future-start stars — Star in Upcoming; joins on start day; no slot used | `use/gtd-workflow.md` | **Present** | FOC-88-89 pass (t-focus.js); FOC-89ui pass (t-focus.js) |  |
| 90 | Focus | Today section incl. overdue, due today, starting today; Later today group — Time-ordered | `use/gtd-workflow.md` | **Present** | FOC-87-90 pass (t-focus.js) |  |
| 91 | Focus | Include tasks starting today in Today (setting) — Synced GTD setting | `use/desktop.md` | **Present** | FOC-91 pass (t-focus.js) |  |
| 92 | Focus | Default Next Actions order (due-soon, undated, far-future; then priority, start, created) — Focus sort logic | `use/gtd-workflow.md` | **Present** | FOC-87-90 pass (t-focus.js) |  |
| 93 | Focus | Review Due with Mark reviewed / Review in 1 week — Tickler queue | `use/gtd-workflow.md` | **Present** | FOC-93 pass (t-focus.js) |  |
| 94 | Focus | Upcoming 7-day preview with appear date — Includes recurring next dates | `use/gtd-workflow.md` | **Present** | FOC-87-90 pass (t-focus.js) |  |
| 95 | Focus | Focus filters for contexts and tags (include/exclude) — Grouped picker | `use/desktop.md` | **Present** | FOC-95-97 pass (t-focus.js) |  |
| 96 | Focus | Saved Focus filters (chips, All, delete) — Reusable criteria incl. project, priority, energy, estimate | `use/desktop.md` | **Present** | FOC-95-97 pass (t-focus.js) |  |
| 97 | Focus | Task dates filter (Today, 7/14/30 days, All upcoming, Overdue + 7) — Date-range filter | `use/desktop.md` | **Present** | FOC-95-97 pass (t-focus.js) |  |
| 98 | Focus | Group next actions by (Next Actions only) — Context grouping with No context last | `use/desktop.md` | **Present** | FOC-98-99 pass (t-focus.js) |  |
| 99 | Focus | Focus only / Expand sections (fold others, counts visible) — Section folding with remembered state | `use/gtd-workflow.md` | **Present** | FOC-98-99 pass (t-focus.js) |  |
| 100 | Focus | Zen / focus mode (hide sidebar, 800px) — Ctrl+\\ | `use/desktop.md` | **Present** | FOC-100 pass (t-focus.js) |  |
| 101 | Focus | Manual reorder of Today's Focus — Drag grip; synced | `use/gtd-workflow.md` | **Present** | FOC-101 pass (t-focus.js) |  |
| 102 | Focus | Relative weekday dates in Focus rows (Today, Tomorrow, weekday) — Exact date on hover | `use/desktop.md` | **Present** | FOC-102 pass (t-focus.js) |  |
| 103 | Focus | Pomodoro panel (15/3, 25/5, 50/10, one custom) — Optional, off by default | `use/pomodoro-focus.md` | **Present** | FOC-103-107 pass (t-focus.js); R11-12-103-A37 pass (t-r11.js) | The Mindwtr preset now turns Pomodoro off by default (R11-12-103-A37). |
| 104 | Focus | Link timer to task, Mark task done — Optional task link | `use/pomodoro-focus.md` | **Present** | FOC-103-107 pass (t-focus.js) |  |
| 105 | Focus | Time Spent from linked focus sessions — Single total per task | `use/pomodoro-focus.md` | **Present** | FOC-103-107 pass (t-focus.js) |  |
| 106 | Focus | Play button on task row starts session — Hover play button with session count | `use/pomodoro-focus.md` | **Present** | FOC-103-107 pass (t-focus.js) |  |
| 107 | Focus | Session-end alert switch and collapsible timer — Sound/notification; slim row | `use/pomodoro-focus.md` | **Present** | FOC-103-107 pass (t-focus.js) |  |
| 108 | Projects & sections | Projects with tasks, counts in sidebar — Multi-step outcomes | `use/desktop.md` | **Present** | PRJ-108 pass (t-proj.js) |  |
| 109 | Projects & sections | Sequential and Parallel flow — Only first available task reaches Focus | `use/desktop.md` | **Present** | PRJ-109-111 pass (t-proj.js) |  |
| 110 | Projects & sections | Sequential across sections / within sections / Per-section flow labels — Section-level sequencing | `use/desktop.md` | **Present** | PRJ-109-111 pass (t-proj.js) |  |
| 111 | Projects & sections | Later in sequence tasks muted with label — Queued tasks visible in project | `use/gtd-workflow.md` | **Present** | PRJ-109-111 pass (t-proj.js) |  |
| 112 | Projects & sections | Project status Active, Waiting, Someday, Archived — Status picker | `use/desktop.md` | **Present** | PRJ-112-113 pass (t-proj.js) |  |
| 113 | Projects & sections | Areas group projects; drag project onto area — Sidebar organisation | `use/desktop.md` | **Present** | PRJ-112-113 pass (t-proj.js) |  |
| 114 | Projects & sections | Drag task onto a project in the sidebar — Move with Undo toast | `use/desktop.md` | **Present** | PRJ-114 pass (t-proj.js) |  |
| 115 | Projects & sections | Project tags and tag filter — Filter project list by tag | `use/desktop.md` | **Present** | PRJ-115 pass (t-proj.js) |  |
| 116 | Projects & sections | References section in project (incl. tag-matched references) — Reference material below tasks | `use/desktop.md` | **Present** | PRJ-116-117 pass (t-proj.js) |  |
| 117 | Projects & sections | Project notes / support material — Planning notes | `use/desktop.md` | **Present** | PRJ-116-117 pass (t-proj.js); R11-BUG3-117 pass (t-r11.js) | Round-10 bug 3 fixed: project notes render as Markdown in the header (R11-BUG3-117). |
| 118 | Projects & sections | Sections: add, rename, delete, reorder, + add task in section — Headings inside a project | `use/desktop.md` | **Present** | PRJ-118 pass (t-proj.js); PRJ-118b pass (t-proj.js) |  |
| 119 | Projects & sections | Columns view of sections with drag between — Side-by-side sections | `use/desktop.md` | **Present** | PRJ-119 pass (t-proj.js) |  |
| 120 | Projects & sections | Project start and due dates (Timeline span) — Project bars on Timeline | `use/desktop.md` | **Present** | PRJ-120-121 pass (t-proj.js) |  |
| 121 | Projects & sections | Project review date — Tickler for project review | `use/desktop.md` | **Present** | PRJ-120-121 pass (t-proj.js) |  |
| 122 | Projects & sections | Complete project (tasks completed, Completed section, Reactivate) — Header ⋯ menu | `use/desktop.md` | **Present** | PRJ-122 pass (t-proj.js) |  |
| 123 | Projects & sections | Duplicate project (sections and tasks, fresh copy) — Template projects | `use/reusable-lists.md` | **Present** | PRJ-123 pass (t-proj.js) |  |
| 124 | Projects & sections | Convert project to section of another project — Move simple project into destination; Undo | `use/desktop.md` | **Present** | PRJ-124 pass (t-proj.js) |  |
| 125 | Projects & sections | Create project from task (+ turn checklist items into tasks) — Expansion option, original trashed | `use/desktop.md` | **Present** | PRJ-125 pass (t-proj.js) |  |
| 126 | Projects & sections | Priority (starred) projects at top of area — Up to five | `use/mobile.md` | **Present** | PRJ-126 pass (t-proj.js) |  |
| 127 | Projects & sections | Project colour with Use Area colour inheritance — Override or inherit | `use/areas-people.md` | **Present** | PRJ-127 pass (t-proj.js) |  |
| 128 | Projects & sections | Link calendar event to project — Next scheduled commitment reference | `use/calendar-integration.md` | **Present** | PRJ-128 pass (t-proj.js) |  |
| 129 | Projects & sections | Deleting a project keeps its tasks (detached) — No cascading delete | `use/gtd-workflow.md` | **Present** | PRJ-129 pass (t-proj.js) |  |
| 130 | Areas, contexts, tags, people | Areas create, rename, colour, delete (tasks kept) — Responsibility buckets | `use/areas-people.md` | **Present** | AR-130 pass (t-areas.js) |  |
| 131 | Areas, contexts, tags, people | Area filter Selected → Excluded → Off across views; Inbox unified — Global area switcher | `use/areas-people.md` | **Present** | AR-131-133 pass (t-areas.js) |  |
| 132 | Areas, contexts, tags, people | Area switcher control location (sidebar bottom / mobile header) — Single dropdown summary with reset | `use/areas-people.md` | **Present** | AR-132 pass (t-areas.js) |  |
| 133 | Areas, contexts, tags, people | Area keyboard 1–9 and 0 — Switch/clear area filter | `use/keyboard-shortcuts.md` | **Present** | AR-131-133 pass (t-areas.js) |  |
| 134 | Areas, contexts, tags, people | Contexts view: click to filter, Ctrl-click multi-select, All/Any — Context/tag browser with task list | `use/desktop.md` | **Present** | AR-134-136 pass (t-areas.js) |  |
| 135 | Areas, contexts, tags, people | Drag task onto a context to add it — Undo toast | `use/desktop.md` | **Present** | AR-134-136 pass (t-areas.js) |  |
| 136 | Areas, contexts, tags, people | Parent context includes children — @work matches @work/meetings | `use/contexts-tags.md` | **Present** | AR-134-136 pass (t-areas.js) |  |
| 137 | Areas, contexts, tags, people | Context/tag manager (add before use, rename, merge, delete) — Settings → Manage | `use/contexts-tags.md` | **Present** | AR-137 pass (t-areas.js) |  |
| 138 | Areas, contexts, tags, people | People manager (notes, reference link, task count → search) — Reusable assignees | `use/areas-people.md` | **Present** | AR-138-140 pass (t-areas.js) |  |
| 139 | Areas, contexts, tags, people | Assigned to field with New Person — Create while assigning | `use/areas-people.md` | **Present** | AR-138-140 pass (t-areas.js) |  |
| 140 | Areas, contexts, tags, people | person:"Name" search (assignee or @name context) — Combined person list | `use/areas-people.md` | **Present** | AR-138-140 pass (t-areas.js) |  |
| 141 | Areas, contexts, tags, people | Saved Context filters (statuses, exclude projects) — Reusable context views and widget lists | `use/contexts-tags.md` | **Present** | AR-141 pass (t-areas.js) |  |
| 142 | Areas, contexts, tags, people | Autocomplete includes contexts from completed tasks — Suggestions while typing | `use/contexts-tags.md` | **Present** | CAP-19 pass (t-capture.js) |  |
| 143 | Dates & status rules | Dates never change status (except Inbox + start → Next) — Status and dates separate | `use/gtd-workflow.md` | **Present** | DT-143-145 pass (t-dates.js) |  |
| 144 | Dates & status rules | Start date defers availability (timed start hides until time) — Defer gate | `use/gtd-workflow.md` | **Present** | DT-143-145 pass (t-dates.js) |  |
| 145 | Dates & status rules | Someday/Waiting keep status when dated — Ticklers and follow-ups | `use/gtd-workflow.md` | **Present** | DT-143-145 pass (t-dates.js) |  |
| 146 | Dates & status rules | Review date tickler — Surfaces in Review Due | `use/gtd-workflow.md` | **Present** | FOC-93 pass (t-focus.js) |  |
| 147 | Dates & status rules | Relative start lead time follows due date (incl. recurrence) — Offset is source of truth | `use/gtd-workflow.md` | **Present** | DT-147 pass (t-dates.js) |  |
| 148 | Dates & status rules | Due date deadline emphasis and overdue styling — Display, sorting pressure | `use/gtd-workflow.md` | **Present** | DT-148 pass (t-dates.js) |  |
| 149 | Dates & status rules | Recurring task without start stays hidden until next date — Different from one-off due tasks | `use/recurring-tasks.md` | **Present** | DT-149-159 pass (t-dates.js) |  |
| 150 | Dates & status rules | Date picker quick suggestions (Today, Tomorrow, +2, +3, Next week, Next month, No date) — Beside month grid | `use/desktop.md` | **Present** | DT-143-145 pass (t-dates.js) |  |
| 151 | Recurrence | Daily / weekly / monthly / yearly with Repeat every N — Recurrence field | `use/recurring-tasks.md` | **Present** | RC-151 pass (t-dates.js) |  |
| 152 | Recurrence | Weekly weekdays; monthly several days; nth weekday; last weekday (Mon–Fri) — Custom monthly patterns | `use/recurring-tasks.md` | **Present** | RC-152-153 pass (t-dates.js) |  |
| 153 | Recurrence | Month-end anchor (31st → last day; 30th returns after Feb) — Anchor day | `use/recurring-tasks.md` | **Present** | RC-152-153 pass (t-dates.js) |  |
| 154 | Recurrence | Strict (fixed cadence, skip missed on late completion) — Default strategy | `use/recurring-tasks.md` | **Present** | RC-154-156 pass (t-dates.js) |  |
| 155 | Recurrence | Repeat after completion — Next from completion day | `use/recurring-tasks.md` | **Present** | RC-154-156 pass (t-dates.js) |  |
| 156 | Recurrence | Ends: Never / On date / After N (count includes current) — Stop series | `use/recurring-tasks.md` | **Present** | RC-154-156 pass (t-dates.js) |  |
| 157 | Recurrence | Skip this occurrence (fixed schedule only) — Archive without completing, create next | `use/recurring-tasks.md` | **Present** | RC-157-158 pass (t-dates.js) |  |
| 158 | Recurrence | Reset checklist for next occurrence (toggle, default on) — Checklist carry-over control | `use/recurring-tasks.md` | **Present** | RC-157-158 pass (t-dates.js) |  |
| 159 | Recurrence | Undated recurring task gets next start from completion day — No deadline added | `use/recurring-tasks.md` | **Present** | DT-149-159 pass (t-dates.js) |  |
| 160 | Recurrence | Show future occurrences in Calendar (preview only) — Planning preview | `use/recurring-tasks.md` | **Present** | RC-160 pass (t-dates.js) |  |
| 161 | Recurrence | Complete with actual earlier time affects next date — Right-click complete / long-press Done | `use/recurring-tasks.md` | **Present** | RC-161 pass (t-dates.js) |  |
| 162 | Recurrence | Recurrence icon visible with details hidden; full description in details — Row icon + description | `use/desktop.md` | **Present** | RC-151 pass (t-dates.js) |  |
| 163 | Reminders & notifications | Due and start reminders at explicit times — Device notifications | `use/desktop.md` | **Present** | RM-163-170 pass (t-rem.js) |  |
| 164 | Reminders & notifications | Before-start alert 5/15/30/60 min — Optional lead | `use/desktop.md` | **Present** | RM-164-166 pass (t-rem.js) |  |
| 165 | Reminders & notifications | Advance due reminder 5m … 1 week — One alert before due time | `use/desktop.md` | **Present** | RM-164-166 pass (t-rem.js) |  |
| 166 | Reminders & notifications | Repeat reminder after due (5–60 min) — Nag until handled | `use/desktop.md` | **Present** | RM-164-166 pass (t-rem.js) |  |
| 167 | Reminders & notifications | Default task reminders Send/Skip; per task Use default/Send/Skip/Start only/Due only — Reminder mode | `use/desktop.md` | **Present** | RM-167 pass (t-rem.js) | Default Send/Skip is the pair of global start/due switches rather than one default. |
| 168 | Reminders & notifications | Morning briefing and evening review digests — Separate switches and times | `use/desktop.md` | **Present** | RM-168-169 pass (t-rem.js) |  |
| 169 | Reminders & notifications | Weekly review reminder (day/time) — Notification to start review | `use/desktop.md` | **Present** | RM-168-169 pass (t-rem.js) |  |
| 170 | Reminders & notifications | System notifications — OS-level alerts | `use/desktop.md` | **Present** | RM-163-170 pass (t-rem.js) |  |
| 171 | Reminders & notifications | App icon badge (iPhone/iPad) — Count on icon | `use/mobile.md` | **Present** | RM-171 pass (t-rem.js) | Badge count via the Badging API (navigator.setAppBadge, Today count by default, setting for other counts) - RM-171 with a stubbed API. PWA: yes (installed PWAs on Chromium/Edge and iOS 16.4+ home-screen apps). |
| 172 | Reviews | Weekly Review wizard (Inbox, Stale, Calendar, Waiting, Projects, Someday, Complete) — Guided steps; empty steps skipped | `use/weekly-review.md` | **Present** | RV-172-173 pass (t-review.js) |  |
| 173 | Reviews | Stale items (14+ days, inactive projects; future review/start excluded) — Catch drift | `use/weekly-review.md` | **Present** | RV-172-173 pass (t-review.js) |  |
| 174 | Reviews | Projects step: add next action with quick-add, Save & edit, complete project in review — Without leaving the review | `use/weekly-review.md` | **Present** | RV-174 pass (t-review.js) |  |
| 175 | Reviews | Waiting step follows review/start date — Not due yet folded | `use/weekly-review.md` | **Present** | ORG-50-51 pass (t-org.js); RV-175-176 pass (t-review.js) |  |
| 176 | Reviews | Someday step with Not due yet group — Activate or delete | `use/weekly-review.md` | **Present** | RV-175-176 pass (t-review.js) |  |
| 177 | Reviews | Complete screen: week look-back counts and system status lines — Completed actions, projects moved, estimates/time | `use/weekly-review.md` | **Present** | RV-177-178 pass (t-review.js) |  |
| 178 | Reviews | Share my reflection card (PNG with note) — Optional share image | `use/weekly-review.md` | **Present** | RV-177-178 pass (t-review.js) |  |
| 179 | Reviews | Review resumes at saved step — Persisted step | `use/daily-review.md` | **Present** | RV-179 pass (t-review.js) |  |
| 180 | Reviews | Daily Review (Today+Calendar, Inbox, Waiting, Focus, Complete) — Lightweight reset; Focus step toggle | `use/daily-review.md` | **Present** | RV-180 pass (t-review.js) |  |
| 181 | Reviews | Review page: all tasks with status pills, Daily/Weekly buttons — Review workspace list | `use/desktop.md (screenshot review-workspace.webp)` | **Present** | RV-181 pass (t-review.js) |  |
| 182 | Reviews | AI review analysis (Someday, Archive, Break down, Keep) — Suggestions in stale step | `use/weekly-review.md` | **Present** | AI-182 pass (t-ai.js) |  |
| 183 | Search & filters | Global search with / and Ctrl/Cmd+K — Search tasks and projects | `use/desktop.md` | **Present** | SR-183-185 pass (t-cal.js) |  |
| 184 | Search & filters | Operators status, -status, context, tag, @ # %, assigned, project, location/where, id, due, start, created, OR, leading - negation — Search grammar | `use/desktop.md` | **Present** | SR-183-185 pass (t-cal.js) |  |
| 185 | Search & filters | Date values today, tomorrow, 7d, 2w, 1m, ISO — Relative dates | `use/desktop.md` | **Present** | SR-183-185 pass (t-cal.js) |  |
| 186 | Search & filters | Search Filters panel (status, scope, area, due, location, context, tag; include Done/Archived) — Optional text | `use/desktop.md` | **Present** | SR-186 pass (t-cal.js) |  |
| 187 | Search & filters | Saved searches in sidebar; delete; own sort — Shortcuts for queries | `use/desktop.md` | **Present** | SR-187 pass (t-cal.js) |  |
| 188 | Calendar | Month, Week, Day, Schedule views — Planning surface | `use/calendar-integration.md` | **Present** | CA-188-190 pass (t-cal.js) |  |
| 189 | Calendar | Week view 2–7 days — Day-count control | `use/calendar-integration.md` | **Present** | CA-188-190 pass (t-cal.js) |  |
| 190 | Calendar | Timed due markers; date-only in all-day lane — Deadlines vs work blocks | `use/desktop.md` | **Present** | CA-188-190 pass (t-cal.js) |  |
| 191 | Calendar | Drag to reschedule / resize blocks (5-min snap) — Direct manipulation | `use/mobile.md` | **Present** | CA-191 pass (t-cal.js) |  |
| 192 | Calendar | Plan next actions panel (Day/Week) — Unscheduled next actions and due-unscheduled | `use/calendar-integration.md` | **Present** | CA-192-193 pass (t-cal.js) |  |
| 193 | Calendar | Schedule existing or new task with conflict check; earliest free slot — Uses estimate as duration | `use/calendar-integration.md` | **Present** | CA-192-193 pass (t-cal.js) |  |
| 194 | Calendar | Completed toggle (done tasks on completion day, muted, not draggable) — Look back | `use/calendar-integration.md` | **Present** | CA-194 pass (t-cal.js) |  |
| 195 | Calendar | Calendar state in URL (view, date, month) — Bookmarkable windows | `use/calendar-integration.md` | **Present** | CA-188-190 pass (t-cal.js) |  |
| 196 | Calendar | Remove from calendar (task menu) — Clear schedule | `use/desktop.md` | **Present** | CA-196 pass (t-cal.js) |  |
| 197 | Calendar | External ICS subscriptions (read-only overlay, cached) — Settings → Integrations → Calendar | `use/calendar-integration.md` | **Present** | CA-197-200 pass (t-cal.js) |  |
| 198 | Calendar | Create task from an external event — Copies title, time, location, notes | `use/calendar-integration.md` | **Present** | CA-197-200 pass (t-cal.js) |  |
| 199 | Calendar | Show in Areas for external calendars — Area-scoped calendars | `use/calendar-integration.md` | **Present** | CA-197-200 pass (t-cal.js); MS-199 pass (t-misc.js) |  |
| 200 | Calendar | ICS CATEGORIES split into calendars, feed colours — Per-category toggles | `use/calendar-integration.md` | **Present** | CA-197-200 pass (t-cal.js); CA-200hide pass (t-cal.js); CA-200bug pass (t-cal.js) | Round-10 bug 1 fixed: hiding a category works at once even when the feed has an uncategorised recurring event (CA-200bug). |
| 201 | Calendar | Push tasks to device calendar (one-way) — Dedicated Mindwtr calendar | `use/calendar-integration.md` | **Different by design** | – | Read-only calendar feed from the server (SRV-202) and Google/Outlook two-way sync instead of writing to the device calendar; the native mirror (W13N-08) is untested here. |
| 202 | Calendar | Calendar subscription feed from the server (generate, regenerate, revoke) — Read-only .ics of open scheduled tasks | `data-sync/self-hosted-cloud.md` | **Present** | CA-202 pass (t-cal.js); SRV-202 pass (t-server.js) |  |
| 203 | Board & Timeline | Board with Inbox, Next, Waiting, Someday, Done columns; drag changes status — Kanban by status | `use/desktop.md` | **Present** | BD-203-205 pass (t-cal.js) |  |
| 204 | Board & Timeline | Manual card order per column — Cleared when status changes | `use/desktop.md` | **Present** | BD-203-205 pass (t-cal.js) |  |
| 205 | Board & Timeline | Board search and quick filters (contexts/tags tri-state, due, projects) — Narrow cards | `use/desktop.md` | **Present** | BD-203-205 pass (t-cal.js) |  |
| 206 | Board & Timeline | Timeline: bars start→due coloured by project, today line, zoom day/week/month, drag/resize — Global dated overview | `use/desktop.md` | **Present** | BD-206-207 pass (t-cal.js); PRJ-120-121 pass (t-proj.js) |  |
| 207 | Board & Timeline | Timeline vertical reorder shares project order — Keyboard reordering | `use/desktop.md` | **Present** | BD-206-207 pass (t-cal.js) |  |
| 208 | Import, export, backup | Export backup (JSON) — Full data file | `data-sync/backup-restore.md` | **Present** | IO-208-209 pass (t-io.js) |  |
| 209 | Import, export, backup | Restore backup (validate, summary, replace, Undo) — Local replacement | `data-sync/backup-restore.md` | **Present** | IO-208-209 pass (t-io.js) |  |
| 210 | Import, export, backup | Merge backup (newer wins, deletions kept) — Combine instances | `data-sync/backup-restore.md` | **Present** | IO-210 pass (t-io.js) |  |
| 211 | Import, export, backup | Recovery snapshots list — Roll back import/restore later | `data-sync/backup-restore.md` | **Present** | IO-211 pass (t-io.js) |  |
| 212 | Import, export, backup | Export Mindwtr CSV / Import Mindwtr CSV — Spreadsheet round trip | `import/mindwtr-csv.md` | **Present** | IO-212 pass (t-io.js) |  |
| 213 | Import, export, backup | Todoist CSV and ZIP import — Projects, sections, labels, subtasks as checklist | `import/todoist.md` | **Present** | IO-213-216 pass (t-io.js) |  |
| 214 | Import, export, backup | TickTick CSV and ZIP import — Folders → areas, lists → projects | `import/ticktick.md` | **Present** | IO-213-216 pass (t-io.js) |  |
| 215 | Import, export, backup | DGT GTD JSON and ZIP import — Folders, contexts, checklists | `import/dgt-gtd.md` | **Present** | IO-213-216 pass (t-io.js) |  |
| 216 | Import, export, backup | OmniFocus CSV / JSON / ZIP import — Folders, defer → start, flags | `import/omnifocus.md` | **Present** | IO-213-216 pass (t-io.js) |  |
| 217 | Import, export, backup | Apple Reminders import — iOS list import | `data-sync/index.md` | **Different by design** | MS-217 pass (t-misc.js) | Mindwtr reads iOS Reminders natively; Trellis imports a Reminders .ics/CSV export (MS-217: list → project, due date). |
| 218 | Import, export, backup | Export as TaskNotes (ZIP of Markdown) — Obsidian TaskNotes plugin | `data-sync/index.md` | **Present** | IO-218 pass (t-io.js) |  |
| 219 | Import, export, backup | Import preview with counts and warnings; Undo import — Verify or roll back | `import/index.md` | **Present** | IO-213-216 pass (t-io.js) |  |
| 220 | Import, export, backup | Generic CSV column mapping — Fallback for other apps | `import/index.md` | **Present** | IO-220 pass (t-io.js) | Now a column-mapping dialog (was Different by design). |
| 221 | Import, export, backup | Attachment orphan cleanup — Manual cleanup in Settings → Data | `use/attachments.md` | **Present** | IO-221 pass (t-io.js) |  |
| 222 | Sync | Folder / file sync (Syncthing, cloud drive folder) — data.json + attachments in a folder | `data-sync/index.md` | **Native — not testable here** | – | "Folder on this device (apps only)" is still disabled in the web and PWA builds (provider list in PWA-223: folder(dis)). PWA: partial at most (File System Access API on Chromium desktop). |
| 223 | Sync | WebDAV sync (Nextcloud etc.) — BYOS endpoint | `data-sync/webdav.md` | **Present** | PWA-223 pass (t-pwa.js) | WebDAV is offered only in the PWA/app builds (disabled in the plain page). |
| 224 | Sync | Self-hosted server sync (GET/PUT /v1/data, server-side merge) — Own sync endpoint | `data-sync/self-hosted-cloud.md` | **Present** | SRV-224-227 pass (t-server.js); SY-224app-229 pass (t-sync.js) |  |
| 225 | Sync | Dropbox OAuth sync — App-folder sync | `data-sync/dropbox.md` | **Present** | DBX-225 pass (t-dbx.js) | Tested with a pasted access token against a local Dropbox fake; the OAuth PKCE redirect itself was not exercised. |
| 226 | Sync | iCloud / CloudKit sync — Apple-only native sync | `data-sync/icloud.md` | **N/A (web)** | – | Apple-only. PWA: no (CloudKit/iCloud sync is Apple-native only) |
| 227 | Sync | Per-item merge with tombstones and delete-vs-live window — Revision-aware LWW; live edit kept within 30 s | `data-sync/index.md` | **Present** | SRV-224-227 pass (t-server.js) |  |
| 228 | Sync | Auto-sync triggers (startup, change, focus, heartbeat, retry backoff) — Background sync schedule | `data-sync/index.md` | **Present** | SY-224app-229 pass (t-sync.js); SY-228 pass (t-sync.js) |  |
| 229 | Sync | Sync status, last sync, history, conflict count — Settings → Sync | `data-sync/index.md` | **Present** | SY-224app-229 pass (t-sync.js) |  |
| 230 | Sync | Settings sync options (choose groups) — Theme, language, GTD, calendars, AI, filters | `data-sync/index.md` | **Present** | SY-230 pass (t-sync.js) |  |
| 231 | Sync | Sync encryption (passphrase, AES-256-GCM) — End-to-end for file/WebDAV/Dropbox | `data-sync/index.md` | **Present** | SY-231 pass (t-sync.js) |  |
| 232 | Sync | Server REST tasks: list/filter, create, get, patch, delete, complete, archive — Cloud API convenience routes | `developers/cloud-api.md` | **Present** | SRV-232 pass (t-server.js) |  |
| 233 | Sync | Server REST projects CRUD — Cloud API | `developers/cloud-api.md` | **Present** | SRV-233-234 pass (t-server.js) |  |
| 234 | Sync | Server REST areas and sections — Cloud API | `developers/cloud-api.md` | **Present** | SRV-233-234 pass (t-server.js) |  |
| 235 | Sync | Server search endpoint — GET /v1/search | `developers/cloud-api.md` | **Present** | SRV-235 pass (t-server.js) |  |
| 236 | Sync | Server capture webhook + capture-only tokens + captureId replay — POST /v1/capture | `power-users/capture-webhook.md` | **Present** | SRV-236 pass (t-server.js) |  |
| 237 | Sync | Server attachments and orphan cleanup — /v1/attachments/… | `developers/cloud-api.md` | **Present** | SRV-237 pass (t-server.js) |  |
| 238 | Sync | Server ETag / If-Match on task and project reads — Optimistic concurrency | `developers/cloud-api.md` | **Present** | SRV-238-N7 pass (t-server.js) |  |
| 239 | Sync | Server MCP adapter — AI clients via your server | `power-users/mcp.md` | **Present** | SRV-239 pass (t-server.js) |  |
| 240 | Sync | HTTPS required except private hosts — Transport rule | `data-sync/self-hosted-cloud.md` | **Present** | SY-240-A19 pass (t-sync.js) |  |
| 241 | Sync | Workspaces (separate libraries) — Personal/Work switcher | `use/desktop.md` | **Present** | SY-241 pass (t-sync.js) |  |
| 242 | Sync | Desktop proxy URL — HTTP(S) proxy for sync | `data-sync/index.md` | **N/A (web)** | – | Desktop proxy. PWA: no (the browser uses the system proxy; a web page can't set one) |
| 243 | Sync | Diagnostics / debug logs export — Bug report logs | `data-sync/diagnostics-logs.md` | **Present** | SY-243 pass (t-sync.js) |  |
| 244 | Integrations | Email capture (desktop IMAP folder watch) — Each message → Inbox task | `power-users/email-capture.md` | **Different by design** | – | Mindwtr desktop watches an IMAP folder. Trellis captures mail through the sync server's e-mail-in URL (SRV-245, SRV-G1). The server IMAP watcher (W13I) exists but was not exercised here (no IMAP fake). |
| 245 | Integrations | Email forwarding to self-hosted capture — n8n, Zapier, Power Automate recipes | `power-users/email-capture.md` | **Present** | SRV-245 pass (t-server.js) |  |
| 246 | Integrations | Apple Shortcuts actions (Capture, Open list, Get tasks) — App Intents | `power-users/apple-shortcuts.md` | **Native — not testable here** | – | iOS App Intents (builder W13N-09/10 only). PWA: partial (Web Share Target and protocol handlers cover capture; no App Intents/Siri) |
| 247 | Integrations | Obsidian vault tasks (watch, deep links, limited write-back) — Desktop file integration | `power-users/obsidian.md` | **Present** | IN-247 pass (t-int.js) |  |
| 248 | Integrations | Jira capture (automation email/web request) — One-way capture | `power-users/jira-capture.md` | **Present** | SRV-248 pass (t-server.js) |  |
| 249 | Integrations | Local REST API (desktop, bearer token, full task CRUD) — Scripts on localhost | `power-users/local-api.md` | **Native — not testable here** | – | Desktop local API (builder W13N-05..07 only). PWA: no (a web page can't listen on localhost) |
| 250 | Integrations | MCP server (local SQLite or cloud mode, read-only by default) — AI agent access | `power-users/mcp.md` | **Present** | SRV-250 pass (t-server.js) |  |
| 251 | Integrations | Internal links [[task:id/label]] with picker — Navigational links in notes | `use/markdown-links.md` | **Present** | IN-251-252 pass (t-int.js); R11-BUG2-251 pass (t-r11.js) | Round-10 bug 2 fixed: list rows with Details on show the link label as an in-app link (R11-BUG2-251). |
| 252 | Integrations | Deleted link target struck through with Restore — Tombstone-aware | `use/markdown-links.md` | **Present** | IN-251-252 pass (t-int.js) |  |
| 253 | Integrations | Copy app link / Copy task ID — mindwtr://open?task=… | `use/markdown-links.md` | **Present** | IN-253 pass (t-int.js); R11-253 pass (t-r11.js) |  |
| 254 | Integrations | Attachments: files and links on tasks and projects — Copies vs links; drag files onto editor | `use/attachments.md` | **Present** | IN-254-255 pass (t-int.js) |  |
| 255 | Integrations | Paste image into description — Saved as attachment | `use/attachments.md` | **Present** | IN-254-255 pass (t-int.js) |  |
| 256 | AI | AI Clarify (vague task → next action + contexts) — BYOK, on demand | `power-users/ai-assistant.md` | **Present** | AI-256 pass (t-ai.js) |  |
| 257 | AI | AI Breakdown into checklist — Choose what to apply | `power-users/ai-assistant.md` | **Present** | AI-257 pass (t-ai.js) |  |
| 258 | AI | AI Copilot suggestions (contexts, tags, estimates) — While typing; approval required | `power-users/ai-assistant.md` | **Present** | AI-258 pass (t-ai.js) |  |
| 259 | AI | BYOK providers (OpenAI, Gemini, Anthropic, OpenAI-compatible local) — Provider, model, base URL, timeouts | `power-users/ai-assistant.md` | **Present** | AI-259 pass (t-ai.js) |  |
| 260 | Keyboard shortcuts — Standard preset | / open search — Focus search | `use/keyboard-shortcuts.md` | **Present** | SR-183-185 pass (t-cal.js) |  |
| 261 | Keyboard shortcuts — Standard preset | ? shortcut help (with quick-add table) — Preset-specific sheet | `use/keyboard-shortcuts.md` | **Present** | KB-261-263 pass (t-keys.js) |  |
| 262 | Keyboard shortcuts — Standard preset | gi / gn / gf — Go to Inbox / Next / Focus | `use/keyboard-shortcuts.md` | **Present** | KB-261-263 pass (t-keys.js) |  |
| 263 | Keyboard shortcuts — Standard preset | j / k move selection; Enter open — Row navigation | `use/keyboard-shortcuts.md` | **Present** | KB-261-263 pass (t-keys.js) |  |
| 264 | Keyboard shortcuts — Standard preset | Shift+Enter edit selected — Open in edit mode | `use/desktop.md` | **Present** | KB-264-267 pass (t-keys.js) |  |
| 265 | Keyboard shortcuts — Standard preset | e mark done/undone — Toggle completion | `use/keyboard-shortcuts.md` | **Present** | KB-264-267 pass (t-keys.js) |  |
| 266 | Keyboard shortcuts — Standard preset | x select for bulk — Selection | `use/keyboard-shortcuts.md` | **Present** | KB-264-267 pass (t-keys.js) |  |
| 267 | Keyboard shortcuts — Standard preset | S toggle Today's Focus — Focus star | `use/keyboard-shortcuts.md` | **Present** | KB-264-267 pass (t-keys.js) |  |
| 268 | Keyboard shortcuts — Standard preset | F2 rename — Inline rename | `use/keyboard-shortcuts.md` | **Present** | KB-268 pass (t-keys.js); ORG-69 pass (t-org.js) |  |
| 268b | Keyboard shortcuts — Standard preset | Delete key (#) moves the task to Trash — Move to Trash | `use/desktop.md` | **Present** | KB-264-267 pass (t-keys.js) |  |
| 269 | Keyboard shortcuts — Standard preset | z and Ctrl/Cmd+Z undo last complete/delete — Undo | `use/keyboard-shortcuts.md` | **Present** | KB-264-267 pass (t-keys.js) |  |
| 270 | Keyboard shortcuts — Standard preset | s then i/n/w/s/d/a sets status with undo toast — Status chords | `use/keyboard-shortcuts.md` | **Present** | KB-264-267 pass (t-keys.js) |  |
| 271 | Keyboard shortcuts — Standard preset | a / o / Insert add task (contextual) — Focus add input | `use/keyboard-shortcuts.md` | **Present** | KB-271-277 pass (t-keys.js) |  |
| 272 | Keyboard shortcuts — Standard preset | 1–9 area, 0 clear; Shift+A chord — Area filter keys | `use/keyboard-shortcuts.md` | **Present** | AR-131-133 pass (t-areas.js); KB-271-277 pass (t-keys.js) |  |
| 273 | Keyboard shortcuts — Standard preset | Ctrl+\\ focus mode; Ctrl+Shift+C density — Layout keys | `use/desktop.md` | **Present** | FOC-100 pass (t-focus.js); ORG-65 pass (t-org.js) |  |
| 274 | Keyboard shortcuts — Standard preset | Ctrl+Alt+S manual sync — Run sync | `use/keyboard-shortcuts.md` | **Present** | KB-271-277 pass (t-keys.js) |  |
| 275 | Keyboard shortcuts — Standard preset | Ctrl/Cmd+C copy highlighted task title(s) — Clipboard | `use/keyboard-shortcuts.md` | **Present** | ORG-68 pass (t-org.js) |  |
| 276 | Keyboard shortcuts — Standard preset | Arrow navigation sidebar → project list → tasks — Pane traversal | `use/keyboard-shortcuts.md` | **Present** | KB-271-277 pass (t-keys.js) |  |
| 277 | Keyboard shortcuts — Standard preset | Context menu keys (Shift+F10, arrows, Enter, Esc) — Keyboard context menu | `use/keyboard-shortcuts.md` | **Present** | KB-271-277 pass (t-keys.js) |  |
| 278 | Keyboard shortcuts — Vim preset | Vim j/k, Enter, e edit, x done, dd delete — Vim bindings | `use/desktop.md` | **Present** | KB-278-280 pass (t-keys.js) |  |
| 279 | Keyboard shortcuts — Vim preset | Vim yy / yi copy title / title+description — Clipboard | `use/desktop.md` | **Present** | KB-278-280 pass (t-keys.js) |  |
| 280 | Keyboard shortcuts — Vim preset | Vim l / h pane navigation — Projects pane | `use/keyboard-shortcuts.md` | **Present** | KB-278-280 pass (t-keys.js); R11-280 pass (t-r11.js) | The Vim ? sheet now lists h / l (R11-280). |
| 281 | Keyboard shortcuts — Emacs preset | Emacs keybinding preset — Third preset | `use/desktop.md` | **Present** | KB-281 pass (t-keys.js) |  |
| 282 | Settings | Appearance themes (System, Light, Dark, E-Ink, Nord, Dracula, Gruvbox, Sepia, OLED …) — Theme picker | `use/desktop.md` | **Present** | ST-282-A14 pass (t-set.js) |  |
| 283 | Settings | Font picker — System fonts | `use/desktop.md` | **Present** | ST-283 pass (t-set.js) | No Local Font Access in headless Chromium: the name-field fallback was tested. |
| 285 | Settings | Language (23 languages) — UI language | `use/desktop.md` | **Present** | ST-285-308 pass (t-set.js) |  |
| 286 | Settings | Date format — System or explicit format | `use/mobile.md` | **Present** | ST-286-287-A27 pass (t-set.js) |  |
| 287 | Settings | Week start — Calendar week layout | `use/daily-review.md` | **Present** | ST-286-287-A27 pass (t-set.js) |  |
| 288 | Settings | Sidebar views (hide entries) — Per-device nav pruning | `use/desktop.md` | **Present** | ST-288-A34 pass (t-set.js) |  |
| 289 | Settings | Notifications settings (task reminders, digests, weekly review) — Notification switches | `use/desktop.md` | **Present** | RM-163-170 pass (t-rem.js) |  |
| 291 | Settings | Priorities feature toggle — Show priority flags | `use/desktop.md` | **Present** | ST-291 pass (t-set.js) |  |
| 292 | Settings | Time estimates feature toggle (parsing off when disabled) — Optional estimate field | `use/desktop.md` | **Present** | DT-A10 pass (t-dates.js) |  |
| 294 | Settings | Inbox processing Guided/Quick and step toggles — GTD settings | `use/desktop.md` | **Present** | CL-36 pass (t-clarify.js) |  |
| 295 | Settings | Task editor layout (visible fields, sections, In-row vs Pop-up, open in Preview/Edit) — Editor customisation | `use/desktop.md` | **Present** | ST-295 pass (t-set.js) |  |
| 296 | Settings | Manage Areas / People / Contexts / Tags / Someday sections — One place for metadata | `use/desktop.md` | **Present** | AR-137 pass (t-areas.js) |  |
| 297 | Settings | Default schedule time — Prefills manual scheduling | `use/daily-review.md` | **Present** | CA-192-193 pass (t-cal.js) |  |
| 299 | Settings | Keyboard preset selector — Standard / Vim / Emacs | `use/desktop.md` | **Present** | KB-278-280 pass (t-keys.js) |  |
| 300 | Settings | Global quick-add shortcut setting — Change or disable | `use/desktop.md` | **Native — not testable here** | – | PWA: no (no global shortcut API) |
| 301 | Settings | Launch at startup, tray, close behaviour, window decorations — Desktop window options | `use/desktop.md` | **Native — not testable here** | – | Builder W13N-04 only. PWA: partial (window-controls-overlay title bar works in installed Chromium PWAs; no launch-at-login, tray or close-to-tray) |
| 302 | Settings | App lock (biometrics) — Lock on open/background | `use/desktop.md` | **Present** | MS-302 pass (t-misc.js); R11-302 pass (t-r11.js) | PIN/passphrase lock plus a passkey (WebAuthn platform authenticator: Touch ID, Windows Hello, Android screen lock) that unlocks without typing; tested with a virtual platform authenticator over http://localhost. Native-shell biometrics plugin not installed. |
| 303 | Settings | About: version, check for updates, send feedback — About page | `use/desktop.md` | **Present** | ST-303-304-A24 pass (t-set.js) |  |
| 304 | Settings | Settings layout as categorised page — General, Notifications, GTD, Data & Sync, Advanced, About | `use/desktop.md` | **Present** | ST-303-304-A24 pass (t-set.js) |  |
| 305 | Accessibility & i18n | Keyboard focus outlines, aria labels, aria-live toasts — Accessible controls | `use/desktop.md` | **Present** | AX-305-307 pass (t-set.js) |  |
| 306 | Accessibility & i18n | Reduced motion — Respect OS setting | `—` | **Present** | AX-305-307 pass (t-set.js); AX-306 pass (t-set.js) |  |
| 307 | Accessibility & i18n | Screen-reader row actions (swipe equivalents) — Actions menu per row | `use/mobile.md` | **Present** | AX-305-307 pass (t-set.js) |  |
| 308 | Accessibility & i18n | Translations and RTL languages (Arabic, Persian) — Localised UI | `use/desktop.md` | **Present** | ST-285-308 pass (t-set.js) |  |
| 310 | Platforms | Desktop app (Windows, macOS, Linux) — Native Tauri app | `start/desktop-installation.md` | **Partial** | R11-PWA-310-311 pass (t-r11.js); PWA-312-314 pass (t-pwa.js) | Installed web app gives a desktop window on Windows/macOS/Linux (Chromium/Edge): standalone + window-controls-overlay, offline, file handlers (a .md opened with the app goes to the import preview), protocol and launch handlers (R11-PWA-310-311, PWA-312-314). The Tauri desktop shell itself is native, not run here. |
| 311 | Platforms | Mobile apps (Android, iOS) — Native app | `start/mobile-installation.md` | **Partial** | R11-PWA-310-311 pass (t-r11.js); PWA-312-314 pass (t-pwa.js); PL-316-317 pass (t-pwa.js) | Installable on Android Chrome and the iOS home screen with an installable manifest, service worker, offline data and phone layout (tested); the Capacitor apps are native and not run here. |
| 312 | Platforms | Web app / PWA (manifest, service worker, offline shell) — Browser install | `power-users/web-app-pwa.md` | **Present** | PWA-312-314 pass (t-pwa.js) |  |
| 313 | Platforms | Browser local storage — Origin-scoped data | `power-users/web-app-pwa.md` | **Present** | PWA-312-314 pass (t-pwa.js) |  |
| 314 | Platforms | Offline use of the page — Works without network | `power-users/web-app-pwa.md` | **Present** | PWA-312-314 pass (t-pwa.js) |  |
| 315 | Platforms | Docker self-hosting — Web app and sync server | `power-users/docker-deployment.md` | **Present** | SRV-315web pass (t-server.js) | Docker itself can't run in this container. The image's steps were reproduced: PWA build served by the real sync server at / with its service worker; the Dockerfile builds the PWA (SRV-315web). |
| 316 | Platforms | Narrow-window compact navigation — Adaptive layout | `use/desktop.md` | **Present** | PL-316-317 pass (t-pwa.js); R11-BUG5-vp pass (t-r11.js) | Round-10 bug 5 fixed: the plain file:// page has a viewport meta and lays out at 400 px (R11-BUG5-vp). |
| 317 | Platforms | Mobile bottom tabs (Inbox, Focus, Capture, Review, Menu) with customisable slots — Core flows one tap away | `use/mobile.md` | **Present** | MS-317slot pass (t-misc.js); PL-316-317 pass (t-pwa.js) |  |
| 318 | Platforms | Swipe actions (Done/Focus right; Organize/Dates/Delete left) — Touch gestures | `use/mobile.md` | **Present** | PL-318-319 pass (t-pwa.js) |  |
| 319 | Platforms | Long-press for start date / selection — Touch shortcuts | `use/mobile.md` | **Present** | PL-318-319 pass (t-pwa.js) |  |
| 320 | Platforms | First-launch onboarding (Getting Started project, hints) — Guided start | `start/getting-started.md` | **Different by design** | PL-320 pass (t-pwa.js) | No Getting Started project; first launch offers example tasks (Load example) and the ? sheet has a Quick tour (PL-320). |
| A01 | Capture | Paste several lines into a checklist item to get one item per line (bullets, numbers, [x] recognised) | `use/desktop.md` | **Present** | CAP-A01 pass (t-capture.js) |  |
| A02 | Organize / lists | Project… picker on a task can create a new project inline | `use/desktop.md` | **Present** | ORG-A02 pass (t-org.js) |  |
| A03 | Focus | Starring an Inbox task clarifies it to Next; moving it back to Inbox drops the star | `use/desktop.md` | **Present** | FOC-A03-A04 pass (t-focus.js) |  |
| A04 | Focus | Focused Next tasks show a small star in lists and on the Board | `use/desktop.md` | **Present** | FOC-A03-A04 pass (t-focus.js) |  |
| A05 | Organize / lists | Done/Archived bulk moves: file Done to Archived early; Archived back to Done keeps the completion time | `use/desktop.md` | **Present** | OR-A05-A15-A30-86 pass (t-set.js) |  |
| A06 | Integrations | Description Markdown: lists and [ ] / [x] checkboxes (notes only, not the checklist) | `use/desktop.md` | **Present** | IN-A06 pass (t-int.js) |  |
| A07 | Areas, contexts, tags, people | Deleting a person keeps their tasks and clears the assignee | `use/gtd-workflow.md` | **Present** | AR-138-140 pass (t-areas.js) |  |
| A08 | Clarify | Reference choice in clarify offers Area and Project pickers (project hides area) | `use/gtd-workflow.md` | **Present** | CL-A08 pass (t-clarify.js) |  |
| A09 | Reviews | Weekly Review has a Process Inbox action that runs the normal clarify flow | `use/gtd-workflow.md` | **Present** | RV-A09 pass (t-review.js) |  |
| A10 | Dates & status rules | Time estimate presets (5 min to 4 h+) plus a custom value | `use/desktop.md` | **Present** | DT-A10 pass (t-dates.js) |  |
| A11 | Focus | Fold the Today's Focus heading on its own, count still visible | `use/gtd-workflow.md` | **Present** | FOC-98-99 pass (t-focus.js) |  |
| A12 | Projects & sections | Section headers carry notes (section notes) | `use/desktop.md` | **Present** | PRJ-118 pass (t-proj.js) |  |
| A13 | Projects & sections | Projects list grouped by area with next-action preview and a Someday/Waiting group | `use/desktop.md` | **Present** | PRJ-A13 pass (t-proj.js) |  |
| A14 | Settings | Choosing a theme applies it everywhere (manual dark), and dark layout holds at phone width | `use/desktop.md` | **Present** | ST-282-A14 pass (t-set.js) |  |
| A15 | Organize / lists | Select mode button in list headers for bulk actions | `use/desktop.md` | **Present** | OR-A05-A15-A30-86 pass (t-set.js) |  |
| A16 | Capture | Mindwtr token meanings out of the box: #tag, +Project, !Area, %Person (rows 2–5 were tested with the Mindwtr syntax selected) | `start/getting-started.md` | **Present** | CAP-02 pass (t-capture.js) |  |
| A17 | Organize / lists | Drop a task on Calendar in the sidebar to open the calendar (today) with the task in hand for scheduling | `use/desktop.md` | **Present** | OR-A17-A20 pass (t-set.js) |  |
| A18 | Settings | Open sandbox: a separate sample workspace for screenshots/recordings, with Reset and Exit; edits never sync or touch the real library | `data-sync/diagnostics-logs.md` | **Present** | ST-A18 pass (t-set.js) |  |
| A19 | Sync | "Allow insecure connections (HTTP)" switch to accept plain HTTP for a non-private sync host | `data-sync/index.md` | **Present** | SY-240-A19 pass (t-sync.js) |  |
| A20 | Organize / lists | Project pickers list active projects first, then Someday and Waiting projects under a "Someday / Waiting" heading | `use/desktop.md` | **Present** | OR-A17-A20 pass (t-set.js) |  |
| A21 | Projects & sections | Duplicate task: fresh copy keeps fields and checked checklist items; done source → copy in Inbox; out of Focus; own recurrence series | `use/reusable-lists.md` | **Present** | PRJ-A21-23 pass (t-proj.js) |  |
| A22 | Projects & sections | Reset checklist: unchecks every item in place and reopens a done task | `use/reusable-lists.md` | **Present** | PRJ-A21-23 pass (t-proj.js) |  |
| A23 | Projects & sections | Reorder checklist items with a drag handle (text and checkmark move with the item) | `use/reusable-lists.md` | **Present** | PRJ-A21-23 pass (t-proj.js) |  |
| A24 | Settings | Settings search box (type to find a setting; Enter opens its page and highlights the row) | `docs/feature-map/desktop.md (Settings search)` | **Present** | ST-303-304-A24 pass (t-set.js) |  |
| A25 | Settings | Text size for the whole interface | `docs/feature-map/desktop.md (Settings › General)` | **Present** | ST-A25-A26 pass (t-set.js) |  |
| A26 | Settings | Show task age in rows (Look & Feel setting) | `docs/feature-map/desktop.md (Settings › General)` | **Present** | ST-A25-A26 pass (t-set.js) |  |
| A27 | Settings | Time format setting (12-hour / 24-hour) independent of language | `docs/feature-map/desktop.md (Regional formats)` | **Present** | ST-286-287-A27 pass (t-set.js) |  |
| A28 | Reminders & notifications | Date-only start/due reminders at a chosen local time (off by default) | `docs/feature-map/desktop.md (#1570)` | **Present** | RM-A28 pass (t-rem.js) |  |
| A29 | Calendar | Calendar "Completed" toggle shows done and archived tasks on their completion day | `docs/feature-map/desktop.md (Calendar)` | **Present** | CA-194 pass (t-cal.js) |  |
| A30 | Organize / lists | Bulk selection: Export selected tasks as CSV | `docs/feature-map/desktop.md (Bulk selection)` | **Present** | OR-A05-A15-A30-86 pass (t-set.js) |  |
| A31 | Sync | Save-failure banner ("Your latest changes could not be saved") with Try again | `docs/feature-map/desktop.md (Save failure banner)` | **Present** | SY-A31 pass (t-sync.js) |  |
| A32 | Platforms | Wearable companion (Apple Watch: capture, Focus, Pomodoro) | `docs/adr/0026-watch-companion-boundary.md; README comparison` | **N/A (web)** | – | PWA: no (no watchOS/Wear OS web runtime) |
| A33 | Reminders & notifications | Task reminder actions: Complete and Snooze from the reminder | `docs/feature-map/mobile.md (Notification actions)` | **Present** | R11-PWA-32 pass (t-r11.js); RM-A33 pass (t-rem.js) |  |
| A34 | Settings | Sidebar views: hide views you do not use from the sidebar (Look & Feel) | `docs/feature-map/desktop.md (Settings › General, Sidebar)` | **Present** | ST-288-A34 pass (t-set.js) |  |
| A35 | Settings | Calendar system setting (Regional formats): show dates in a non-Gregorian calendar | `docs/feature-map/desktop.md (Settings › General › Regional formats)` | **Present** | ST-A35 pass (t-set.js) |  |
| A36 | Settings | Undo notifications switch (turn the Undo toast after complete / delete / move on or off) | `docs/feature-map/desktop.md (Undo; Settings › General › Input)` | **Present** | ST-A36 pass (t-set.js) |  |
| A37 | Settings | Mindwtr desktop look: white sidebar in four sections (Focus / Lists / Organize / More), bold rows with a priority strip, a task opens for editing right under its row | `README screenshots, docs/feature-map/desktop.md (sidebar, task list, inline editor)` | **Present** | R11-12-103-A37 pass (t-r11.js); ST-A37 pass (t-set.js) | Picking the Mindwtr look now switches the editor to In-row (R11-12-103-A37). |
| N1 | Capture | Page titles for captured web addresses (a bare URL gets the page's title; private hosts refused; per-device switch) | `docs/feature-map, round-10 gap list` | **Present** | IN-N1 pass (t-int.js) |  |
| N2 | Calendar | Calendar feed recurrence: RRULE ordinals (BYDAY=3MO), BYSETPOS, EXDATE, RECURRENCE-ID overrides | `use/calendar-integration.md` | **Present** | CA-197-200 pass (t-cal.js) |  |
| N3 | Reviews | Weekly review look-back Details: this week's completed tasks by project or area | `use/weekly-review.md` | **Present** | RV-177-178 pass (t-review.js) |  |
| N4 | Focus | No-estimate filter value and bulk time-estimate control | `use/desktop.md (filters, bulk)` | **Present** | NG-N4 pass (t-set.js) |  |
| N5 | Organize / lists | Task menu: Copy notes / Copy details | `use/desktop.md (task menu)` | **Present** | IN-N5 pass (t-int.js) |  |
| N6 | Import, export, backup | Microsoft To Do / Outlook Tasks CSV import (English and Chinese headers) | `import/ (Outlook CSV)` | **Present** | IO-N6 pass (t-io.js) |  |
| N7 | Sync | Server REST: per-task versions + list ETag, If-Match on complete/archive, reopen/restore, people, capability flags | `developers/cloud-api` | **Present** | SRV-238-N7 pass (t-server.js) |  |
| N8 | Integrations | Safe links: javascript:/data:/file: links in notes, drawer and attachments are not clickable | `use/markdown-links.md (allowed schemes)` | **Present** | IN-N8 pass (t-int.js) |  |
| G1 | Integrations | E-mail capture decodes MIME charsets (RFC 2047 words, quoted-printable, windows-125x/ISO-8859) | `power-users/email-capture.md` | **Present** | SRV-G1 pass (t-server.js) |  |
| G2 | Calendar | Calendar 'Starts' toggle: hide tasks on their start dates | `use/calendar-integration.md` | **Present** | NG-G2 pass (t-set.js) |  |
| G3 | Reviews | Optional Contexts step in the weekly review | `use/weekly-review.md` | **Present** | NG-G3 pass (t-set.js) |  |
| G5 | Sync | Dropbox sign-out revokes the token at Dropbox | `data-sync/dropbox.md` | **Present** | DBX-G5 pass (t-dbx.js) |  |
| G6 | Sync | Sync destination change warns about attachments that can't follow; keeps records, marks them missing | `data-sync/ (attachments)` | **Present** | SY-G6 pass (t-dbx.js) |  |

## Changed vs previous report

| # | Feature | Round 10 | Round 11 | Reason |
|---|---|---|---|---|
| 31 | Home/lock-screen/macOS widgets — Focus list widgets with quick capture | N/A (web) | **Partial** | Installed-app wave: Windows widgets (Today list, Quick add) work through the service worker (R11-PWA-31); other platforms still have none. |
| 32 | Android tile, voice actions, notification-bar capture, Tasker intents — OS capture surf… | N/A (web) | **Native — not testable here** | A native capture tile now exists (not runnable here); the PWA part (shortcuts, notification actions) was tested. |
| 54 | Move to section… (bulk) and Someday projects in sections — Picker incl. New section; Undo | Partial | **Present** | Fixed: bulk Move to… offers Someday: New section…, the Moved notice has Undo, and the task menu has Move to section… (ORG-54, R11-54). |
| 181 | Review page: all tasks with status pills, Daily/Weekly buttons — Review workspace list | Partial | **Present** | Fixed: the review page opens on All tasks with a status pill on each row (RV-181). |
| 200 | ICS CATEGORIES split into calendars, feed colours — Per-category toggles | Partial | **Present** | Round-10 bug 1 fixed: category toggle works with an uncategorised RRULE event in the feed (CA-200bug, CA-200hide). |
| 253 | Copy app link / Copy task ID — mindwtr://open?task=… | Partial | **Present** | Copy task ID now in the row menu and the editor menu; Copy link still works (R11-253, IN-253). |
| 302 | App lock (biometrics) — Lock on open/background | Different by design | **Present** | Passkey unlock added: a platform authenticator (the browser's biometric unlock) opens the lock screen without the PIN (R11-302); was PIN-only. |
| 310 | Desktop app (Windows, macOS, Linux) — Native Tauri app | Native — not testable here | **Partial** | Re-scored for the installed-app wave: the PWA delivers an installed desktop app with offline, file and protocol handling (tested); native shell features stay untested. |
| 311 | Mobile apps (Android, iOS) — Native app | Native — not testable here | **Partial** | Re-scored for the installed-app wave: installable mobile web app tested; the native apps remain untested. |

9 rows changed status.

## Round-10 bugs

| Round-10 bug | Round 11 | Test |
|---|---|---|
| 1 (Medium) Hiding a calendar category does nothing when the feed has an uncategorised recurring event | **Fixed** | CA-200bug (t-cal.js): Family events hide at once with an uncategorised RRULE event in the feed, and stay hidden after a reload |
| 2 (Low) Internal task links show as raw tokens in list rows with Details on | **Fixed** | R11-BUG2-251 (t-r11.js): row shows "See Target task soon" with an in-app link that opens the target |
| 3 (Low) Project notes shown as raw Markdown in the project header | **Fixed** | R11-BUG3-117 (t-r11.js): `Budget is **5k**` renders with <strong>5k</strong> |
| 4 (Low) Reference search only filters after Enter | **Fixed** | R11-BUG4-57 (t-r11.js): typing "sticker xz" narrows to one row, focus stays in the box |
| 5 (Low) Plain page drops its viewport meta when opened from a file | **Fixed** | R11-BUG5-vp (t-r11.js): file:// at 400 px, isMobile → viewport meta present, innerWidth 400, no overflow |

The brief's three cross-tool round-10 bugs were not listed in this report's round 10; two of them touch recurrence and were checked in the Things suite: the Repeat mode menu works without page errors and completing a repeating task moves its planned date (R11-THBUG-repeatmenu, R11-THBUG-planned, both pass). The "linkify is not defined" page-editor bug has no Mindwtr row and was not tested here.

## New bugs

None found in the Mindwtr rows.

Observation (not scored as a bug): under machine load (seven auditors in parallel) four tests failed once and passed when re-run alone: IN-247 and MS-217 (a file given to an import input in Settings right after opening it was not imported; Settings redraws while its lazy sections arrive, which matches the builder's own test fixes MG-09 / IOP-06), and SY-228 / SY-230 (two-device sync timing, flaky in round 10 too). A user who picks a file within the first second of opening Settings on a slow machine could see the same; I could not reproduce it without load.

## Installed-app (PWA) re-score of N/A and Native rows

PWA build `node scripts/build-web.js pwa` from the frozen copy, served on http://localhost. Manifest now has a POST multipart share_target with files, file_handlers, launch_handler, protocol_handlers, 7 shortcuts, note_taking, widgets (today, quickadd), screenshots; the worker (js/platform/pwa-sw.js) answers widget data and handles widget clicks, notification actions, periodic and background sync.

| # | Feature | Round 10 | Round 11 | PWA verdict |
|---|---|---|---|---|
| 25 | Global quick-add hotkey | Native | Native | PWA: no (no system-wide hotkey API). |
| 26 | Tray icon capture / count | Native | Native | PWA: partial (app-icon badge; floating timer is Picture-in-Picture, not a tray). |
| 27 | Share target to Inbox | Present | Present | Now POST with files (R11-PWA-27). |
| 31 | Home/lock-screen widgets | N/A | **Partial** | Windows widgets only (R11-PWA-31). |
| 32 | Android tile, voice, Tasker | N/A | **Native** | Native tile; PWA shortcuts + notification actions (R11-PWA-32). |
| 222 | Folder sync | Native | Native | Folder provider disabled in the PWA build. |
| 226 | iCloud sync | N/A | N/A | PWA: no. |
| 242 | Desktop proxy URL | N/A | N/A | PWA: no (browser uses the system proxy). |
| 246 | Apple Shortcuts | Native | Native | PWA: partial (share target and protocol handler capture only). |
| 249 | Local REST API | Native | Native | PWA: no (a page can't listen on localhost); the sync server's REST API covers it remotely (rows 232–238). |
| 300 | Global shortcut setting | Native | Native | PWA: no. |
| 301 | Launch at startup, tray, close behaviour | Native | Native | PWA: partial (window-controls-overlay title bar only). |
| 310 | Desktop app | Native | **Partial** | Installed PWA desktop app tested (R11-PWA-310-311). |
| 311 | Mobile apps | Native | **Partial** | Installable mobile web app tested. |
| A32 | Wearable companion | N/A | N/A | PWA: no. |

## Prioritised gap list

Most user-visible first. S ≤ 1 day, M ≤ 1 week, L > 1 week.

| # | Gap | Rows | Status | Effort | Build hint |
|---|---|---|---|---|---|
| 1 | Offline transcription ships no engine or model (needs a user-supplied model address) | 29 | Partial | L | Ship a whisper.cpp (WASM) worker and a default model source behind the existing worker protocol / TrellisSttEngines. |
| 2 | Widgets only on Windows (Edge, experimental); none on iOS / Android / macOS | 31 | Partial | L | WidgetKit / Android App Widget in the native shells over the App Group snapshot the PWA widget already writes. |
| 3 | Native desktop and mobile shells not verified (tray, global hotkey, local API, Shortcuts, tile) | 25, 26, 32, 246, 249, 300, 301, 310, 311 | Native / Partial | M | Build the Tauri and Capacitor shells in CI and drive them (tauri-driver, Android emulator, iOS simulator). |
| 4 | Folder sync unavailable in the web/PWA build | 222 | Native | M | File System Access API provider for Chromium desktop (directory handle kept in IndexedDB). |
| 5 | Settings import inputs can lose a file picked while lazy sections are still arriving (observed under load only) | 247, 217 | Present (observation) | S | Keep file inputs outside the redraw region or re-attach a pending File after the lazy redraw. |
| 6 | Device-calendar push (Mindwtr writes tasks to a dedicated device calendar) | 201 | Different by design | M | Optional one-way mirror through the native calendar plug-in (W13N-08) exposed in the apps. |
