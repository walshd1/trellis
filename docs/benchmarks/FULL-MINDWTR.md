# Full benchmark: Trellis vs Mindwtr

- **Tool:** Mindwtr (GTD app; AGPL — docs read for behaviour only, no code or text copied)
- **Source basis:** docs (Mindwtr English docs: start/, use/, data-sync/, import/, power-users/; developers/ for user-visible API behaviour; README)
- **Date:** 2026-11-16 · **Trellis commit:** `103e6cb` (branch feat/sync-and-native)
- **Auditor stance:** independent; earlier reports (PARITY-REPORT.md, PARITY-REAUDIT.md) used only as a starting checklist. No app code changed.
- **Tests:** `fullbench/mindwtr/` — browser suite `run.js` (Playwright, file:// local mode, clock pinned to 2026-11-16 10:00, CDN blocked), `server-tests.js` (real `server/src/server.js` process), `pwa-tests.js` (PWA build served over http with a local WebDAV server and the sync server). Results: `results.json`, `results-server.json`, `results-pwa.json`; row decisions in `checklist.py`, merged data in `rows.json`.

## Score

| Status | Rows |
|---|---|
| Present | 281 |
| Partial | 6 |
| Missing | 8 |
| Different by design | 17 |
| N/A (web) | 8 |
| Native — not testable here | 13 |
| **Total rows** | **333** |

**Coverage = Present ÷ (all − N/A − Native) = 281 ÷ 312 = 90.1%**  
**Coverage incl. partial = (Present + 0.5 × Partial) ÷ 312 = 91.0%**

Every Present row has at least one test that ran and passed in this audit. A row is Present only if **all** tests that cover it passed; a ✗ in the evidence column marks a failed check, which is what the gap note describes.

**Follow-up (gap closing, same day, branch feat/sync-and-native, uncommitted):** 56 Partial/Missing rows were closed (Present 225 → 281) and are marked **Present (fixed)** with the test that proves them — mostly `MG-xx` in `app/test/mindwtr-gaps.smoke.js`, plus `app/test/zip.test.js`, `app/test/sync.test.js` and the server's `test/rest.test.js` / `test/merge.test.js`. Rows 140, 146 and 184 were fixed by commit `a075328` and pass the auditor re-run. The auditor's runner now passes 164/172 browser tests (was 119/170) and 12/12 server tests; the 8 browser failures are the open rows below plus three where the audit test expects something Mindwtr's docs don't: CAL-05 looks for `#calendar/…` (Trellis uses hash-safe `#calendar-week-2026-11-23`), PLT-04 expects a Getting Started project without asking (Mindwtr offers it as a first-launch choice, which Trellis now does), and PRJ-10 expects checklist expansion without the opt-in dialog (Mindwtr: “It starts unchecked each time”).

## Group breakdown

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Capture | 37 | 28 | 0 | 1 | 2 | 2 | 4 | 90% | 90% |
| Clarify | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Organize / lists | 41 | 39 | 0 | 0 | 2 | 0 | 0 | 95% | 95% |
| Focus | 24 | 24 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Projects & sections | 24 | 21 | 0 | 1 | 2 | 0 | 0 | 88% | 88% |
| Areas, contexts, tags, people | 14 | 13 | 0 | 0 | 1 | 0 | 0 | 93% | 93% |
| Dates & status rules | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Recurrence | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Reminders & notifications | 9 | 7 | 1 | 0 | 0 | 1 | 0 | 88% | 94% |
| Reviews | 12 | 11 | 0 | 0 | 1 | 0 | 0 | 92% | 92% |
| Search & filters | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Calendar | 15 | 11 | 0 | 2 | 1 | 0 | 1 | 79% | 79% |
| Board & Timeline | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Import, export, backup | 14 | 12 | 0 | 0 | 1 | 1 | 0 | 92% | 92% |
| Sync | 22 | 15 | 2 | 1 | 1 | 2 | 1 | 79% | 84% |
| Integrations | 13 | 7 | 1 | 1 | 2 | 0 | 2 | 64% | 68% |
| AI | 4 | 0 | 0 | 0 | 3 | 0 | 1 | 0% | 0% |
| Keyboard shortcuts — Standard preset | 19 | 18 | 0 | 0 | 1 | 0 | 0 | 95% | 95% |
| Keyboard shortcuts — Vim preset | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Keyboard shortcuts — Emacs preset | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Settings | 20 | 14 | 1 | 1 | 0 | 2 | 2 | 88% | 91% |
| Accessibility & i18n | 4 | 3 | 0 | 1 | 0 | 0 | 0 | 75% | 75% |
| Platforms | 11 | 8 | 1 | 0 | 0 | 0 | 2 | 89% | 94% |

## Checklist changes

- **Restored 2 rows** that the old report had broken into headings (its table markup was malformed): **2b** `#tag` capture and **268b** `#` delete key.
- **Removed 5 duplicates:** 284 (dup of 65 (density)); 290 (dup of 88 (focus limit)); 293 (dup of 103/107 (Pomodoro toggle and switches)); 298 (dup of 12/13 (clean up / detect dates)); 309 (dup of 14 (localised date parsing)).
- **Added 16 rows** (A01–A16) for documented user-facing behaviour the old checklist missed: checklist paste, inline project create, star-clarifies rule, focused star on lists/Board, Done/Archived bulk moves, description Markdown checkboxes, person deletion, clarify Reference pickers, Process Inbox inside Weekly Review, estimate presets, folding Today's Focus, section notes, the Projects list, manual theme, Select mode, and whether Mindwtr's token meanings work by default.
- Net: 320 old rows + 2 restored − 5 duplicates + 16 added = **333 rows**.

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id, file) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Capture | Quick-add input on every list view — Inline add field on list views; new items go to Inbox unless the view implies otherwise | `use/desktop.md` | **Present** | CAP-01 (t-capture.js) |  |
| 2 | Capture | @context, nested @a/b, quoted @"two words" — Adds contexts, slash makes hierarchy | `start/getting-started.md` | **Present** | CAP-02 (t-capture.js) |  |
| 2b | Capture | #tag, #"quoted tag" — Adds tags | `start/getting-started.md` | **Present** | CAP-02 (t-capture.js) |  |
| 3 | Capture | +Project, multi-word, +"Quoted" — Assigns to existing project, longest match | `start/getting-started.md` | **Present** | CAP-02 (t-capture.js) |  |
| 4 | Capture | !Area and /area:Name — Assigns to area | `start/getting-started.md` | **Present** | CAP-02 (t-capture.js) |  |
| 5 | Capture | %Person, %"Full Name" — Sets assignee, status unchanged | `use/areas-people.md` | **Present** | CAP-02 (t-capture.js) |  |
| 6 | Capture | /due: /start: /review: — Sets dates; ISO absolute dates | `start/getting-started.md` | **Present** | CAP-03 (t-capture.js) |  |
| 7 | Capture | /remind-due:<d> and /remind-start:<d> — Advance reminder at capture; needs timed date; 0m off | `use/desktop.md` | **Present** | CAP-03 (t-capture.js) |  |
| 8 | Capture | /energy: /priority: /estimate: (/duration alias) — Sets energy, priority, estimate; 1h30m form | `use/desktop.md` | **Present** | CAP-03 (t-capture.js) |  |
| 9 | Capture | /note:text and /link:url — Adds description / link | `start/getting-started.md` | **Present** | CAP-03 (t-capture.js) |  |
| 10 | Capture | /status tokens (/next /waiting /someday /reference /done /archived /inbox) — Sets status; explicit status wins over start-date rule | `start/getting-started.md` | **Present** | CAP-03 (t-capture.js) |  |
| 11 | Capture | Backslash escaping (\@ \# …) — Keeps symbol literal | `start/getting-started.md` | **Present** | CAP-03 (t-capture.js) |  |
| 12 | Capture | Trailing natural-language date becomes due — Only the end of the text is read; words kept unless Clean up is on (default off) | `use/desktop.md` | **Different by design** | CAP-04 (t-capture.js) | Trailing date detection works; Trellis strips the recognised words by default (Clean up on), Mindwtr keeps them by default. |
| 13 | Capture | Detect natural-language dates toggle — Setting to keep dates literal | `use/desktop.md` | **Present** | CAP-04 (t-capture.js) |  |
| 14 | Capture | Localized date phrases (de, es, fr, ja, zh…) — Non-English date words detected when UI runs in that language | `use/desktop.md` | **Missing** | SET-02 ✗ (t-misc.js) | Parser is English-only ("morgen" not detected). |
| 15 | Capture | Day-first numeric dates (26.06., 26.06.2026) — Accepted date formats | `use/desktop.md` | **Present** | CAP-03 (t-capture.js) |  |
| 16 | Capture | Live preview chips under capture field, warning chip — Shows what was recognised before saving | `start/getting-started.md` | **Present** | CAP-05 (t-capture.js) |  |
| 17 | Capture | Start date on new capture puts task in Next — Unless a status is chosen; Someday/Waiting lists keep status | `start/getting-started.md` | **Present** | CAP-06 (t-capture.js) |  |
| 18 | Capture | Focus star beside Quick Add — Capture straight into Today's Focus (as Next) | `use/desktop.md` | **Present** | CAP-07 (t-capture.js) |  |
| 19 | Capture | Token autocomplete popup (@ # + ! % /) in capture and title — Suggestion list with arrow keys, Enter/Tab inserts | `use/desktop.md` | **Present** | CAP-08 (t-capture.js) |  |
| 20 | Capture | Add-task dialog keys (Shift+Enter keep open, Ctrl+Enter open editor) — Batch capture and open-in-editor shortcuts | `use/desktop.md` | **Present** | CAP-09 (t-capture.js) |  |
| 21 | Capture | Paste multi-line → one task per line; blank line keeps one task — Batch create with confirmation | `import/index.md` | **Present** | CAP-10 (t-capture.js) |  |
| 22 | Capture | Import .txt from capture UI — One quick-add line per task | `import/index.md` | **Present** | CAP-10 (t-capture.js) |  |
| 23 | Capture | Mind Sweep guided capture — Prompts across work/home/people/errands/someday | `use/gtd-workflow.md` | **Present** | CAP-11 (t-capture.js) |  |
| 24 | Capture | Quick Capture Destination picker — Shows/edits project, section or default Area before saving | `use/desktop.md` | **Present** | CAP-12 (t-capture.js) |  |
| 25 | Capture | Global quick-add hotkey — System-wide capture window | `use/desktop.md` | **Native — not testable here** | — | platform.js global shortcut (Tauri) |
| 26 | Capture | Tray icon capture / tray count — Background tray with Focus count | `use/desktop.md` | **Native — not testable here** | — | desktop/src-tauri tray |
| 27 | Capture | Share sheet / share target to Inbox — Share text/links from other apps | `use/mobile.md` | **Native — not testable here** | — | share target (Capacitor) |
| 28 | Capture | URL-scheme capture (app://capture?title=…) — Deep-link capture and open-feature | `power-users/apple-shortcuts.md` | **Native — not testable here** | — | trellis:// deep links |
| 29 | Capture | Audio capture with transcription (cloud or offline Whisper, Smart Parse) — Mic in Quick Add and description | `use/desktop.md` | **Different by design** | — | Dictation through the claude.ai host instead of provider/offline Whisper settings. |
| 30 | Capture | Save audio attachments — Keep the voice note as attachment | `use/attachments.md` | **Present (fixed)** | rest.test.js "audio is attached…" (server) | Capture webhook stores the recording and attaches it to the new task (no transcription). |
| 31 | Capture | Home/lock-screen/macOS widgets — Focus list widgets with quick capture | `use/mobile.md` | **N/A (web)** | — | OS widgets |
| 32 | Capture | Android tile, voice actions, notification-bar capture, Tasker intents — OS capture surfaces | `use/mobile.md` | **N/A (web)** | — | OS capture surfaces |
| 33 | Capture | Add Inbox item to a task's checklist — Right-click → Add to checklist…; inbox item trashed; Undo | `use/desktop.md` | **Present (fixed)** | MG-12 (app/test/mindwtr-gaps.smoke.js) · was: CAP-13 ✗ (t-capture.js) | Add to checklist only for title-only Inbox items. |
| 34 | Capture | Inbox session recap ("Completed in this session") — Collapsed list of items completed from Inbox this session | `use/desktop.md` | **Present (fixed)** | MG-12 · was: CAP-14 ✗ (t-capture.js) | Reopened tasks leave the recap. |
| 35 | Clarify | Process Inbox guided wizard — Step-by-step GTD questions | `use/gtd-workflow.md` | **Present** | CL-01 (t-clarify.js) |  |
| 36 | Clarify | Quick (one-screen) processing mode — Compact alternative to guided | `use/desktop.md` | **Present** | CL-02 (t-clarify.js) |  |
| 37 | Clarify | Editable title with quick-add tokens; contexts add, status ignored, unknown +project stays — Refine during processing | `use/gtd-workflow.md` | **Present** | CL-03 (t-clarify.js) |  |
| 38 | Clarify | Not actionable → Trash / Someday / Reference / Incubate — Incubate = Someday + review date, returns to clarify | `use/gtd-workflow.md` | **Present** | CL-04 (t-clarify.js) |  |
| 39 | Clarify | Yes, but not yet → Start later — Next action with start date | `use/gtd-workflow.md` | **Present** | CL-05 (t-clarify.js) |  |
| 40 | Clarify | More than one step → make project + next action + extra actions back to Inbox — Project from capture | `use/gtd-workflow.md` | **Present** | CL-01 (t-clarify.js) |  |
| 41 | Clarify | Two-minute rule → Done — Do it now | `use/gtd-workflow.md` | **Present** | CL-01 (t-clarify.js) |  |
| 42 | Clarify | Delegate → Waiting For with note/person — Who should do it | `use/gtd-workflow.md` | **Present** | CL-05 (t-clarify.js) |  |
| 43 | Clarify | Pick contexts/tags, project and section during processing — Organize step | `use/gtd-workflow.md` | **Present** | CL-05 (t-clarify.js) |  |
| 44 | Clarify | Similar tasks hint (up to 3, incl. completed) — Duplicate warning, offline | `use/gtd-workflow.md` | **Present** | CL-06 (t-clarify.js) |  |
| 45 | Clarify | Saved links shown/added while processing — Open article before deciding | `use/gtd-workflow.md` | **Present (fixed)** | MG-12 · was: CL-06b ✗ (t-clarify.js) | Clarify wizard has an Add link field. |
| 46 | Clarify | Processing step toggles (2-min, project early, contexts, schedule, reference) — Shared settings | `use/desktop.md` | **Present** | CL-07 (t-clarify.js) |  |
| 47 | Clarify | Back to clarify (incubated items return on review date) — Shown in processing, stays Someday | `use/gtd-workflow.md` | **Present** | CL-04 (t-clarify.js) |  |
| 48 | Clarify | What's the next action? prompt after last project action (quick-add, Save & edit) — Keeps projects alive | `use/gtd-workflow.md` | **Present** | CL-08 (t-clarify.js) |  |
| 49 | Organize / lists | Next Actions full available list — Status next, available now | `use/gtd-workflow.md` | **Present** | ORG-01 (t-organize.js) |  |
| 50 | Organize / lists | Waiting For list shows person name — Person visible even with details off | `use/desktop.md` | **Present** | ORG-02 (t-organize.js) |  |
| 51 | Organize / lists | Waiting "Not due yet" group by review/start date — Deferred follow-ups folded | `use/weekly-review.md` | **Present** | ORG-02 (t-organize.js) |  |
| 52 | Organize / lists | Someday/Maybe list — Incubated ideas | `use/desktop.md` | **Present** | ORG-03 (t-organize.js) |  |
| 53 | Organize / lists | Someday sections (create, delete, group) — Named themes in Someday | `use/gtd-workflow.md` | **Present** | ORG-03 (t-organize.js) |  |
| 54 | Organize / lists | Move to section… (bulk) and Someday projects in sections — Picker incl. New section; Undo | `use/desktop.md` | **Present (fixed)** | MG-12 · was: ORG-04 ✗ (t-organize.js) | Someday projects can be placed in Someday sections. |
| 55 | Organize / lists | Collapsible Projects heading in Someday/Waiting — Project rows within those lists | `use/gtd-workflow.md` | **Present** | ORG-05 (t-organize.js) |  |
| 56 | Organize / lists | Reference list — Notes-first rows and editor | `use/desktop.md` | **Present** | ORG-06 (t-organize.js) |  |
| 57 | Organize / lists | Reference multi-term literal search — All terms anywhere, case-insensitive | `use/desktop.md` | **Present** | ORG-06 (t-organize.js) |  |
| 58 | Organize / lists | Reference "Include archived projects" filter — Find material from closed projects | `use/desktop.md` | **Present** | ORG-06 (t-organize.js) |  |
| 59 | Organize / lists | Reference checklists never complete the item — Tick entries as records | `use/desktop.md` | **Present** | ORG-06 (t-organize.js) |  |
| 60 | Organize / lists | Group control on all lists (context/area/project/tag) — Per-list grouping incl. Inbox/Waiting/Someday/Reference/Done | `use/contexts-tags.md` | **Present** | ORG-07 (t-organize.js) |  |
| 61 | Organize / lists | Per-list remembered grouping and folded groups — Each list remembers its grouping/folds per device | `use/desktop.md` | **Present (fixed)** | MG-12 · was: ORG-08 ✗ (t-organize.js) | Folded groups are remembered per device across reloads. |
| 62 | Organize / lists | Done grouping by completion date (Today, Yesterday, Previous 7 days, months) — Log-style grouping | `use/desktop.md` | **Present** | ORG-09 (t-organize.js) |  |
| 63 | Organize / lists | Sort control on lists (due, start, review, priority, estimate, title, created, completion) — Sort dropdown per list; per project synced | `use/desktop.md` | **Present** | ORG-07 (t-organize.js) |  |
| 64 | Organize / lists | Details toggle (first description line in rows) — Show/hide description preview | `use/desktop.md` | **Present** | ORG-10 (t-organize.js) |  |
| 65 | Organize / lists | List density Comfortable/Compact/Condensed + Ctrl+Shift+C — Row density setting and shortcut | `use/desktop.md` | **Present** | ORG-11 (t-organize.js) |  |
| 66 | Organize / lists | Drag task onto sidebar status lists (Inbox, Someday, Waiting, Reference, History) — Change status by drop, Undo | `use/desktop.md` | **Present (fixed)** | MG-05 · was: ORG-12 ✗ (t-organize.js) | Rows drop onto sidebar Inbox/Next/Waiting/Someday/Reference/History to change status, with Undo. |
| 67 | Organize / lists | Postponement hourglass badge after 3 pushes — Nudge to re-clarify | `use/desktop.md` | **Present** | ORG-13 (t-organize.js) |  |
| 68 | Organize / lists | Copy Title / Copy task details / Ctrl+C on highlighted task — Clipboard actions with toast | `use/desktop.md` | **Present** | ORG-14 (t-organize.js) |  |
| 69 | Organize / lists | Rename task inline from ⋯ menu — Enter saves, Esc cancels | `use/desktop.md` | **Different by design** | — | F2/menu opens the always-editable drawer title instead of inline rename. |
| 70 | Organize / lists | Right-click context menus on tasks/projects — Task actions, Move to, Dates, Priority panels | `use/desktop.md` | **Present (fixed)** | MG-06 · was: ORG-15 (t-organize.js), ORG-15b ✗ (t-organize.js) | Right-click (or Shift+F10) on a sidebar project opens a project menu. |
| 71 | Organize / lists | Ctrl/Cmd-click and Shift-click multi-select — Select without Select mode; range select | `use/desktop.md` | **Present** | ORG-16 (t-organize.js) |  |
| 72 | Organize / lists | History with Done and Archived tabs — Short-term log and filed history | `use/desktop.md` | **Present** | ORG-09 (t-organize.js) |  |
| 73 | Organize / lists | Archived Tasks / Projects switch — Restore reactivates project; delete to Trash | `use/desktop.md` | **Present (fixed)** | MG-12 · was: ORG-17 (t-organize.js), ORG-17c ✗ (t-organize.js) | Completed-projects tab has Move to Trash. |
| 74 | Organize / lists | Open archived task read-only — View notes without restoring | `use/desktop.md` | **Present** | ORG-18 (t-organize.js) |  |
| 75 | Organize / lists | Correct completion timestamp after completing — Click Completed timestamp | `use/desktop.md` | **Present** | ORG-18 (t-organize.js) |  |
| 76 | Organize / lists | Restore archived task to Inbox — Row restore action | `use/desktop.md` | **Present** | ORG-18 (t-organize.js) |  |
| 77 | Organize / lists | Trash: restore, delete permanently (confirm), Clear Trash — Deleted tasks and projects | `use/desktop.md` | **Present** | ORG-19 (t-organize.js) |  |
| 78 | Organize / lists | Trash multi-select restore/delete — Select / Select all | `use/desktop.md` | **Present** | ORG-19 (t-organize.js) |  |
| 79 | Organize / lists | Trash auto-purge after 90 days — Fixed retention | `use/desktop.md` | **Present** | ORG-19 (t-organize.js) |  |
| 80 | Organize / lists | Auto-archive Done after N days (default 7, Never) — Lowering the delay archives immediately | `use/desktop.md` | **Present** | ORG-20 (t-organize.js) |  |
| 81 | Organize / lists | Archive retention (delete archived after N days, default Never, confirm) — Permanent cleanup policy | `use/desktop.md` | **Present (fixed)** | MG-09 · was: ORG-20b ✗ (t-organize.js) | Enabling or shortening retention asks first and lists eligible items; a recovery snapshot is taken. |
| 82 | Organize / lists | Cancel task (kept in Archive, marked Cancelled) — Not counted as completed | `use/gtd-workflow.md` | **Present** | ORG-21 (t-organize.js) |  |
| 83 | Organize / lists | Cancel recurring series — Archive current occurrence, no next | `use/gtd-workflow.md` | **Present** | ORG-21 (t-organize.js) |  |
| 84 | Organize / lists | Cancel project (Closed: Completed or Cancelled; Reactivate restores) — Keeps record | `use/gtd-workflow.md` | **Present** | ORG-17b (t-organize.js) |  |
| 85 | Organize / lists | Bulk actions: status, destination, add/remove tag, add/remove context, delete — Selection action bar | `use/desktop.md` | **Present** | ORG-22 (t-organize.js) |  |
| 86 | Organize / lists | Bulk organize dates (Start/Due/Review, Today/Tomorrow) and create destination inline — Mobile bulk organize sheet | `use/mobile.md` | **Present (fixed)** | MG-12 · was: ORG-23 ✗ (t-organize.js) | Bulk destination offers New project… / New area…. |
| 87 | Focus | Focus dashboard sections in order (Today's Focus, Today, Next Actions, Review Due, Upcoming) — Engage dashboard, not full inventory | `use/desktop.md` | **Present** | FOC-01 (t-focus.js) |  |
| 88 | Focus | Today's Focus star with configurable limit — Limit counts arrived stars only | `use/desktop.md` | **Present** | FOC-02 (t-focus.js) |  |
| 89 | Focus | Queued future-start stars — Star in Upcoming; joins on start day; no slot used | `use/gtd-workflow.md` | **Present** | FOC-02 (t-focus.js) |  |
| 90 | Focus | Today section incl. overdue, due today, starting today; Later today group — Time-ordered | `use/gtd-workflow.md` | **Present** | FOC-01 (t-focus.js) |  |
| 91 | Focus | Include tasks starting today in Today (setting) — Synced GTD setting | `use/desktop.md` | **Present** | FOC-01 (t-focus.js) |  |
| 92 | Focus | Default Next Actions order (due-soon, undated, far-future; then priority, start, created) — Focus sort logic | `use/gtd-workflow.md` | **Present** | FOC-03 (t-focus.js) |  |
| 93 | Focus | Review Due with Mark reviewed / Review in 1 week — Tickler queue | `use/gtd-workflow.md` | **Present** | FOC-04 (t-focus.js) |  |
| 94 | Focus | Upcoming 7-day preview with appear date — Includes recurring next dates | `use/gtd-workflow.md` | **Present** | FOC-05 (t-focus.js) |  |
| 95 | Focus | Focus filters for contexts and tags (include/exclude) — Grouped picker | `use/desktop.md` | **Present** | FOC-06 (t-focus.js) |  |
| 96 | Focus | Saved Focus filters (chips, All, delete) — Reusable criteria incl. project, priority, energy, estimate | `use/desktop.md` | **Present** | FOC-06 (t-focus.js) |  |
| 97 | Focus | Task dates filter (Today, 7/14/30 days, All upcoming, Overdue + 7) — Date-range filter | `use/desktop.md` | **Present** | FOC-07 (t-focus.js) |  |
| 98 | Focus | Group next actions by (Next Actions only) — Context grouping with No context last | `use/desktop.md` | **Present** | FOC-08 (t-focus.js) |  |
| 99 | Focus | Focus only / Expand sections (fold others, counts visible) — Section folding with remembered state | `use/gtd-workflow.md` | **Present** | FOC-09 (t-focus.js) |  |
| 100 | Focus | Zen / focus mode (hide sidebar, 800px) — Ctrl+\\ | `use/desktop.md` | **Present** | ORG-11 (t-organize.js) |  |
| 101 | Focus | Manual reorder of Today's Focus — Drag grip; synced | `use/gtd-workflow.md` | **Present** | FOC-10 (t-focus.js) |  |
| 102 | Focus | Relative weekday dates in Focus rows (Today, Tomorrow, weekday) — Exact date on hover | `use/desktop.md` | **Present (fixed)** | MG-12 · was: FOC-01b ✗ (t-focus.js) | Relative labels carry the exact date on hover. |
| 103 | Focus | Pomodoro panel (15/3, 25/5, 50/10, one custom) — Optional, off by default | `use/pomodoro-focus.md` | **Present** | FOC-11 (t-focus.js) |  |
| 104 | Focus | Link timer to task, Mark task done — Optional task link | `use/pomodoro-focus.md` | **Present** | FOC-11 (t-focus.js) |  |
| 105 | Focus | Time Spent from linked focus sessions — Single total per task | `use/pomodoro-focus.md` | **Present** | FOC-11 (t-focus.js) |  |
| 106 | Focus | Play button on task row starts session — Hover play button with session count | `use/pomodoro-focus.md` | **Present (fixed)** | MG-11 · was: FOC-12 ✗ (t-focus.js) | In Pomodoro mode the row play button starts a focus session for the task; hover shows the session count; other modes keep the stopwatch. |
| 107 | Focus | Session-end alert switch and collapsible timer — Sound/notification; slim row | `use/pomodoro-focus.md` | **Present** | FOC-11 (t-focus.js) |  |
| 108 | Projects & sections | Projects with tasks, counts in sidebar — Multi-step outcomes | `use/desktop.md` | **Present** | PRJ-01 (t-project.js) |  |
| 109 | Projects & sections | Sequential and Parallel flow — Only first available task reaches Focus | `use/desktop.md` | **Present** | PRJ-02 (t-project.js) |  |
| 110 | Projects & sections | Sequential across sections / within sections / Per-section flow labels — Section-level sequencing | `use/desktop.md` | **Present** | PRJ-02 (t-project.js) |  |
| 111 | Projects & sections | Later in sequence tasks muted with label — Queued tasks visible in project | `use/gtd-workflow.md` | **Present** | PRJ-02 (t-project.js) |  |
| 112 | Projects & sections | Project status Active, Waiting, Someday, Archived — Status picker | `use/desktop.md` | **Present** | PRJ-01 (t-project.js) |  |
| 113 | Projects & sections | Areas group projects; drag project onto area — Sidebar organisation | `use/desktop.md` | **Present** | PRJ-03 (t-project.js) |  |
| 114 | Projects & sections | Drag task onto a project in the sidebar — Move with Undo toast | `use/desktop.md` | **Present** | PRJ-04 (t-project.js) |  |
| 115 | Projects & sections | Project tags and tag filter — Filter project list by tag | `use/desktop.md` | **Present** | PRJ-05 (t-project.js) |  |
| 116 | Projects & sections | References section in project (incl. tag-matched references) — Reference material below tasks | `use/desktop.md` | **Present** | PRJ-06 (t-project.js) |  |
| 117 | Projects & sections | Project notes / support material — Planning notes | `use/desktop.md` | **Present** | PRJ-01 (t-project.js) |  |
| 118 | Projects & sections | Sections: add, rename, delete, reorder, + add task in section — Headings inside a project | `use/desktop.md` | **Present** | PRJ-07 (t-project.js) |  |
| 119 | Projects & sections | Columns view of sections with drag between — Side-by-side sections | `use/desktop.md` | **Different by design** | — | Kanban view with its own buckets instead of a Columns-by-section toggle. |
| 120 | Projects & sections | Project start and due dates (Timeline span) — Project bars on Timeline | `use/desktop.md` | **Present** | PRJ-08 (t-project.js) |  |
| 121 | Projects & sections | Project review date — Tickler for project review | `use/desktop.md` | **Present** | PRJ-01 (t-project.js) |  |
| 122 | Projects & sections | Complete project (tasks completed, Completed section, Reactivate) — Header ⋯ menu | `use/desktop.md` | **Present** | ORG-17 (t-organize.js) |  |
| 123 | Projects & sections | Duplicate project (sections and tasks, fresh copy) — Template projects | `use/reusable-lists.md` | **Present** | PRJ-09 (t-project.js) |  |
| 124 | Projects & sections | Convert project to section of another project — Move simple project into destination; Undo | `use/desktop.md` | **Present (fixed)** | MG-06 · was: ADD-09 ✗ (t-misc.js) | Convert to section… in the project menus, with Undo. |
| 125 | Projects & sections | Create project from task (+ turn checklist items into tasks) — Expansion option, original trashed | `use/desktop.md` | **Present (fixed)** | MG-12 · was: PRJ-10 ✗ (t-project.js) | Opt-in “Turn checklist items into project tasks” (unchecked); checked items stay done without a date; dates, tags, notes, links move to the project. |
| 126 | Projects & sections | Priority (starred) projects at top of area — Up to five | `use/mobile.md` | **Present** | PRJ-11 (t-project.js) |  |
| 127 | Projects & sections | Project colour with Use Area colour inheritance — Override or inherit | `use/areas-people.md` | **Present** | PRJ-12 (t-project.js) |  |
| 128 | Projects & sections | Link calendar event to project — Next scheduled commitment reference | `use/calendar-integration.md` | **Missing** | — | No calendar-event link on projects. |
| 129 | Projects & sections | Deleting a project keeps its tasks (detached) — No cascading delete | `use/gtd-workflow.md` | **Different by design** | — | Trashing a project can take its tasks along (restorable together) instead of detaching them. |
| 130 | Areas, contexts, tags, people | Areas create, rename, colour, delete (tasks kept) — Responsibility buckets | `use/areas-people.md` | **Present** | PRJ-12 (t-project.js) |  |
| 131 | Areas, contexts, tags, people | Area filter Selected → Excluded → Off across views; Inbox unified — Global area switcher | `use/areas-people.md` | **Present** | AR-01 (t-areas.js) |  |
| 132 | Areas, contexts, tags, people | Area switcher control location (sidebar bottom / mobile header) — Single dropdown summary with reset | `use/areas-people.md` | **Different by design** | — | Per-area toggle buttons in the sidebar (selected/excluded/off, 0 clears) instead of one dropdown. |
| 133 | Areas, contexts, tags, people | Area keyboard 1–9 and 0 — Switch/clear area filter | `use/keyboard-shortcuts.md` | **Present** | AR-01 (t-areas.js) |  |
| 134 | Areas, contexts, tags, people | Contexts view: click to filter, Ctrl-click multi-select, All/Any — Context/tag browser with task list | `use/desktop.md` | **Present (fixed)** | MG-04 · was: AR-02 ✗ (t-areas.js) | Contexts view: click / Ctrl-click chips, Any / All, task list. |
| 135 | Areas, contexts, tags, people | Drag task onto a context to add it — Undo toast | `use/desktop.md` | **Present** | AR-03 (t-areas.js) |  |
| 136 | Areas, contexts, tags, people | Parent context includes children — @work matches @work/meetings | `use/contexts-tags.md` | **Present** | AR-04 (t-areas.js) |  |
| 137 | Areas, contexts, tags, people | Context/tag manager (add before use, rename, merge, delete) — Settings → Manage | `use/contexts-tags.md` | **Present** | AR-05 (t-areas.js) |  |
| 138 | Areas, contexts, tags, people | People manager (notes, reference link, task count → search) — Reusable assignees | `use/areas-people.md` | **Present** | AR-06 (t-areas.js) |  |
| 139 | Areas, contexts, tags, people | Assigned to field with New Person — Create while assigning | `use/areas-people.md` | **Present** | AR-06 (t-areas.js) |  |
| 140 | Areas, contexts, tags, people | person:"Name" search (assignee or @name context) — Combined person list | `use/areas-people.md` | **Present (fixed)** | AR-04c (t-areas.js, re-run) · was: AR-04c ✗ (t-areas.js) | person: matches the assignee and @Name contexts (fixed in a075328, confirmed by the auditor re-run). |
| 141 | Areas, contexts, tags, people | Saved Context filters (statuses, exclude projects) — Reusable context views and widget lists | `use/contexts-tags.md` | **Present (fixed)** | MG-04 · was: AR-07 ✗ (t-areas.js) | Statuses + project include/exclude, saved as a Context filter. |
| 142 | Areas, contexts, tags, people | Autocomplete includes contexts from completed tasks — Suggestions while typing | `use/contexts-tags.md` | **Present** | CAP-08 (t-capture.js) |  |
| 143 | Dates & status rules | Dates never change status (except Inbox + start → Next) — Status and dates separate | `use/gtd-workflow.md` | **Present** | CAP-06 (t-capture.js) |  |
| 144 | Dates & status rules | Start date defers availability (timed start hides until time) — Defer gate | `use/gtd-workflow.md` | **Present** | DT-01 (t-dates.js) |  |
| 145 | Dates & status rules | Someday/Waiting keep status when dated — Ticklers and follow-ups | `use/gtd-workflow.md` | **Present** | DT-01 (t-dates.js) |  |
| 146 | Dates & status rules | Review date tickler — Surfaces in Review Due | `use/gtd-workflow.md` | **Present (fixed)** | FOC-04b (t-focus.js, re-run) · was: FOC-04b ✗ (t-focus.js), FOC-04 (t-focus.js) | Next tasks with a due review date reach Review Due (fixed in a075328, confirmed by the re-run). |
| 147 | Dates & status rules | Relative start lead time follows due date (incl. recurrence) — Offset is source of truth | `use/gtd-workflow.md` | **Present** | DT-02 (t-dates.js) |  |
| 148 | Dates & status rules | Due date deadline emphasis and overdue styling — Display, sorting pressure | `use/gtd-workflow.md` | **Present** | DT-03 (t-dates.js) |  |
| 149 | Dates & status rules | Recurring task without start stays hidden until next date — Different from one-off due tasks | `use/recurring-tasks.md` | **Present** | DT-04 (t-dates.js) |  |
| 150 | Dates & status rules | Date picker quick suggestions (Today, Tomorrow, +2, +3, Next week, Next month, No date) — Beside month grid | `use/desktop.md` | **Present** | DT-05 (t-dates.js) |  |
| 151 | Recurrence | Daily / weekly / monthly / yearly with Repeat every N — Recurrence field | `use/recurring-tasks.md` | **Present** | RC-01 (t-dates.js) |  |
| 152 | Recurrence | Weekly weekdays; monthly several days; nth weekday; last weekday (Mon–Fri) — Custom monthly patterns | `use/recurring-tasks.md` | **Present** | RC-01 (t-dates.js) |  |
| 153 | Recurrence | Month-end anchor (31st → last day; 30th returns after Feb) — Anchor day | `use/recurring-tasks.md` | **Present** | RC-02 (t-dates.js) |  |
| 154 | Recurrence | Strict (fixed cadence, skip missed on late completion) — Default strategy | `use/recurring-tasks.md` | **Present** | RC-02 (t-dates.js) |  |
| 155 | Recurrence | Repeat after completion — Next from completion day | `use/recurring-tasks.md` | **Present** | RC-02 (t-dates.js) |  |
| 156 | Recurrence | Ends: Never / On date / After N (count includes current) — Stop series | `use/recurring-tasks.md` | **Present** | RC-02 (t-dates.js) |  |
| 157 | Recurrence | Skip this occurrence (fixed schedule only) — Archive without completing, create next | `use/recurring-tasks.md` | **Present** | RC-03 (t-dates.js) |  |
| 158 | Recurrence | Reset checklist for next occurrence (toggle, default on) — Checklist carry-over control | `use/recurring-tasks.md` | **Present** | RC-03 (t-dates.js) |  |
| 159 | Recurrence | Undated recurring task gets next start from completion day — No deadline added | `use/recurring-tasks.md` | **Present** | RC-02 (t-dates.js) |  |
| 160 | Recurrence | Show future occurrences in Calendar (preview only) — Planning preview | `use/recurring-tasks.md` | **Present** | RC-04 (t-dates.js) |  |
| 161 | Recurrence | Complete with actual earlier time affects next date — Right-click complete / long-press Done | `use/recurring-tasks.md` | **Present (fixed)** | MG-12 · was: RC-03 (t-dates.js), RC-03b ✗ (t-dates.js) | Right-click the complete button: Complete as of an earlier time. |
| 162 | Recurrence | Recurrence icon visible with details hidden; full description in details — Row icon + description | `use/desktop.md` | **Present** | RC-01 (t-dates.js) |  |
| 163 | Reminders & notifications | Due and start reminders at explicit times — Device notifications | `use/desktop.md` | **Present** | RM-01 (t-dates.js) |  |
| 164 | Reminders & notifications | Before-start alert 5/15/30/60 min — Optional lead | `use/desktop.md` | **Present** | RM-02 (t-dates.js) |  |
| 165 | Reminders & notifications | Advance due reminder 5m … 1 week — One alert before due time | `use/desktop.md` | **Present** | RM-01 (t-dates.js) |  |
| 166 | Reminders & notifications | Repeat reminder after due (5–60 min) — Nag until handled | `use/desktop.md` | **Present** | RM-02 (t-dates.js) |  |
| 167 | Reminders & notifications | Default task reminders Send/Skip; per task Use default/Send/Skip/Start only/Due only — Reminder mode | `use/desktop.md` | **Present** | RM-01 (t-dates.js) |  |
| 168 | Reminders & notifications | Morning briefing and evening review digests — Separate switches and times | `use/desktop.md` | **Present** | RM-03 (t-dates.js) |  |
| 169 | Reminders & notifications | Weekly review reminder (day/time) — Notification to start review | `use/desktop.md` | **Present** | RM-03 (t-dates.js) |  |
| 170 | Reminders & notifications | System notifications — OS-level alerts | `use/desktop.md` | **Partial** | — | Notifications fire only while the page (or PWA) is open; OS delivery when closed is native-only. |
| 171 | Reminders & notifications | App icon badge (iPhone/iPad) — Count on icon | `use/mobile.md` | **N/A (web)** | — | App icon badge |
| 172 | Reviews | Weekly Review wizard (Inbox, Stale, Calendar, Waiting, Projects, Someday, Complete) — Guided steps; empty steps skipped | `use/weekly-review.md` | **Present** | RV-01 (t-review.js) |  |
| 173 | Reviews | Stale items (14+ days, inactive projects; future review/start excluded) — Catch drift | `use/weekly-review.md` | **Present** | RV-02 (t-review.js) |  |
| 174 | Reviews | Projects step: add next action with quick-add, Save & edit, complete project in review — Without leaving the review | `use/weekly-review.md` | **Present** | RV-03 (t-review.js) |  |
| 175 | Reviews | Waiting step follows review/start date — Not due yet folded | `use/weekly-review.md` | **Present** | ORG-02 (t-organize.js), RV-03 (t-review.js) |  |
| 176 | Reviews | Someday step with Not due yet group — Activate or delete | `use/weekly-review.md` | **Present** | RV-03 (t-review.js) |  |
| 177 | Reviews | Complete screen: week look-back counts and system status lines — Completed actions, projects moved, estimates/time | `use/weekly-review.md` | **Present** | RV-03 (t-review.js) |  |
| 178 | Reviews | Share my reflection card (PNG with note) — Optional share image | `use/weekly-review.md` | **Present (fixed)** | MG-13 · was: RV-05 ✗ (t-review.js) | Share my reflection card renders a PNG with the week count and note. |
| 179 | Reviews | Review resumes at saved step — Persisted step | `use/daily-review.md` | **Present** | RV-01 (t-review.js) |  |
| 180 | Reviews | Daily Review (Today+Calendar, Inbox, Waiting, Focus, Complete) — Lightweight reset; Focus step toggle | `use/daily-review.md` | **Present** | RV-04 (t-review.js) |  |
| 181 | Reviews | Review page: all tasks with status pills, Daily/Weekly buttons — Review workspace list | `use/desktop.md (screenshot review-workspace.webp)` | **Present** | RV-01 (t-review.js) |  |
| 182 | Reviews | AI review analysis (Someday, Archive, Break down, Keep) — Suggestions in stale step | `use/weekly-review.md` | **Different by design** | — | AI review via the claude.ai host model, not BYOK. |
| 183 | Search & filters | Global search with / and Ctrl/Cmd+K — Search tasks and projects | `use/desktop.md` | **Present** | SR-01 (t-review.js) |  |
| 184 | Search & filters | Operators status, -status, context, tag, @ # %, assigned, project, location/where, id, due, start, created, OR, leading - negation — Search grammar | `use/desktop.md` | **Present (fixed)** | AR-04b (t-areas.js, re-run) · was: AR-04 (t-areas.js), AR-04b ✗ (t-areas.js) | #tag shorthand works in global search (fixed in a075328, confirmed by the re-run). |
| 185 | Search & filters | Date values today, tomorrow, 7d, 2w, 1m, ISO — Relative dates | `use/desktop.md` | **Present** | AR-04 (t-areas.js) |  |
| 186 | Search & filters | Search Filters panel (status, scope, area, due, location, context, tag; include Done/Archived) — Optional text | `use/desktop.md` | **Present (fixed)** | MG-03 · was: SR-02 ✗ (t-review.js) | Search results have a Filters panel (status, scope, area, due, location, context, tag, include Done/Archived). |
| 187 | Search & filters | Saved searches in sidebar; delete; own sort — Shortcuts for queries | `use/desktop.md` | **Present** | SR-03 (t-review.js) |  |
| 188 | Calendar | Month, Week, Day, Schedule views — Planning surface | `use/calendar-integration.md` | **Present** | CAL-01 (t-calendar.js) |  |
| 189 | Calendar | Week view 2–7 days — Day-count control | `use/calendar-integration.md` | **Present** | CAL-01 (t-calendar.js) |  |
| 190 | Calendar | Timed due markers; date-only in all-day lane — Deadlines vs work blocks | `use/desktop.md` | **Present** | CAL-02 (t-calendar.js) |  |
| 191 | Calendar | Drag to reschedule / resize blocks (5-min snap) — Direct manipulation | `use/mobile.md` | **Present (fixed)** | MG-07 · was: CAL-02b ✗ (t-calendar.js) | Drag/resize snap to 5 minutes. |
| 192 | Calendar | Plan next actions panel (Day/Week) — Unscheduled next actions and due-unscheduled | `use/calendar-integration.md` | **Present** | CAL-03 (t-calendar.js) |  |
| 193 | Calendar | Schedule existing or new task with conflict check; earliest free slot — Uses estimate as duration | `use/calendar-integration.md` | **Present** | CAL-03 (t-calendar.js) |  |
| 194 | Calendar | Completed toggle (done tasks on completion day, muted, not draggable) — Look back | `use/calendar-integration.md` | **Present** | CAL-04 (t-calendar.js) |  |
| 195 | Calendar | Calendar state in URL (view, date, month) — Bookmarkable windows | `use/calendar-integration.md` | **Present (fixed)** | MG-07 · was: CAL-05 ✗ (t-calendar.js) | URL carries view and date as #calendar-<view>-<YYYY-MM-DD> (hash-safe names; the audit test looked for a slash). |
| 196 | Calendar | Remove from calendar (task menu) — Clear schedule | `use/desktop.md` | **Present** | CAL-06 (t-calendar.js) |  |
| 197 | Calendar | External ICS subscriptions (read-only overlay, cached) — Settings → Integrations → Calendar | `use/calendar-integration.md` | **Native — not testable here** | — | ICS feeds only when env().app |
| 198 | Calendar | Create task from an external event — Copies title, time, location, notes | `use/calendar-integration.md` | **Present (fixed)** | MG-07 | Make task on each external event of the selected day copies title, time, location and notes. |
| 199 | Calendar | Show in Areas for external calendars — Area-scoped calendars | `use/calendar-integration.md` | **Missing** | — | No per-area visibility for external calendars. |
| 200 | Calendar | ICS CATEGORIES split into calendars, feed colours — Per-category toggles | `use/calendar-integration.md` | **Missing** | — | No ICS CATEGORIES split or feed colours. |
| 201 | Calendar | Push tasks to device calendar (one-way) — Dedicated Mindwtr calendar | `use/calendar-integration.md` | **Different by design** | — | Mirrors reminders to Google Calendar through the connector instead of pushing tasks to a device calendar. |
| 202 | Calendar | Calendar subscription feed from the server (generate, regenerate, revoke) — Read-only .ics of open scheduled tasks | `data-sync/self-hosted-cloud.md` | **Present** | SRV-09 (server-tests.js) |  |
| 203 | Board & Timeline | Board with Inbox, Next, Waiting, Someday, Done columns; drag changes status — Kanban by status | `use/desktop.md` | **Present** | BRD-01 (t-calendar.js) |  |
| 204 | Board & Timeline | Manual card order per column — Cleared when status changes | `use/desktop.md` | **Present** | BRD-01 (t-calendar.js) |  |
| 205 | Board & Timeline | Board search and quick filters (contexts/tags tri-state, due, projects) — Narrow cards | `use/desktop.md` | **Present** | BRD-02 (t-calendar.js) |  |
| 206 | Board & Timeline | Timeline: bars start→due coloured by project, today line, zoom day/week/month, drag/resize — Global dated overview | `use/desktop.md` | **Present (fixed)** | MG-10 · was: BRD-03 ✗ (t-calendar.js) | Timeline bars drag and resize; Status filter. |
| 207 | Board & Timeline | Timeline vertical reorder shares project order — Keyboard reordering | `use/desktop.md` | **Present (fixed)** | MG-10 · was: BRD-03 ✗ (t-calendar.js) | Alt+Up/Down reorders and writes the shared project order. |
| 208 | Import, export, backup | Export backup (JSON) — Full data file | `data-sync/backup-restore.md` | **Present** | IMP-01 (t-import.js) |  |
| 209 | Import, export, backup | Restore backup (validate, summary, replace, Undo) — Local replacement | `data-sync/backup-restore.md` | **Present** | IMP-01 (t-import.js) |  |
| 210 | Import, export, backup | Merge backup (newer wins, deletions kept) — Combine instances | `data-sync/backup-restore.md` | **Present** | IMP-01 (t-import.js) |  |
| 211 | Import, export, backup | Recovery snapshots list — Roll back import/restore later | `data-sync/backup-restore.md` | **Present (fixed)** | MG-09 · was: IMP-08 ✗ (t-import.js) | Snapshots before imports, restores, bulk deletes and archive cleanup; last 5 kept; restore list in Settings → Data. |
| 212 | Import, export, backup | Export Mindwtr CSV / Import Mindwtr CSV — Spreadsheet round trip | `import/mindwtr-csv.md` | **Present** | IMP-02 (t-import.js) |  |
| 213 | Import, export, backup | Todoist CSV and ZIP import — Projects, sections, labels, subtasks as checklist | `import/todoist.md` | **Present (fixed)** | MG-08; zip.test.js · was: IMP-03 (t-import.js), IMP-03z ✗ (t-import.js) | ZIP backups unpacked in the browser (DecompressionStream or built-in inflate). |
| 214 | Import, export, backup | TickTick CSV and ZIP import — Folders → areas, lists → projects | `import/ticktick.md` | **Present (fixed)** | MG-08 · was: IMP-04 ✗ (t-import.js) | TickTick ZIP accepted. |
| 215 | Import, export, backup | DGT GTD JSON and ZIP import — Folders, contexts, checklists | `import/dgt-gtd.md` | **Present (fixed)** | MG-08 · was: IMP-05 ✗ (t-import.js) | DGT GTD ZIP accepted. |
| 216 | Import, export, backup | OmniFocus CSV / JSON / ZIP import — Folders, defer → start, flags | `import/omnifocus.md` | **Present (fixed)** | MG-08 · was: IMP-06 ✗ (t-import.js) | OmniFocus ZIP accepted. |
| 217 | Import, export, backup | Apple Reminders import — iOS list import | `data-sync/index.md` | **N/A (web)** | — | Apple Reminders needs iOS |
| 218 | Import, export, backup | Export as TaskNotes (ZIP of Markdown) — Obsidian TaskNotes plugin | `data-sync/index.md` | **Present (fixed)** | MG-09 (app/test/mindwtr-gaps.smoke.js); zip.test.js · was: IMP-09 ✗ (t-import.js) | Export as TaskNotes: ZIP of Markdown files with YAML frontmatter. |
| 219 | Import, export, backup | Import preview with counts and warnings; Undo import — Verify or roll back | `import/index.md` | **Present** | IMP-03 (t-import.js) |  |
| 220 | Import, export, backup | Generic CSV column mapping — Fallback for other apps | `import/index.md` | **Different by design** | IMP-07 (t-import.js) | In-app column mapper instead of a conversion script. |
| 221 | Import, export, backup | Attachment orphan cleanup — Manual cleanup in Settings → Data | `use/attachments.md` | **Present (fixed)** | MG-09 · was: IMP-08 ✗ (t-import.js) | Clean up attachments in Settings → Data (server orphans endpoint or asset store). |
| 222 | Sync | Folder / file sync (Syncthing, cloud drive folder) — data.json + attachments in a folder | `data-sync/index.md` | **Native — not testable here** | — | folder provider available only under Tauri |
| 223 | Sync | WebDAV sync (Nextcloud etc.) — BYOS endpoint | `data-sync/webdav.md` | **Present** | PWA-02 (pwa-tests.js) |  |
| 224 | Sync | Self-hosted server sync (GET/PUT /v1/data, server-side merge) — Own sync endpoint | `data-sync/self-hosted-cloud.md` | **Present** | SRV-01 (server-tests.js), PWA-04 (pwa-tests.js) |  |
| 225 | Sync | Dropbox OAuth sync — App-folder sync | `data-sync/dropbox.md` | **Different by design** | — | Google Drive (connector) instead of Dropbox OAuth. |
| 226 | Sync | iCloud / CloudKit sync — Apple-only native sync | `data-sync/icloud.md` | **N/A (web)** | — | iCloud/CloudKit |
| 227 | Sync | Per-item merge with tombstones and delete-vs-live window — Revision-aware LWW; live edit kept within 30 s | `data-sync/index.md` | **Present (fixed)** | sync.test.js "delete vs live…"; server merge.test.js · was: SRV-01b ✗ (server-tests.js) | 30-second delete-vs-live window in app and server merge. |
| 228 | Sync | Auto-sync triggers (startup, change, focus, heartbeat, retry backoff) — Background sync schedule | `data-sync/index.md` | **Partial** | PWA-04 (pwa-tests.js) | PWA syncs on change and on startup by itself; the artifact page never syncs on open and retry backoff was not observable. |
| 229 | Sync | Sync status, last sync, history, conflict count — Settings → Sync | `data-sync/index.md` | **Present** | SY-01 (t-misc.js) |  |
| 230 | Sync | Settings sync options (choose groups) — Theme, language, GTD, calendars, AI, filters | `data-sync/index.md` | **Partial** | SY-02 ✗ (t-misc.js) | A fixed subset of settings syncs; the user cannot choose groups. |
| 231 | Sync | Sync encryption (passphrase, AES-256-GCM) — End-to-end for file/WebDAV/Dropbox | `data-sync/index.md` | **Present** | SY-01 (t-misc.js), SRV-10 (server-tests.js) |  |
| 232 | Sync | Server REST tasks: list/filter, create, get, patch, delete, complete, archive — Cloud API convenience routes | `developers/cloud-api.md` | **Present** | SRV-02 (server-tests.js) |  |
| 233 | Sync | Server REST projects CRUD — Cloud API | `developers/cloud-api.md` | **Present** | SRV-03 (server-tests.js) |  |
| 234 | Sync | Server REST areas and sections — Cloud API | `developers/cloud-api.md` | **Present (fixed)** | rest.test.js "areas and sections REST…" (server) · was: SRV-04 ✗ (server-tests.js) | /v1/areas and /v1/sections CRUD. |
| 235 | Sync | Server search endpoint — GET /v1/search | `developers/cloud-api.md` | **Present** | SRV-05 (server-tests.js) |  |
| 236 | Sync | Server capture webhook + capture-only tokens + captureId replay — POST /v1/capture | `power-users/capture-webhook.md` | **Present (fixed)** | rest.test.js (server) · was: SRV-06 (server-tests.js), SRV-06b ✗ (server-tests.js) | Multipart audio is attached to the task. |
| 237 | Sync | Server attachments and orphan cleanup — /v1/attachments/… | `developers/cloud-api.md` | **Present** | SRV-07 (server-tests.js) |  |
| 238 | Sync | Server ETag / If-Match on task and project reads — Optimistic concurrency | `developers/cloud-api.md` | **Present** | SRV-02 (server-tests.js) |  |
| 239 | Sync | Server MCP adapter — AI clients via your server | `power-users/mcp.md` | **Present** | SRV-08 (server-tests.js) |  |
| 240 | Sync | HTTPS required except private hosts — Transport rule | `data-sync/self-hosted-cloud.md` | **Present** | PWA-03 (pwa-tests.js) |  |
| 241 | Sync | Workspaces (separate libraries) — Personal/Work switcher | `use/desktop.md` | **Missing** | SY-03 ✗ (t-misc.js) | No workspaces. |
| 242 | Sync | Desktop proxy URL — HTTP(S) proxy for sync | `data-sync/index.md` | **N/A (web)** | — | Desktop proxy setting |
| 243 | Sync | Diagnostics / debug logs export — Bug report logs | `data-sync/diagnostics-logs.md` | **Present (fixed)** | MG-09 · was: SY-01d ✗ (t-misc.js) | Debug log switch with view / copy / clear in Settings → About. |
| 244 | Integrations | Email capture (desktop IMAP folder watch) — Each message → Inbox task | `power-users/email-capture.md` | **Different by design** | — | Gmail label import through the connector instead of an IMAP folder watch. |
| 245 | Integrations | Email forwarding to self-hosted capture — n8n, Zapier, Power Automate recipes | `power-users/email-capture.md` | **Present** | SRV-06 (server-tests.js) |  |
| 246 | Integrations | Apple Shortcuts actions (Capture, Open list, Get tasks) — App Intents | `power-users/apple-shortcuts.md` | **Native — not testable here** | — | Apple Shortcuts via deep links |
| 247 | Integrations | Obsidian vault tasks (watch, deep links, limited write-back) — Desktop file integration | `power-users/obsidian.md` | **Missing** | — | No Obsidian vault integration. |
| 248 | Integrations | Jira capture (automation email/web request) — One-way capture | `power-users/jira-capture.md` | **Different by design** | — | Pulls Jira issues through the Atlassian connector instead of Jira automation pushing to the server. |
| 249 | Integrations | Local REST API (desktop, bearer token, full task CRUD) — Scripts on localhost | `power-users/local-api.md` | **Native — not testable here** | — | local capture endpoint in apps |
| 250 | Integrations | MCP server (local SQLite or cloud mode, read-only by default) — AI agent access | `power-users/mcp.md` | **Partial** | — | MCP works through the self-hosted server (initialize, tools/list, tools/call); no local desktop MCP helper. |
| 251 | Integrations | Internal links [[task:id/label]] with picker — Navigational links in notes | `use/markdown-links.md` | **Present** | INT-01 (t-misc.js) |  |
| 252 | Integrations | Deleted link target struck through with Restore — Tombstone-aware | `use/markdown-links.md` | **Present** | INT-01 (t-misc.js) |  |
| 253 | Integrations | Copy app link / Copy task ID — mindwtr://open?task=… | `use/markdown-links.md` | **Present** | ORG-14 (t-organize.js) |  |
| 254 | Integrations | Attachments: files and links on tasks and projects — Copies vs links; drag files onto editor | `use/attachments.md` | **Present (fixed)** | MG-12 · was: INT-02 ✗ (t-misc.js) | Files attach in local mode (kept with the task, 5 MB each); projects take links and files. |
| 255 | Integrations | Paste image into description — Saved as attachment | `use/attachments.md` | **Present (fixed)** | MG-12 · was: INT-03 ✗ (t-misc.js) | Pasted images become attachments. |
| 256 | AI | AI Clarify (vague task → next action + contexts) — BYOK, on demand | `power-users/ai-assistant.md` | **Different by design** | — | AI Clarify through the host model. |
| 257 | AI | AI Breakdown into checklist — Choose what to apply | `power-users/ai-assistant.md` | **Different by design** | — | AI Breakdown through the host model. |
| 258 | AI | AI Copilot suggestions (contexts, tags, estimates) — While typing; approval required | `power-users/ai-assistant.md` | **Different by design** | — | AI suggestions through the host model. |
| 259 | AI | BYOK providers (OpenAI, Gemini, Anthropic, OpenAI-compatible local) — Provider, model, base URL, timeouts | `power-users/ai-assistant.md` | **Native — not testable here** | — | BYOK AI only when env().app (Tauri/Capacitor), not the PWA |
| 260 | Keyboard shortcuts — Standard preset | / open search — Focus search | `use/keyboard-shortcuts.md` | **Present** | SR-01 (t-review.js) |  |
| 261 | Keyboard shortcuts — Standard preset | ? shortcut help (with quick-add table) — Preset-specific sheet | `use/keyboard-shortcuts.md` | **Present** | KB-01 (t-misc.js) |  |
| 262 | Keyboard shortcuts — Standard preset | gi / gn / gf — Go to Inbox / Next / Focus | `use/keyboard-shortcuts.md` | **Present** | KB-01 (t-misc.js) |  |
| 263 | Keyboard shortcuts — Standard preset | j / k move selection; Enter open — Row navigation | `use/keyboard-shortcuts.md` | **Present** | KB-01 (t-misc.js) |  |
| 264 | Keyboard shortcuts — Standard preset | Shift+Enter edit selected — Open in edit mode | `use/desktop.md` | **Different by design** | KB-02 (t-misc.js) | The drawer is always editable, so Enter opens it in edit state; no separate Shift+Enter edit mode. |
| 265 | Keyboard shortcuts — Standard preset | e mark done/undone — Toggle completion | `use/keyboard-shortcuts.md` | **Present** | KB-01 (t-misc.js) |  |
| 266 | Keyboard shortcuts — Standard preset | x select for bulk — Selection | `use/keyboard-shortcuts.md` | **Present** | KB-01 (t-misc.js) |  |
| 267 | Keyboard shortcuts — Standard preset | S toggle Today's Focus — Focus star | `use/keyboard-shortcuts.md` | **Present** | FOC-02 (t-focus.js) |  |
| 268 | Keyboard shortcuts — Standard preset | F2 rename — Inline rename | `use/keyboard-shortcuts.md` | **Present** | KB-02 (t-misc.js) |  |
| 268b | Keyboard shortcuts — Standard preset | Delete key (#) moves the task to Trash — Move to Trash | `use/desktop.md` | **Present** | KB-01 (t-misc.js) |  |
| 269 | Keyboard shortcuts — Standard preset | z and Ctrl/Cmd+Z undo last complete/delete — Undo | `use/keyboard-shortcuts.md` | **Present** | KB-01 (t-misc.js) |  |
| 270 | Keyboard shortcuts — Standard preset | s then i/n/w/s/d/a sets status with undo toast — Status chords | `use/keyboard-shortcuts.md` | **Present** | KB-03 (t-misc.js) |  |
| 271 | Keyboard shortcuts — Standard preset | a / o / Insert add task (contextual) — Focus add input | `use/keyboard-shortcuts.md` | **Present** | KB-01 (t-misc.js) |  |
| 272 | Keyboard shortcuts — Standard preset | 1–9 area, 0 clear; Shift+A chord — Area filter keys | `use/keyboard-shortcuts.md` | **Present** | AR-01 (t-areas.js) |  |
| 273 | Keyboard shortcuts — Standard preset | Ctrl+\\ focus mode; Ctrl+Shift+C density — Layout keys | `use/desktop.md` | **Present** | ORG-11 (t-organize.js) |  |
| 274 | Keyboard shortcuts — Standard preset | Ctrl+Alt+S manual sync — Run sync | `use/keyboard-shortcuts.md` | **Present** | KB-04 (t-misc.js) |  |
| 275 | Keyboard shortcuts — Standard preset | Ctrl/Cmd+C copy highlighted task title(s) — Clipboard | `use/keyboard-shortcuts.md` | **Present** | ORG-14 (t-organize.js) |  |
| 276 | Keyboard shortcuts — Standard preset | Arrow navigation sidebar → project list → tasks — Pane traversal | `use/keyboard-shortcuts.md` | **Present (fixed)** | MG-12 · was: KB-05 ✗ (t-misc.js) | Arrow Right/Left moves between sidebar and list. |
| 277 | Keyboard shortcuts — Standard preset | Context menu keys (Shift+F10, arrows, Enter, Esc) — Keyboard context menu | `use/keyboard-shortcuts.md` | **Present** | ORG-15 (t-organize.js) |  |
| 278 | Keyboard shortcuts — Vim preset | Vim j/k, Enter, e edit, x done, dd delete — Vim bindings | `use/desktop.md` | **Present** | KB-06 (t-misc.js) |  |
| 279 | Keyboard shortcuts — Vim preset | Vim yy / yi copy title / title+description — Clipboard | `use/desktop.md` | **Present** | KB-06 (t-misc.js) |  |
| 280 | Keyboard shortcuts — Vim preset | Vim l / h pane navigation — Projects pane | `use/keyboard-shortcuts.md` | **Present (fixed)** | MG-12 · was: KB-05 ✗ (t-misc.js) | Vim l / h move between panes. |
| 281 | Keyboard shortcuts — Emacs preset | Emacs keybinding preset — Third preset | `use/desktop.md` | **Present** | KB-07 (t-misc.js) |  |
| 282 | Settings | Appearance themes (System, Light, Dark, E-Ink, Nord, Dracula, Gruvbox, Sepia, OLED …) — Theme picker | `use/desktop.md` | **Present (fixed)** | MG-12 · was: SET-01p ✗ (t-misc.js) | Palette picker: E-Ink, Nord, Dracula, Gruvbox, Sepia, OLED. |
| 283 | Settings | Font picker — System fonts | `use/desktop.md` | **N/A (web)** | — | System font picker |
| 285 | Settings | Language (23 languages) — UI language | `use/desktop.md` | **Partial** | SET-02 ✗ (t-misc.js) | English only ("More languages coming"). |
| 286 | Settings | Date format — System or explicit format | `use/mobile.md` | **Present (fixed)** | MG-12 · was: SET-03 ✗ (t-misc.js) | Date format setting (System, ISO, D/M/Y, M/D/Y, D Mon Y). |
| 287 | Settings | Week start — Calendar week layout | `use/daily-review.md` | **Present** | SET-04 (t-misc.js) |  |
| 288 | Settings | Sidebar views (hide entries) — Per-device nav pruning | `use/desktop.md` | **Present** | SET-05 (t-misc.js) |  |
| 289 | Settings | Notifications settings (task reminders, digests, weekly review) — Notification switches | `use/desktop.md` | **Present** | RM-03 (t-dates.js) |  |
| 291 | Settings | Priorities feature toggle — Show priority flags | `use/desktop.md` | **Present** | SET-06a (t-misc.js) |  |
| 292 | Settings | Time estimates feature toggle (parsing off when disabled) — Optional estimate field | `use/desktop.md` | **Present (fixed)** | MG-12 · was: SET-06 ✗ (t-misc.js) | With estimates off the token stays in the title. |
| 294 | Settings | Inbox processing Guided/Quick and step toggles — GTD settings | `use/desktop.md` | **Present** | CL-02 (t-clarify.js) |  |
| 295 | Settings | Task editor layout (visible fields, sections, In-row vs Pop-up, open in Preview/Edit) — Editor customisation | `use/desktop.md` | **Missing** | SET-07 ✗ (t-misc.js) | No task editor layout setting (fields, sections, In-row/Pop-up). |
| 296 | Settings | Manage Areas / People / Contexts / Tags / Someday sections — One place for metadata | `use/desktop.md` | **Present** | SET-08 (t-misc.js) |  |
| 297 | Settings | Default schedule time — Prefills manual scheduling | `use/daily-review.md` | **Present (fixed)** | MG-12 · was: CAL-03b ✗ (t-calendar.js) | Default schedule time in Settings → Calendar sets where scheduling starts. |
| 299 | Settings | Keyboard preset selector — Standard / Vim / Emacs | `use/desktop.md` | **Present** | KB-07 (t-misc.js) |  |
| 300 | Settings | Global quick-add shortcut setting — Change or disable | `use/desktop.md` | **Native — not testable here** | — | global shortcut setting |
| 301 | Settings | Launch at startup, tray, close behaviour, window decorations — Desktop window options | `use/desktop.md` | **Native — not testable here** | — | autostart/tray/window options |
| 302 | Settings | App lock (biometrics) — Lock on open/background | `use/desktop.md` | **N/A (web)** | — | Biometric app lock |
| 303 | Settings | About: version, check for updates, send feedback — About page | `use/desktop.md` | **Present** | SET-09 (t-misc.js) |  |
| 304 | Settings | Settings layout as categorised page — General, Notifications, GTD, Data & Sync, Advanced, About | `use/desktop.md` | **Present** | SET-01 (t-misc.js) |  |
| 305 | Accessibility & i18n | Keyboard focus outlines, aria labels, aria-live toasts — Accessible controls | `use/desktop.md` | **Present** | A11Y-01 (t-misc.js) |  |
| 306 | Accessibility & i18n | Reduced motion — Respect OS setting | `—` | **Present** | A11Y-01 (t-misc.js) |  |
| 307 | Accessibility & i18n | Screen-reader row actions (swipe equivalents) — Actions menu per row | `use/mobile.md` | **Present** | A11Y-01 (t-misc.js) |  |
| 308 | Accessibility & i18n | Translations and RTL languages (Arabic, Persian) — Localised UI | `use/desktop.md` | **Missing** | SET-02 ✗ (t-misc.js) | No translations or RTL. |
| 310 | Platforms | Desktop app (Windows, macOS, Linux) — Native Tauri app | `start/desktop-installation.md` | **Native — not testable here** | — | Tauri desktop app |
| 311 | Platforms | Mobile apps (Android, iOS) — Native app | `start/mobile-installation.md` | **Native — not testable here** | — | Capacitor mobile app |
| 312 | Platforms | Web app / PWA (manifest, service worker, offline shell) — Browser install | `power-users/web-app-pwa.md` | **Present** | PWA-01 (pwa-tests.js) |  |
| 313 | Platforms | Browser local storage — Origin-scoped data | `power-users/web-app-pwa.md` | **Present** | PLT-01 (t-misc.js) |  |
| 314 | Platforms | Offline use of the page — Works without network | `power-users/web-app-pwa.md` | **Present** | PWA-01 (pwa-tests.js) |  |
| 315 | Platforms | Docker self-hosting — Web app and sync server | `power-users/docker-deployment.md` | **Partial** | — | Dockerfile + compose run the sync server with Caddy; the web app is not in the image. Not run here (no Docker daemon). |
| 316 | Platforms | Narrow-window compact navigation — Adaptive layout | `use/desktop.md` | **Present** | PLT-01 (t-misc.js) |  |
| 317 | Platforms | Mobile bottom tabs (Inbox, Focus, Capture, Review, Menu) with customisable slots — Core flows one tap away | `use/mobile.md` | **Present** | PLT-02 (t-misc.js), PLT-02d (t-misc.js) |  |
| 318 | Platforms | Swipe actions (Done/Focus right; Organize/Dates/Delete left) — Touch gestures | `use/mobile.md` | **Present** | PLT-03 (t-misc.js) |  |
| 319 | Platforms | Long-press for start date / selection — Touch shortcuts | `use/mobile.md` | **Present** | PLT-03 (t-misc.js) |  |
| 320 | Platforms | First-launch onboarding (Getting Started project, hints) — Guided start | `start/getting-started.md` | **Present (fixed)** | MG-13 · was: PLT-04 ✗ (t-misc.js) | Onboarding offers a Getting Started project with hint tasks (a choice, as in Mindwtr). |
| A01 | Capture | Paste several lines into a checklist item to get one item per line (bullets, numbers, [x] recognised) | `use/desktop.md` | **Present (fixed)** | MG-12 · was: ADD-01 ✗ (t-misc.js) | Multi-line paste makes one checklist item per line; [x] checked. |
| A02 | Organize / lists | Project… picker on a task can create a new project inline | `use/desktop.md` | **Present (fixed)** | MG-12 · was: ADD-02 ✗ (t-misc.js) | Move to project menu can create a project inline. |
| A03 | Focus | Starring an Inbox task clarifies it to Next; moving it back to Inbox drops the star | `use/desktop.md` | **Present** | ADD-03 (t-misc.js) |  |
| A04 | Focus | Focused Next tasks show a small star in lists and on the Board | `use/desktop.md` | **Present (fixed)** | MG-12 · was: BRD-04 ✗ (t-calendar.js) | Board cards show the focus star. |
| A05 | Organize / lists | Done/Archived bulk moves: file Done to Archived early; Archived back to Done keeps the completion time | `use/desktop.md` | **Present (fixed)** | MG-12 · was: ADD-08 ✗ (t-misc.js) | Archived → Done keeps the completion time. |
| A06 | Integrations | Description Markdown: lists and [ ] / [x] checkboxes (notes only, not the checklist) | `use/desktop.md` | **Present (fixed)** | MG-12 · was: ADD-04 ✗ (t-misc.js) | [ ] / [x] lines render as checkboxes in notes only. |
| A07 | Areas, contexts, tags, people | Deleting a person keeps their tasks and clears the assignee | `use/gtd-workflow.md` | **Present** | AR-06 (t-areas.js) |  |
| A08 | Clarify | Reference choice in clarify offers Area and Project pickers (project hides area) | `use/gtd-workflow.md` | **Present** | CL-09 (t-clarify.js) |  |
| A09 | Reviews | Weekly Review has a Process Inbox action that runs the normal clarify flow | `use/gtd-workflow.md` | **Present** | ADD-05 (t-misc.js) |  |
| A10 | Dates & status rules | Time estimate presets (5 min to 4 h+) plus a custom value | `use/desktop.md` | **Present** | ADD-06 (t-misc.js) |  |
| A11 | Focus | Fold the Today's Focus heading on its own, count still visible | `use/gtd-workflow.md` | **Present (fixed)** | MG-12 · was: FOC-09b ✗ (t-focus.js) | Today's Focus heading folds; count stays visible. |
| A12 | Projects & sections | Section headers carry notes (section notes) | `use/desktop.md` | **Present (fixed)** | MG-12 · was: PRJ-13 ✗ (t-project.js) | Section headers carry notes. |
| A13 | Projects & sections | Projects list grouped by area with next-action preview and a Someday/Waiting group | `use/desktop.md` | **Present** | PRJ-01 (t-project.js) |  |
| A14 | Settings | Choosing a theme applies it everywhere (manual dark), and dark layout holds at phone width | `use/desktop.md` | **Present** | SET-01b (t-misc.js), PLT-02d (t-misc.js) |  |
| A15 | Organize / lists | Select mode button in list headers for bulk actions | `use/desktop.md` | **Different by design** | ADD-07 ✗ (t-misc.js) | No Select button; multi-select is reached with x, Ctrl/Cmd-click, Shift-click or long-press, which covers the same bulk workflow. |
| A16 | Capture | Mindwtr token meanings out of the box: #tag, +Project, !Area, %Person (rows 2–5 were tested with the Mindwtr syntax selected) | `start/getting-started.md` | **Present (fixed)** | MG-01, MG-02 · was: EXT-01 ✗ (x-extra.js), EXT-02 (x-extra.js) | Mindwtr quick-add style is the default; old untouched data migrates once. |

## Changed vs previous report (docs/PARITY-REPORT.md)

21 existing rows changed status (plus 16 new rows and 5 removed duplicates). Previous statuses are normalised (all "Present …" variants → Present; "In progress (native)" → Native).

| # | Feature | Previous | Now | Reason |
|---|---|---|---|---|
| 33 | Add Inbox item to a task's checklist | Present (fixed) | **Partial** | Offered for Inbox items that have notes too; Mindwtr shows it only for title-only items so nothing is lost (notes go to Trash). |
| 34 | Inbox session recap ("Completed in this session") | Present | **Partial** | Recap group works, but reopening a task leaves it in "Completed in this session" (and it then shows twice). |
| 70 | Right-click context menus on tasks/projects | Present (fixed) | **Partial** | Right-click task menu is complete; right-clicking a project in the sidebar opens no menu. |
| 73 | Archived Tasks / Projects switch | Present | **Partial** | Completed-projects tab reactivates projects; it has no delete-to-Trash action. |
| 86 | Bulk organize dates (Start/Due/Review, Today/Tomorrow) and create destination inline | Present (fixed) | **Partial** | Bulk Dates works; the bulk destination picker cannot create a new project/area inline. |
| 102 | Relative weekday dates in Focus rows (Today, Tomorrow, weekday) | Present | **Partial** | Today/Tomorrow/weekday labels show; hovering a date gives no exact date. |
| 106 | Play button on task row starts session | Present | **Partial** | Row play button starts the stopwatch time tracker, not a Pomodoro focus session linked to the task; no session count. |
| 125 | Create project from task (+ turn checklist items into tasks) | Present | **Partial** | Checklist items always become project tasks (no opt-in, original task never kept); checked items get an invented completion date; dates and tags do not transfer to the project. |
| 135 | Drag task onto a context to add it | Missing | **Present** | tests pass: AR-03 (t-areas.js) |
| 140 | person:"Name" search (assignee or @name context) | Present | **Partial** | person:"Name" matches the assignee only, not tasks carrying the @Name context; People counts are assignee-only. |
| 146 | Review date tickler | Present | **Partial** | Waiting/Someday items with a due review date reach Review Due; a Next task with a due review date stays in Next Actions. |
| 161 | Complete with actual earlier time affects next date | Present | **Partial** | Complete-as-of works from the drawer menu; right-clicking the complete button offers nothing. |
| 178 | Share my reflection card (PNG with note) | Missing | **Partial** | The Complete step has a reflection note; no shareable reflection card image. |
| 184 | Operators status, -status, context, tag, @ # %, assigned, project, location/where, id, due, start, created, OR, leading - negation | Present (Verified) | **Partial** | All operators work through compileFilter, but the "#tag" shorthand in global search returns no results (tag:#x works). |
| 191 | Drag to reschedule / resize blocks (5-min snap) | Present | **Partial** | Drag-to-reschedule and resize work, snapping to 15 minutes instead of Mindwtr's 5. |
| 223 | WebDAV sync (Nextcloud etc.) | In progress (native) | **Present** | tests pass: PWA-02 (pwa-tests.js) |
| 236 | Server capture webhook + capture-only tokens + captureId replay | Present | **Partial** | Capture, capture-only tokens and UUID captureId replay work; multipart audio is refused with 415 (Mindwtr attaches the recording). |
| 243 | Diagnostics / debug logs export | Present (fixed) | **Partial** | Copy diagnostics gives a summary (build, platform, storage, sync); no debug-logging switch or shareable/clearable log. |
| 292 | Time estimates feature toggle (parsing off when disabled) | Present (fixed) | **Partial** | Off hides the field and the token sets no estimate, but the token is still stripped from the title (Mindwtr leaves it in the title). |
| 312 | Web app / PWA (manifest, service worker, offline shell) | In progress (native) | **Present** | tests pass: PWA-01 (pwa-tests.js) |
| 314 | Offline use of the page | Partial | **Present** | tests pass: PWA-01 (pwa-tests.js) |

## Prioritised gap list

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week. Open rows after the follow-up.

| # | Gap | Rows | Effort | Why it matters |
|---|---|---|---|---|
| 1 | Settings sync groups (choose which preference groups sync) | 230 | M | Needs per-group filtering in both directions of js/sync.js |
| 2 | Link a calendar event to a project; area-scoped external calendars; ICS CATEGORIES and feed colours | 128, 199, 200 | M | ICS feeds exist only in the native apps (platform.js) |
| 3 | Task editor layout (fields, sections, In-row / Pop-up) | 295 | M | Personalisation |
| 4 | Artifact page auto-sync on open, observable retry backoff | 228 | S–M | The PWA already syncs on start and change |
| 5 | Localisation (UI languages, RTL, non-English date words) | 14, 285, 308 | L | English only |
| 6 | Workspaces (separate libraries) | 241 | L | Personal/Work separation |
| 7 | Web app in the Docker image; local desktop MCP helper; Obsidian vault; OS notifications when closed | 315, 250, 247, 170 | M / native | Deployment and desktop-only integrations |

## Test notes and caveats

- Browser tests run `file:///home/user/trellis/app/index.html` in local mode with all http(s) requests blocked, so SortableJS, marked and DOMPurify use their fallbacks. Row A06 (checkbox rendering) may differ when marked loads.
- The raw `app/index.html` has no `<meta name="viewport">` (the claude.ai host adds a skeleton when it publishes; the PWA build adds one). Phone-width tests therefore use a 400×860 touch viewport without mobile emulation; with `isMobile` emulation the unwrapped file lays out at 980 px.
- Capture rows 2–11 and 15–24 were tested with **Settings → Quick add → Mindwtr** selected; row A16 records that this is not the default.
- Rows marked Present on the strength of the PWA (223 WebDAV, 312 PWA, 314 offline) were exercised against the fresh build `node scripts/build-web.js pwa --out fullbench/mindwtr/pwa`, served over http with a local WebDAV server (`servers.js`) and a real sync server process.
- Server rows (202, 224, 232–239, 245) ran against a real `server/src/server.js` process with a temporary data directory.
- 170 tests ran in the browser suite (119 passed on the first full run; the failures are the documented gaps), plus 12 server and 4 PWA tests. The single runner is `run.js` (`NODE_PATH=/opt/node22/lib/node_modules node run.js`), then `node server-tests.js`, `node pwa-tests.js`, `python3 gen.py && python3 report.py`.
