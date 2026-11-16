# Full benchmark: Trellis vs Mindwtr — round 2

- **Tool:** Mindwtr (GTD app; AGPL — docs read for behaviour only, no code or text copied)
- **Source basis:** docs (Mindwtr English docs: start/, use/, data-sync/, import/, power-users/; developers/ for user-visible API behaviour; README)
- **Date:** 2026-11-16 · **Trellis commit:** `e27fa60` (branch feat/sync-and-native) · round 1 was `103e6cb`
- **Auditor stance:** independent. The builders' "Present (fixed)" rows in `docs/benchmarks/FULL-MINDWTR.md` were treated as unverified claims; their tests (`app/test/mindwtr-gaps.smoke.js` etc.) were read for hooks only. Every decision below rests on the auditor's own tests. No app code or docs changed.
- **Tests:** `fullbench/mindwtr/` — `run.js` runs every round-1 browser test (`t-*.js`) plus the new round-2 file `t-r2.js` (Playwright, file:// local mode, clock pinned to 2026-11-16 10:00, CDN blocked); `server-tests.js` (real `server/src/server.js`, now 15 tests incl. SRV-01c/04b/06c); `pwa-tests.js` (fresh PWA build + local WebDAV + sync server). Results: `results-r2.json` (round-1 suite re-run), `results-r2x.json` (round-2 tests), `results-extra-r2.json`, `results-server.json`, `results-pwa.json`; decisions and merged data: `gen_r2.py` → `rows-r2.json`. Round-1 artefacts are kept in `r1keep/` and `../round1/`.

## Score

| Status | Round 1 | Round 2 |
|---|---|---|
| Present | 225 | 273 |
| Partial | 48 | 14 |
| Missing | 22 | 9 |
| Different by design | 17 | 17 |
| N/A (web) | 8 | 8 |
| Native — not testable here | 13 | 13 |
| **Total rows** | **333** | **334** |

| | Round 1 | Round 2 |
|---|---|---|
| **Coverage** = Present ÷ (all − N/A − Native) | 225 ÷ 312 = **72.1%** | 273 ÷ 313 = **87.2%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | **79.8%** | **89.5%** |

Builder claims ("Present (fixed)"): **56**. Confirmed by the auditor's own tests: **49**. Not confirmed: **7** (see below). One further row (3) dropped from Present to Partial on a newly found gap, and one row (A17) was added.

Every Present row has at least one auditor test that ran and passed in this round; a row is Present only if **all** auditor tests covering it passed (✗ marks a failed check, which the gap note explains).

## Group breakdown (round 2)

| Group | Rows | Present | Partial | Missing | DbD | N/A | Native | Coverage | Cov. incl. partial | R1 coverage |
|---|---|---|---|---|---|---|---|---|---|---|
| Capture | 37 | 26 | 2 | 1 | 2 | 2 | 4 | 84% | 87% | 74% |
| Clarify | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 93% |
| Organize / lists | 42 | 37 | 2 | 1 | 2 | 0 | 0 | 88% | 90% | 73% |
| Focus | 24 | 24 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 83% |
| Projects & sections | 24 | 20 | 1 | 1 | 2 | 0 | 0 | 83% | 85% | 75% |
| Areas, contexts, tags, people | 14 | 13 | 0 | 0 | 1 | 0 | 0 | 93% | 93% | 71% |
| Dates & status rules | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 89% |
| Recurrence | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 92% |
| Reminders & notifications | 9 | 7 | 1 | 0 | 0 | 1 | 0 | 88% | 94% | 88% |
| Reviews | 12 | 10 | 1 | 0 | 1 | 0 | 0 | 83% | 88% | 83% |
| Search & filters | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 60% |
| Calendar | 15 | 10 | 1 | 2 | 1 | 0 | 1 | 71% | 75% | 57% |
| Board & Timeline | 5 | 4 | 1 | 0 | 0 | 0 | 0 | 80% | 90% | 60% |
| Import, export, backup | 14 | 12 | 0 | 0 | 1 | 1 | 0 | 92% | 92% | 38% |
| Sync | 22 | 15 | 2 | 1 | 1 | 2 | 1 | 79% | 84% | 58% |
| Integrations | 13 | 7 | 1 | 1 | 2 | 0 | 2 | 64% | 68% | 36% |
| AI | 4 | 0 | 0 | 0 | 3 | 0 | 1 | 0% | 0% | 0% |
| Keyboard shortcuts — Standard preset | 19 | 18 | 0 | 0 | 1 | 0 | 0 | 95% | 95% | 89% |
| Keyboard shortcuts — Vim preset | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 67% |
| Keyboard shortcuts — Emacs preset | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100% | 100% | 100% |
| Settings | 20 | 14 | 1 | 1 | 0 | 2 | 2 | 88% | 91% | 62% |
| Accessibility & i18n | 4 | 3 | 0 | 1 | 0 | 0 | 0 | 75% | 75% | 75% |
| Platforms | 11 | 8 | 1 | 0 | 0 | 0 | 2 | 89% | 94% | 78% |

## Checklist changes

- Round-1 checklist (333 rows) kept: 320 original rows + 2 restored − 5 duplicates + 16 added (see `../round1/FULL-MINDWTR.md`).
- **Added 1 row in round 2: A17** — dropping a task on the sidebar **Calendar** entry opens the calendar with the task in hand (`use/desktop.md`, sidebar drop targets). It was missed in round 1.
- **Row 3 widened:** Mindwtr capture also creates/assigns a project for `+Name` when it does not exist yet (`start/getting-started.md` `+New Project Name`; `use/gtd-workflow.md` contrasts this with clarifying, which never creates one). Round 1 only tested existing projects.
- Net: **334 rows**. The rest of the checklist was re-read against the docs touched by the builders' fixes (desktop.md, calendar-integration.md, pomodoro-focus.md, weekly-review.md, data-sync/*, import/*); no other user-facing feature was found missing.

## Full table

| # | Group | Feature (reference behaviour) | Source | R1 | Status | Evidence (test id, file) | Gap note |
|---|---|---|---|---|---|---|---|
| 1 | Capture | Quick-add input on every list view — Inline add field on list views; new items go to Inbox unless the view implies otherwise | `use/desktop.md` | P | **Present** | CAP-01 (t-capture.js) |  |
| 2 | Capture | @context, nested @a/b, quoted @"two words" — Adds contexts, slash makes hierarchy | `start/getting-started.md` | P | **Present** | CAP-02 (t-capture.js) |  |
| 2b | Capture | #tag, #"quoted tag" — Adds tags | `start/getting-started.md` | P | **Present** | CAP-02 (t-capture.js) |  |
| 3 | Capture | +Project, multi-word, +"Quoted" — Assigns to existing project, longest match | `start/getting-started.md` | P | **Partial** | CAP-02 (t-capture.js), R2-03 ✗ (t-r2.js) | Existing projects match (single, multi-word, quoted), but +Name for a project that does not exist yet stays in the title; Mindwtr capture assigns it to a new project of that name (found in round 2: R2-03). |
| 4 | Capture | !Area and /area:Name — Assigns to area | `start/getting-started.md` | P | **Present** | CAP-02 (t-capture.js) |  |
| 5 | Capture | %Person, %"Full Name" — Sets assignee, status unchanged | `use/areas-people.md` | P | **Present** | CAP-02 (t-capture.js) |  |
| 6 | Capture | /due: /start: /review: — Sets dates; ISO absolute dates | `start/getting-started.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 7 | Capture | /remind-due:<d> and /remind-start:<d> — Advance reminder at capture; needs timed date; 0m off | `use/desktop.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 8 | Capture | /energy: /priority: /estimate: (/duration alias) — Sets energy, priority, estimate; 1h30m form | `use/desktop.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 9 | Capture | /note:text and /link:url — Adds description / link | `start/getting-started.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 10 | Capture | /status tokens (/next /waiting /someday /reference /done /archived /inbox) — Sets status; explicit status wins over start-date rule | `start/getting-started.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 11 | Capture | Backslash escaping (\@ \# …) — Keeps symbol literal | `start/getting-started.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 12 | Capture | Trailing natural-language date becomes due — Only the end of the text is read; words kept unless Clean up is on (default off) | `use/desktop.md` | DbD | **Different by design** | CAP-04 (t-capture.js) | Trailing date detection works; Trellis strips the recognised words by default (Clean up on), Mindwtr keeps them by default. |
| 13 | Capture | Detect natural-language dates toggle — Setting to keep dates literal | `use/desktop.md` | P | **Present** | CAP-04 (t-capture.js) |  |
| 14 | Capture | Localized date phrases (de, es, fr, ja, zh…) — Non-English date words detected when UI runs in that language | `use/desktop.md` | M | **Present (fixed)** | IX-04 (app/test/i18n-extra.smoke.js), IX-U6 (app/test/i18n-extra.test.js) | The quick-add parser reads the UI language's date words in every quick-add style (de, es, fr, pt-BR, ar: today/tomorrow/day after/tonight/weekday names/next week/next month/weekend/end of month/in N days-weeks-months); English always works. No ja/zh. |
| 15 | Capture | Day-first numeric dates (26.06., 26.06.2026) — Accepted date formats | `use/desktop.md` | P | **Present** | CAP-03 (t-capture.js) |  |
| 16 | Capture | Live preview chips under capture field, warning chip — Shows what was recognised before saving | `start/getting-started.md` | P | **Present** | CAP-05 (t-capture.js) |  |
| 17 | Capture | Start date on new capture puts task in Next — Unless a status is chosen; Someday/Waiting lists keep status | `start/getting-started.md` | P | **Present** | CAP-06 (t-capture.js) |  |
| 18 | Capture | Focus star beside Quick Add — Capture straight into Today's Focus (as Next) | `use/desktop.md` | P | **Present** | CAP-07 (t-capture.js) |  |
| 19 | Capture | Token autocomplete popup (@ # + ! % /) in capture and title — Suggestion list with arrow keys, Enter/Tab inserts | `use/desktop.md` | P | **Present** | CAP-08 (t-capture.js) |  |
| 20 | Capture | Add-task dialog keys (Shift+Enter keep open, Ctrl+Enter open editor) — Batch capture and open-in-editor shortcuts | `use/desktop.md` | P | **Present** | CAP-09 (t-capture.js) |  |
| 21 | Capture | Paste multi-line → one task per line; blank line keeps one task — Batch create with confirmation | `import/index.md` | P | **Present** | CAP-10 (t-capture.js) |  |
| 22 | Capture | Import .txt from capture UI — One quick-add line per task | `import/index.md` | P | **Present** | CAP-10 (t-capture.js) |  |
| 23 | Capture | Mind Sweep guided capture — Prompts across work/home/people/errands/someday | `use/gtd-workflow.md` | P | **Present** | CAP-11 (t-capture.js) |  |
| 24 | Capture | Quick Capture Destination picker — Shows/edits project, section or default Area before saving | `use/desktop.md` | P | **Present** | CAP-12 (t-capture.js) |  |
| 25 | Capture | Global quick-add hotkey — System-wide capture window | `use/desktop.md` | Nat | **Native — not testable here** | — | platform.js global shortcut (Tauri) |
| 26 | Capture | Tray icon capture / tray count — Background tray with Focus count | `use/desktop.md` | Nat | **Native — not testable here** | — | desktop/src-tauri tray |
| 27 | Capture | Share sheet / share target to Inbox — Share text/links from other apps | `use/mobile.md` | Nat | **Native — not testable here** | — | share target (Capacitor) |
| 28 | Capture | URL-scheme capture (app://capture?title=…) — Deep-link capture and open-feature | `power-users/apple-shortcuts.md` | Nat | **Native — not testable here** | — | trellis:// deep links |
| 29 | Capture | Audio capture with transcription (cloud or offline Whisper, Smart Parse) — Mic in Quick Add and description | `use/desktop.md` | DbD | **Different by design** | — | Dictation through the claude.ai host instead of provider/offline Whisper settings. |
| 30 | Capture | Save audio attachments — Keep the voice note as attachment | `use/attachments.md` | M | **Partial** | SRV-06c (server-tests.js) | The self-hosted capture webhook stores a multipart recording and attaches it to the new task (SRV-06c); capture inside the app keeps no recording. |
| 31 | Capture | Home/lock-screen/macOS widgets — Focus list widgets with quick capture | `use/mobile.md` | N/A | **N/A (web)** | — | OS widgets |
| 32 | Capture | Android tile, voice actions, notification-bar capture, Tasker intents — OS capture surfaces | `use/mobile.md` | N/A | **N/A (web)** | — | OS capture surfaces |
| 33 | Capture | Add Inbox item to a task's checklist — Right-click → Add to checklist…; inbox item trashed; Undo | `use/desktop.md` | Pa | **Present** | CAP-13 (t-capture.js), R2-33 (t-r2.js) |  |
| 34 | Capture | Inbox session recap ("Completed in this session") — Collapsed list of items completed from Inbox this session | `use/desktop.md` | Pa | **Present** | CAP-14 (t-capture.js), R2-34 (t-r2.js) |  |
| 35 | Clarify | Process Inbox guided wizard — Step-by-step GTD questions | `use/gtd-workflow.md` | P | **Present** | CL-01 (t-clarify.js) |  |
| 36 | Clarify | Quick (one-screen) processing mode — Compact alternative to guided | `use/desktop.md` | P | **Present** | CL-02 (t-clarify.js) |  |
| 37 | Clarify | Editable title with quick-add tokens; contexts add, status ignored, unknown +project stays — Refine during processing | `use/gtd-workflow.md` | P | **Present** | CL-03 (t-clarify.js) |  |
| 38 | Clarify | Not actionable → Trash / Someday / Reference / Incubate — Incubate = Someday + review date, returns to clarify | `use/gtd-workflow.md` | P | **Present** | CL-04 (t-clarify.js) |  |
| 39 | Clarify | Yes, but not yet → Start later — Next action with start date | `use/gtd-workflow.md` | P | **Present** | CL-05 (t-clarify.js) |  |
| 40 | Clarify | More than one step → make project + next action + extra actions back to Inbox — Project from capture | `use/gtd-workflow.md` | P | **Present** | CL-01 (t-clarify.js) |  |
| 41 | Clarify | Two-minute rule → Done — Do it now | `use/gtd-workflow.md` | P | **Present** | CL-01 (t-clarify.js) |  |
| 42 | Clarify | Delegate → Waiting For with note/person — Who should do it | `use/gtd-workflow.md` | P | **Present** | CL-05 (t-clarify.js) |  |
| 43 | Clarify | Pick contexts/tags, project and section during processing — Organize step | `use/gtd-workflow.md` | P | **Present** | CL-05 (t-clarify.js) |  |
| 44 | Clarify | Similar tasks hint (up to 3, incl. completed) — Duplicate warning, offline | `use/gtd-workflow.md` | P | **Present** | CL-06 (t-clarify.js) |  |
| 45 | Clarify | Saved links shown/added while processing — Open article before deciding | `use/gtd-workflow.md` | Pa | **Present** | CL-06b (t-clarify.js), R2-45 (t-r2.js) |  |
| 46 | Clarify | Processing step toggles (2-min, project early, contexts, schedule, reference) — Shared settings | `use/desktop.md` | P | **Present** | CL-07 (t-clarify.js) |  |
| 47 | Clarify | Back to clarify (incubated items return on review date) — Shown in processing, stays Someday | `use/gtd-workflow.md` | P | **Present** | CL-04 (t-clarify.js) |  |
| 48 | Clarify | What's the next action? prompt after last project action (quick-add, Save & edit) — Keeps projects alive | `use/gtd-workflow.md` | P | **Present** | CL-08 (t-clarify.js) |  |
| 49 | Organize / lists | Next Actions full available list — Status next, available now | `use/gtd-workflow.md` | P | **Present** | ORG-01 (t-organize.js) |  |
| 50 | Organize / lists | Waiting For list shows person name — Person visible even with details off | `use/desktop.md` | P | **Present** | ORG-02 (t-organize.js) |  |
| 51 | Organize / lists | Waiting "Not due yet" group by review/start date — Deferred follow-ups folded | `use/weekly-review.md` | P | **Present** | ORG-02 (t-organize.js) |  |
| 52 | Organize / lists | Someday/Maybe list — Incubated ideas | `use/desktop.md` | P | **Present** | ORG-03 (t-organize.js) |  |
| 53 | Organize / lists | Someday sections (create, delete, group) — Named themes in Someday | `use/gtd-workflow.md` | P | **Present** | ORG-03 (t-organize.js) |  |
| 54 | Organize / lists | Move to section… (bulk) and Someday projects in sections — Picker incl. New section; Undo | `use/desktop.md` | Pa | **Present** | ORG-04 (t-organize.js), R2-54 (t-r2.js) |  |
| 55 | Organize / lists | Collapsible Projects heading in Someday/Waiting — Project rows within those lists | `use/gtd-workflow.md` | P | **Present** | ORG-05 (t-organize.js) |  |
| 56 | Organize / lists | Reference list — Notes-first rows and editor | `use/desktop.md` | P | **Present** | ORG-06 (t-organize.js) |  |
| 57 | Organize / lists | Reference multi-term literal search — All terms anywhere, case-insensitive | `use/desktop.md` | P | **Present** | ORG-06 (t-organize.js) |  |
| 58 | Organize / lists | Reference "Include archived projects" filter — Find material from closed projects | `use/desktop.md` | P | **Present** | ORG-06 (t-organize.js) |  |
| 59 | Organize / lists | Reference checklists never complete the item — Tick entries as records | `use/desktop.md` | P | **Present** | ORG-06 (t-organize.js) |  |
| 60 | Organize / lists | Group control on all lists (context/area/project/tag) — Per-list grouping incl. Inbox/Waiting/Someday/Reference/Done | `use/contexts-tags.md` | P | **Present** | ORG-07 (t-organize.js) |  |
| 61 | Organize / lists | Per-list remembered grouping and folded groups — Each list remembers its grouping/folds per device | `use/desktop.md` | Pa | **Partial** | ORG-08 (t-organize.js), R2-61 ✗ (t-r2.js) | Per-list grouping and Focus folds are now remembered after reload; context (and other grouped-list) headings still have no fold control. |
| 62 | Organize / lists | Done grouping by completion date (Today, Yesterday, Previous 7 days, months) — Log-style grouping | `use/desktop.md` | P | **Present** | ORG-09 (t-organize.js) |  |
| 63 | Organize / lists | Sort control on lists (due, start, review, priority, estimate, title, created, completion) — Sort dropdown per list; per project synced | `use/desktop.md` | P | **Present** | ORG-07 (t-organize.js) |  |
| 64 | Organize / lists | Details toggle (first description line in rows) — Show/hide description preview | `use/desktop.md` | P | **Present** | ORG-10 (t-organize.js) |  |
| 65 | Organize / lists | List density Comfortable/Compact/Condensed + Ctrl+Shift+C — Row density setting and shortcut | `use/desktop.md` | P | **Present** | ORG-11 (t-organize.js) |  |
| 66 | Organize / lists | Drag task onto sidebar status lists (Inbox, Someday, Waiting, Reference, History) — Change status by drop, Undo | `use/desktop.md` | Pa | **Present** | ORG-12 (t-organize.js), R2-66 (t-r2.js) |  |
| 67 | Organize / lists | Postponement hourglass badge after 3 pushes — Nudge to re-clarify | `use/desktop.md` | P | **Present** | ORG-13 (t-organize.js) |  |
| 68 | Organize / lists | Copy Title / Copy task details / Ctrl+C on highlighted task — Clipboard actions with toast | `use/desktop.md` | P | **Present** | ORG-14 (t-organize.js) |  |
| 69 | Organize / lists | Rename task inline from ⋯ menu — Enter saves, Esc cancels | `use/desktop.md` | DbD | **Different by design** | — | F2/menu opens the always-editable drawer title instead of inline rename. |
| 70 | Organize / lists | Right-click context menus on tasks/projects — Task actions, Move to, Dates, Priority panels | `use/desktop.md` | Pa | **Present** | ORG-15 (t-organize.js), ORG-15b (t-organize.js), R2-70 (t-r2.js) |  |
| 71 | Organize / lists | Ctrl/Cmd-click and Shift-click multi-select — Select without Select mode; range select | `use/desktop.md` | P | **Present** | ORG-16 (t-organize.js) |  |
| 72 | Organize / lists | History with Done and Archived tabs — Short-term log and filed history | `use/desktop.md` | P | **Present** | ORG-09 (t-organize.js) |  |
| 73 | Organize / lists | Archived Tasks / Projects switch — Restore reactivates project; delete to Trash | `use/desktop.md` | Pa | **Present** | ORG-17 (t-organize.js), ORG-17c (t-organize.js), R2-73 (t-r2.js) |  |
| 74 | Organize / lists | Open archived task read-only — View notes without restoring | `use/desktop.md` | P | **Present** | ORG-18 (t-organize.js) |  |
| 75 | Organize / lists | Correct completion timestamp after completing — Click Completed timestamp | `use/desktop.md` | P | **Present** | ORG-18 (t-organize.js) |  |
| 76 | Organize / lists | Restore archived task to Inbox — Row restore action | `use/desktop.md` | P | **Present** | ORG-18 (t-organize.js) |  |
| 77 | Organize / lists | Trash: restore, delete permanently (confirm), Clear Trash — Deleted tasks and projects | `use/desktop.md` | P | **Present** | ORG-19 (t-organize.js) |  |
| 78 | Organize / lists | Trash multi-select restore/delete — Select / Select all | `use/desktop.md` | P | **Present** | ORG-19 (t-organize.js) |  |
| 79 | Organize / lists | Trash auto-purge after 90 days — Fixed retention | `use/desktop.md` | P | **Present** | ORG-19 (t-organize.js) |  |
| 80 | Organize / lists | Auto-archive Done after N days (default 7, Never) — Lowering the delay archives immediately | `use/desktop.md` | P | **Present** | ORG-20 (t-organize.js) |  |
| 81 | Organize / lists | Archive retention (delete archived after N days, default Never, confirm) — Permanent cleanup policy | `use/desktop.md` | Pa | **Present** | ORG-20b (t-organize.js), R2-81 (t-r2.js) |  |
| 82 | Organize / lists | Cancel task (kept in Archive, marked Cancelled) — Not counted as completed | `use/gtd-workflow.md` | P | **Present** | ORG-21 (t-organize.js) |  |
| 83 | Organize / lists | Cancel recurring series — Archive current occurrence, no next | `use/gtd-workflow.md` | P | **Present** | ORG-21 (t-organize.js) |  |
| 84 | Organize / lists | Cancel project (Closed: Completed or Cancelled; Reactivate restores) — Keeps record | `use/gtd-workflow.md` | P | **Present** | ORG-17b (t-organize.js) |  |
| 85 | Organize / lists | Bulk actions: status, destination, add/remove tag, add/remove context, delete — Selection action bar | `use/desktop.md` | P | **Present** | ORG-22 (t-organize.js) |  |
| 86 | Organize / lists | Bulk organize dates (Start/Due/Review, Today/Tomorrow) and create destination inline — Mobile bulk organize sheet | `use/mobile.md` | Pa | **Present** | ORG-23 (t-organize.js), R2-86 (t-r2.js) |  |
| 87 | Focus | Focus dashboard sections in order (Today's Focus, Today, Next Actions, Review Due, Upcoming) — Engage dashboard, not full inventory | `use/desktop.md` | P | **Present** | FOC-01 (t-focus.js) |  |
| 88 | Focus | Today's Focus star with configurable limit — Limit counts arrived stars only | `use/desktop.md` | P | **Present** | FOC-02 (t-focus.js) |  |
| 89 | Focus | Queued future-start stars — Star in Upcoming; joins on start day; no slot used | `use/gtd-workflow.md` | P | **Present** | FOC-02 (t-focus.js) |  |
| 90 | Focus | Today section incl. overdue, due today, starting today; Later today group — Time-ordered | `use/gtd-workflow.md` | P | **Present** | FOC-01 (t-focus.js) |  |
| 91 | Focus | Include tasks starting today in Today (setting) — Synced GTD setting | `use/desktop.md` | P | **Present** | FOC-01 (t-focus.js) |  |
| 92 | Focus | Default Next Actions order (due-soon, undated, far-future; then priority, start, created) — Focus sort logic | `use/gtd-workflow.md` | P | **Present** | FOC-03 (t-focus.js) |  |
| 93 | Focus | Review Due with Mark reviewed / Review in 1 week — Tickler queue | `use/gtd-workflow.md` | P | **Present** | FOC-04 (t-focus.js) |  |
| 94 | Focus | Upcoming 7-day preview with appear date — Includes recurring next dates | `use/gtd-workflow.md` | P | **Present** | FOC-05 (t-focus.js) |  |
| 95 | Focus | Focus filters for contexts and tags (include/exclude) — Grouped picker | `use/desktop.md` | P | **Present** | FOC-06 (t-focus.js) |  |
| 96 | Focus | Saved Focus filters (chips, All, delete) — Reusable criteria incl. project, priority, energy, estimate | `use/desktop.md` | P | **Present** | FOC-06 (t-focus.js) |  |
| 97 | Focus | Task dates filter (Today, 7/14/30 days, All upcoming, Overdue + 7) — Date-range filter | `use/desktop.md` | P | **Present** | FOC-07 (t-focus.js) |  |
| 98 | Focus | Group next actions by (Next Actions only) — Context grouping with No context last | `use/desktop.md` | P | **Present** | FOC-08 (t-focus.js) |  |
| 99 | Focus | Focus only / Expand sections (fold others, counts visible) — Section folding with remembered state | `use/gtd-workflow.md` | P | **Present** | FOC-09 (t-focus.js) |  |
| 100 | Focus | Zen / focus mode (hide sidebar, 800px) — Ctrl+\\ | `use/desktop.md` | P | **Present** | ORG-11 (t-organize.js) |  |
| 101 | Focus | Manual reorder of Today's Focus — Drag grip; synced | `use/gtd-workflow.md` | P | **Present** | FOC-10 (t-focus.js) |  |
| 102 | Focus | Relative weekday dates in Focus rows (Today, Tomorrow, weekday) — Exact date on hover | `use/desktop.md` | Pa | **Present** | FOC-01b (t-focus.js), R2-102 (t-r2.js) |  |
| 103 | Focus | Pomodoro panel (15/3, 25/5, 50/10, one custom) — Optional, off by default | `use/pomodoro-focus.md` | P | **Present** | FOC-11 (t-focus.js) |  |
| 104 | Focus | Link timer to task, Mark task done — Optional task link | `use/pomodoro-focus.md` | P | **Present** | FOC-11 (t-focus.js) |  |
| 105 | Focus | Time Spent from linked focus sessions — Single total per task | `use/pomodoro-focus.md` | P | **Present** | FOC-11 (t-focus.js) |  |
| 106 | Focus | Play button on task row starts session — Hover play button with session count | `use/pomodoro-focus.md` | Pa | **Present** | FOC-12 (t-focus.js), R2-106 (t-r2.js) |  |
| 107 | Focus | Session-end alert switch and collapsible timer — Sound/notification; slim row | `use/pomodoro-focus.md` | P | **Present** | FOC-11 (t-focus.js) |  |
| 108 | Projects & sections | Projects with tasks, counts in sidebar — Multi-step outcomes | `use/desktop.md` | P | **Present** | PRJ-01 (t-project.js) |  |
| 109 | Projects & sections | Sequential and Parallel flow — Only first available task reaches Focus | `use/desktop.md` | P | **Present** | PRJ-02 (t-project.js) |  |
| 110 | Projects & sections | Sequential across sections / within sections / Per-section flow labels — Section-level sequencing | `use/desktop.md` | P | **Present** | PRJ-02 (t-project.js) |  |
| 111 | Projects & sections | Later in sequence tasks muted with label — Queued tasks visible in project | `use/gtd-workflow.md` | P | **Present** | PRJ-02 (t-project.js) |  |
| 112 | Projects & sections | Project status Active, Waiting, Someday, Archived — Status picker | `use/desktop.md` | P | **Present** | PRJ-01 (t-project.js) |  |
| 113 | Projects & sections | Areas group projects; drag project onto area — Sidebar organisation | `use/desktop.md` | P | **Present** | PRJ-03 (t-project.js) |  |
| 114 | Projects & sections | Drag task onto a project in the sidebar — Move with Undo toast | `use/desktop.md` | P | **Present** | PRJ-04 (t-project.js) |  |
| 115 | Projects & sections | Project tags and tag filter — Filter project list by tag | `use/desktop.md` | P | **Present** | PRJ-05 (t-project.js) |  |
| 116 | Projects & sections | References section in project (incl. tag-matched references) — Reference material below tasks | `use/desktop.md` | P | **Present** | PRJ-06 (t-project.js) |  |
| 117 | Projects & sections | Project notes / support material — Planning notes | `use/desktop.md` | P | **Present** | PRJ-01 (t-project.js) |  |
| 118 | Projects & sections | Sections: add, rename, delete, reorder, + add task in section — Headings inside a project | `use/desktop.md` | P | **Present** | PRJ-07 (t-project.js) |  |
| 119 | Projects & sections | Columns view of sections with drag between — Side-by-side sections | `use/desktop.md` | DbD | **Different by design** | — | Kanban view with its own buckets instead of a Columns-by-section toggle. |
| 120 | Projects & sections | Project start and due dates (Timeline span) — Project bars on Timeline | `use/desktop.md` | P | **Present** | PRJ-08 (t-project.js) |  |
| 121 | Projects & sections | Project review date — Tickler for project review | `use/desktop.md` | P | **Present** | PRJ-01 (t-project.js) |  |
| 122 | Projects & sections | Complete project (tasks completed, Completed section, Reactivate) — Header ⋯ menu | `use/desktop.md` | P | **Present** | ORG-17 (t-organize.js) |  |
| 123 | Projects & sections | Duplicate project (sections and tasks, fresh copy) — Template projects | `use/reusable-lists.md` | P | **Present** | PRJ-09 (t-project.js) |  |
| 124 | Projects & sections | Convert project to section of another project — Move simple project into destination; Undo | `use/desktop.md` | M | **Partial** | ADD-09 (t-misc.js), R2-124 ✗ (t-r2.js), R2-124b (t-r2.js) | Convert to section… moves all tasks (incl. completed) into a new section, carries project notes, trashes the source and has Undo; there is no choice of section name and no task-count review before confirming. |
| 125 | Projects & sections | Create project from task (+ turn checklist items into tasks) — Expansion option, original trashed | `use/desktop.md` | Pa | **Present** | R2-125 (t-r2.js) |  |
| 126 | Projects & sections | Priority (starred) projects at top of area — Up to five | `use/mobile.md` | P | **Present** | PRJ-11 (t-project.js) |  |
| 127 | Projects & sections | Project colour with Use Area colour inheritance — Override or inherit | `use/areas-people.md` | P | **Present** | PRJ-12 (t-project.js) |  |
| 128 | Projects & sections | Link calendar event to project — Next scheduled commitment reference | `use/calendar-integration.md` | M | **Present (fixed)** | GX-S04 (app/test/integrations-extra.smoke.js; js/integrations-extra.js) | Project page → Link calendar event: picker of events in the next 90 days; the project shows its Next scheduled commitment, follows the event by UID when it moves, keeps clearly labelled last-known details when the calendar is unavailable; Replace / Unlink. Nothing is created in the calendar. |
| 129 | Projects & sections | Deleting a project keeps its tasks (detached) — No cascading delete | `use/gtd-workflow.md` | DbD | **Different by design** | — | Trashing a project can take its tasks along (restorable together) instead of detaching them. |
| 130 | Areas, contexts, tags, people | Areas create, rename, colour, delete (tasks kept) — Responsibility buckets | `use/areas-people.md` | P | **Present** | PRJ-12 (t-project.js) |  |
| 131 | Areas, contexts, tags, people | Area filter Selected → Excluded → Off across views; Inbox unified — Global area switcher | `use/areas-people.md` | P | **Present** | AR-01 (t-areas.js) |  |
| 132 | Areas, contexts, tags, people | Area switcher control location (sidebar bottom / mobile header) — Single dropdown summary with reset | `use/areas-people.md` | DbD | **Different by design** | — | Per-area toggle buttons in the sidebar (selected/excluded/off, 0 clears) instead of one dropdown. |
| 133 | Areas, contexts, tags, people | Area keyboard 1–9 and 0 — Switch/clear area filter | `use/keyboard-shortcuts.md` | P | **Present** | AR-01 (t-areas.js) |  |
| 134 | Areas, contexts, tags, people | Contexts view: click to filter, Ctrl-click multi-select, All/Any — Context/tag browser with task list | `use/desktop.md` | Pa | **Present** | AR-02 (t-areas.js), R2-134 (t-r2.js) |  |
| 135 | Areas, contexts, tags, people | Drag task onto a context to add it — Undo toast | `use/desktop.md` | P | **Present** | AR-03 (t-areas.js) |  |
| 136 | Areas, contexts, tags, people | Parent context includes children — @work matches @work/meetings | `use/contexts-tags.md` | P | **Present** | AR-04 (t-areas.js) |  |
| 137 | Areas, contexts, tags, people | Context/tag manager (add before use, rename, merge, delete) — Settings → Manage | `use/contexts-tags.md` | P | **Present** | AR-05 (t-areas.js) |  |
| 138 | Areas, contexts, tags, people | People manager (notes, reference link, task count → search) — Reusable assignees | `use/areas-people.md` | P | **Present** | AR-06 (t-areas.js) |  |
| 139 | Areas, contexts, tags, people | Assigned to field with New Person — Create while assigning | `use/areas-people.md` | P | **Present** | AR-06 (t-areas.js) |  |
| 140 | Areas, contexts, tags, people | person:"Name" search (assignee or @name context) — Combined person list | `use/areas-people.md` | Pa | **Present** | AR-04c (t-areas.js) |  |
| 141 | Areas, contexts, tags, people | Saved Context filters (statuses, exclude projects) — Reusable context views and widget lists | `use/contexts-tags.md` | Pa | **Present** | AR-07 (t-areas.js), R2-134 (t-r2.js) |  |
| 142 | Areas, contexts, tags, people | Autocomplete includes contexts from completed tasks — Suggestions while typing | `use/contexts-tags.md` | P | **Present** | CAP-08 (t-capture.js) |  |
| 143 | Dates & status rules | Dates never change status (except Inbox + start → Next) — Status and dates separate | `use/gtd-workflow.md` | P | **Present** | CAP-06 (t-capture.js) |  |
| 144 | Dates & status rules | Start date defers availability (timed start hides until time) — Defer gate | `use/gtd-workflow.md` | P | **Present** | DT-01 (t-dates.js) |  |
| 145 | Dates & status rules | Someday/Waiting keep status when dated — Ticklers and follow-ups | `use/gtd-workflow.md` | P | **Present** | DT-01 (t-dates.js) |  |
| 146 | Dates & status rules | Review date tickler — Surfaces in Review Due | `use/gtd-workflow.md` | Pa | **Present** | FOC-04b (t-focus.js), FOC-04 (t-focus.js) |  |
| 147 | Dates & status rules | Relative start lead time follows due date (incl. recurrence) — Offset is source of truth | `use/gtd-workflow.md` | P | **Present** | DT-02 (t-dates.js) |  |
| 148 | Dates & status rules | Due date deadline emphasis and overdue styling — Display, sorting pressure | `use/gtd-workflow.md` | P | **Present** | DT-03 (t-dates.js) |  |
| 149 | Dates & status rules | Recurring task without start stays hidden until next date — Different from one-off due tasks | `use/recurring-tasks.md` | P | **Present** | DT-04 (t-dates.js) |  |
| 150 | Dates & status rules | Date picker quick suggestions (Today, Tomorrow, +2, +3, Next week, Next month, No date) — Beside month grid | `use/desktop.md` | P | **Present** | DT-05 (t-dates.js) |  |
| 151 | Recurrence | Daily / weekly / monthly / yearly with Repeat every N — Recurrence field | `use/recurring-tasks.md` | P | **Present** | RC-01 (t-dates.js) |  |
| 152 | Recurrence | Weekly weekdays; monthly several days; nth weekday; last weekday (Mon–Fri) — Custom monthly patterns | `use/recurring-tasks.md` | P | **Present** | RC-01 (t-dates.js) |  |
| 153 | Recurrence | Month-end anchor (31st → last day; 30th returns after Feb) — Anchor day | `use/recurring-tasks.md` | P | **Present** | RC-02 (t-dates.js) |  |
| 154 | Recurrence | Strict (fixed cadence, skip missed on late completion) — Default strategy | `use/recurring-tasks.md` | P | **Present** | RC-02 (t-dates.js) |  |
| 155 | Recurrence | Repeat after completion — Next from completion day | `use/recurring-tasks.md` | P | **Present** | RC-02 (t-dates.js) |  |
| 156 | Recurrence | Ends: Never / On date / After N (count includes current) — Stop series | `use/recurring-tasks.md` | P | **Present** | RC-02 (t-dates.js) |  |
| 157 | Recurrence | Skip this occurrence (fixed schedule only) — Archive without completing, create next | `use/recurring-tasks.md` | P | **Present** | RC-03 (t-dates.js) |  |
| 158 | Recurrence | Reset checklist for next occurrence (toggle, default on) — Checklist carry-over control | `use/recurring-tasks.md` | P | **Present** | RC-03 (t-dates.js) |  |
| 159 | Recurrence | Undated recurring task gets next start from completion day — No deadline added | `use/recurring-tasks.md` | P | **Present** | RC-02 (t-dates.js) |  |
| 160 | Recurrence | Show future occurrences in Calendar (preview only) — Planning preview | `use/recurring-tasks.md` | P | **Present** | RC-04 (t-dates.js) |  |
| 161 | Recurrence | Complete with actual earlier time affects next date — Right-click complete / long-press Done | `use/recurring-tasks.md` | Pa | **Present** | RC-03 (t-dates.js), RC-03b (t-dates.js), R2-161 (t-r2.js) |  |
| 162 | Recurrence | Recurrence icon visible with details hidden; full description in details — Row icon + description | `use/desktop.md` | P | **Present** | RC-01 (t-dates.js) |  |
| 163 | Reminders & notifications | Due and start reminders at explicit times — Device notifications | `use/desktop.md` | P | **Present** | RM-01 (t-dates.js) |  |
| 164 | Reminders & notifications | Before-start alert 5/15/30/60 min — Optional lead | `use/desktop.md` | P | **Present** | RM-02 (t-dates.js) |  |
| 165 | Reminders & notifications | Advance due reminder 5m … 1 week — One alert before due time | `use/desktop.md` | P | **Present** | RM-01 (t-dates.js) |  |
| 166 | Reminders & notifications | Repeat reminder after due (5–60 min) — Nag until handled | `use/desktop.md` | P | **Present** | RM-02 (t-dates.js) |  |
| 167 | Reminders & notifications | Default task reminders Send/Skip; per task Use default/Send/Skip/Start only/Due only — Reminder mode | `use/desktop.md` | P | **Present** | RM-01 (t-dates.js) |  |
| 168 | Reminders & notifications | Morning briefing and evening review digests — Separate switches and times | `use/desktop.md` | P | **Present** | RM-03 (t-dates.js) |  |
| 169 | Reminders & notifications | Weekly review reminder (day/time) — Notification to start review | `use/desktop.md` | P | **Present** | RM-03 (t-dates.js) |  |
| 170 | Reminders & notifications | System notifications — OS-level alerts | `use/desktop.md` | Pa | **Partial** | — | Notifications fire only while the page (or PWA) is open; OS delivery when closed is native-only. |
| 171 | Reminders & notifications | App icon badge (iPhone/iPad) — Count on icon | `use/mobile.md` | N/A | **N/A (web)** | — | App icon badge |
| 172 | Reviews | Weekly Review wizard (Inbox, Stale, Calendar, Waiting, Projects, Someday, Complete) — Guided steps; empty steps skipped | `use/weekly-review.md` | P | **Present** | RV-01 (t-review.js) |  |
| 173 | Reviews | Stale items (14+ days, inactive projects; future review/start excluded) — Catch drift | `use/weekly-review.md` | P | **Present** | RV-02 (t-review.js) |  |
| 174 | Reviews | Projects step: add next action with quick-add, Save & edit, complete project in review — Without leaving the review | `use/weekly-review.md` | P | **Present** | RV-03 (t-review.js) |  |
| 175 | Reviews | Waiting step follows review/start date — Not due yet folded | `use/weekly-review.md` | P | **Present** | ORG-02 (t-organize.js), RV-03 (t-review.js) |  |
| 176 | Reviews | Someday step with Not due yet group — Activate or delete | `use/weekly-review.md` | P | **Present** | RV-03 (t-review.js) |  |
| 177 | Reviews | Complete screen: week look-back counts and system status lines — Completed actions, projects moved, estimates/time | `use/weekly-review.md` | P | **Present** | RV-03 (t-review.js) |  |
| 178 | Reviews | Share my reflection card (PNG with note) — Optional share image | `use/weekly-review.md` | Pa | **Partial** | RV-05 (t-review.js), R2-178 (t-r2.js) | Share my reflection card makes a PNG with the note; no preview or style choice (Reflection/Minimal/Ripple), no 140-character limit, and it adds a completed-task count although Mindwtr keeps task data off the card. |
| 179 | Reviews | Review resumes at saved step — Persisted step | `use/daily-review.md` | P | **Present** | RV-01 (t-review.js) |  |
| 180 | Reviews | Daily Review (Today+Calendar, Inbox, Waiting, Focus, Complete) — Lightweight reset; Focus step toggle | `use/daily-review.md` | P | **Present** | RV-04 (t-review.js) |  |
| 181 | Reviews | Review page: all tasks with status pills, Daily/Weekly buttons — Review workspace list | `use/desktop.md (screenshot review-workspace.webp)` | P | **Present** | RV-01 (t-review.js) |  |
| 182 | Reviews | AI review analysis (Someday, Archive, Break down, Keep) — Suggestions in stale step | `use/weekly-review.md` | DbD | **Different by design** | — | AI review via the claude.ai host model, not BYOK. |
| 183 | Search & filters | Global search with / and Ctrl/Cmd+K — Search tasks and projects | `use/desktop.md` | P | **Present** | SR-01 (t-review.js) |  |
| 184 | Search & filters | Operators status, -status, context, tag, @ # %, assigned, project, location/where, id, due, start, created, OR, leading - negation — Search grammar | `use/desktop.md` | Pa | **Present** | AR-04 (t-areas.js), AR-04b (t-areas.js) |  |
| 185 | Search & filters | Date values today, tomorrow, 7d, 2w, 1m, ISO — Relative dates | `use/desktop.md` | P | **Present** | AR-04 (t-areas.js) |  |
| 186 | Search & filters | Search Filters panel (status, scope, area, due, location, context, tag; include Done/Archived) — Optional text | `use/desktop.md` | Pa | **Present** | SR-02 (t-review.js), R2-186 (t-r2.js) |  |
| 187 | Search & filters | Saved searches in sidebar; delete; own sort — Shortcuts for queries | `use/desktop.md` | P | **Present** | SR-03 (t-review.js) |  |
| 188 | Calendar | Month, Week, Day, Schedule views — Planning surface | `use/calendar-integration.md` | P | **Present** | CAL-01 (t-calendar.js) |  |
| 189 | Calendar | Week view 2–7 days — Day-count control | `use/calendar-integration.md` | P | **Present** | CAL-01 (t-calendar.js) |  |
| 190 | Calendar | Timed due markers; date-only in all-day lane — Deadlines vs work blocks | `use/desktop.md` | P | **Present** | CAL-02 (t-calendar.js) |  |
| 191 | Calendar | Drag to reschedule / resize blocks (5-min snap) — Direct manipulation | `use/mobile.md` | Pa | **Present** | CAL-02b (t-calendar.js), R2-191 (t-r2.js) |  |
| 192 | Calendar | Plan next actions panel (Day/Week) — Unscheduled next actions and due-unscheduled | `use/calendar-integration.md` | P | **Present** | CAL-03 (t-calendar.js) |  |
| 193 | Calendar | Schedule existing or new task with conflict check; earliest free slot — Uses estimate as duration | `use/calendar-integration.md` | P | **Present** | CAL-03 (t-calendar.js) |  |
| 194 | Calendar | Completed toggle (done tasks on completion day, muted, not draggable) — Look back | `use/calendar-integration.md` | P | **Present** | CAL-04 (t-calendar.js) |  |
| 195 | Calendar | Calendar state in URL (view, date, month) — Bookmarkable windows | `use/calendar-integration.md` | M | **Partial** | R2-195 ✗ (t-r2.js) | The hash now follows view and date (#calendar-<view>-<date>) and in-app hash changes restore them, but opening a bookmarked calendar URL in a new tab or reloading it falls back to Focus whenever the library has data. |
| 196 | Calendar | Remove from calendar (task menu) — Clear schedule | `use/desktop.md` | P | **Present** | CAL-06 (t-calendar.js) |  |
| 197 | Calendar | External ICS subscriptions (read-only overlay, cached) — Settings → Integrations → Calendar | `use/calendar-integration.md` | Nat | **Native — not testable here** | — | ICS feeds only when env().app |
| 198 | Calendar | Create task from an external event — Copies title, time, location, notes | `use/calendar-integration.md` | M | **Present** | R2-198 (t-r2.js); GX-S04 (app/test/integrations-extra.smoke.js) | Make task now also copies the calendar's name ("Calendar: …" at the top of the notes) and the event's location / description from ICS feeds. |
| 199 | Calendar | Show in Areas for external calendars — Area-scoped calendars | `use/calendar-integration.md` | M | **Present (fixed)** | GX-S03 (app/test/integrations-extra.smoke.js), GX-U07 (app/test/integrations-extra.test.js) | Settings → Calendar → External calendars: Show in Areas per subscription (synced; none = All areas; deleted areas ignored). The global Area filter limits which events appear; capacity / free-time checks still count hidden events. |
| 200 | Calendar | ICS CATEGORIES split into calendars, feed colours — Per-category toggles | `use/calendar-integration.md` | M | **Present (fixed)** | GX-S03 (app/test/integrations-extra.smoke.js), GX-U07 (app/test/integrations-extra.test.js) | ICS feeds with up to eight CATEGORIES split into one calendar per category (first category wins), each with its own colour and a per-device show/hide chip in the Calendar view; feed colours (COLOR, X-APPLE-CALENDAR-COLOR, per-event/category COLOR) are used; a picked colour wins, Auto returns to the feed's; stable automatic colours otherwise. Event chips/rows are painted with their calendar colour. |
| 201 | Calendar | Push tasks to device calendar (one-way) — Dedicated Mindwtr calendar | `use/calendar-integration.md` | DbD | **Different by design** | — | Mirrors reminders to Google Calendar through the connector instead of pushing tasks to a device calendar. |
| 202 | Calendar | Calendar subscription feed from the server (generate, regenerate, revoke) — Read-only .ics of open scheduled tasks | `data-sync/self-hosted-cloud.md` | P | **Present** | SRV-09 (server-tests.js) |  |
| 203 | Board & Timeline | Board with Inbox, Next, Waiting, Someday, Done columns; drag changes status — Kanban by status | `use/desktop.md` | P | **Present** | BRD-01 (t-calendar.js) |  |
| 204 | Board & Timeline | Manual card order per column — Cleared when status changes | `use/desktop.md` | P | **Present** | BRD-01 (t-calendar.js) |  |
| 205 | Board & Timeline | Board search and quick filters (contexts/tags tri-state, due, projects) — Narrow cards | `use/desktop.md` | P | **Present** | BRD-02 (t-calendar.js) |  |
| 206 | Board & Timeline | Timeline: bars start→due coloured by project, today line, zoom day/week/month, drag/resize — Global dated overview | `use/desktop.md` | Pa | **Partial** | BRD-03 (t-calendar.js), R2-206 ✗ (t-r2.js) | Bars drag (both dates) and resize (one edge), Undo works, completed tasks are locked and a Status filter exists; Escape does not cancel a drag and the filter is single-choice instead of multi-select. |
| 207 | Board & Timeline | Timeline vertical reorder shares project order — Keyboard reordering | `use/desktop.md` | M | **Present** | BRD-03 (t-calendar.js), R2-207 (t-r2.js) |  |
| 208 | Import, export, backup | Export backup (JSON) — Full data file | `data-sync/backup-restore.md` | P | **Present** | IMP-01 (t-import.js) |  |
| 209 | Import, export, backup | Restore backup (validate, summary, replace, Undo) — Local replacement | `data-sync/backup-restore.md` | P | **Present** | IMP-01 (t-import.js) |  |
| 210 | Import, export, backup | Merge backup (newer wins, deletions kept) — Combine instances | `data-sync/backup-restore.md` | P | **Present** | IMP-01 (t-import.js) |  |
| 211 | Import, export, backup | Recovery snapshots list — Roll back import/restore later | `data-sync/backup-restore.md` | Pa | **Present** | IMP-08 (t-import.js), R2-211 (t-r2.js) |  |
| 212 | Import, export, backup | Export Mindwtr CSV / Import Mindwtr CSV — Spreadsheet round trip | `import/mindwtr-csv.md` | P | **Present** | IMP-02 (t-import.js) |  |
| 213 | Import, export, backup | Todoist CSV and ZIP import — Projects, sections, labels, subtasks as checklist | `import/todoist.md` | Pa | **Present** | IMP-03 (t-import.js), IMP-03z (t-import.js), R2-213 (t-r2.js), R2-213s (t-r2.js) |  |
| 214 | Import, export, backup | TickTick CSV and ZIP import — Folders → areas, lists → projects | `import/ticktick.md` | Pa | **Present** | IMP-04 (t-import.js), R2-214 (t-r2.js) |  |
| 215 | Import, export, backup | DGT GTD JSON and ZIP import — Folders, contexts, checklists | `import/dgt-gtd.md` | Pa | **Present** | IMP-05 (t-import.js), R2-215 (t-r2.js) |  |
| 216 | Import, export, backup | OmniFocus CSV / JSON / ZIP import — Folders, defer → start, flags | `import/omnifocus.md` | Pa | **Present** | IMP-06 (t-import.js), R2-216 (t-r2.js) |  |
| 217 | Import, export, backup | Apple Reminders import — iOS list import | `data-sync/index.md` | N/A | **N/A (web)** | — | Apple Reminders needs iOS |
| 218 | Import, export, backup | Export as TaskNotes (ZIP of Markdown) — Obsidian TaskNotes plugin | `data-sync/index.md` | M | **Present** | IMP-09 (t-import.js), R2-218 (t-r2.js) |  |
| 219 | Import, export, backup | Import preview with counts and warnings; Undo import — Verify or roll back | `import/index.md` | P | **Present** | IMP-03 (t-import.js) |  |
| 220 | Import, export, backup | Generic CSV column mapping — Fallback for other apps | `import/index.md` | DbD | **Different by design** | IMP-07 (t-import.js) | In-app column mapper instead of a conversion script. |
| 221 | Import, export, backup | Attachment orphan cleanup — Manual cleanup in Settings → Data | `use/attachments.md` | Pa | **Present** | IMP-08 (t-import.js), R2-221 (t-r2.js) |  |
| 222 | Sync | Folder / file sync (Syncthing, cloud drive folder) — data.json + attachments in a folder | `data-sync/index.md` | Nat | **Native — not testable here** | — | folder provider available only under Tauri |
| 223 | Sync | WebDAV sync (Nextcloud etc.) — BYOS endpoint | `data-sync/webdav.md` | P | **Present** | PWA-02 (pwa-tests.js) |  |
| 224 | Sync | Self-hosted server sync (GET/PUT /v1/data, server-side merge) — Own sync endpoint | `data-sync/self-hosted-cloud.md` | P | **Present** | SRV-01 (server-tests.js), PWA-04 (pwa-tests.js) |  |
| 225 | Sync | Dropbox OAuth sync — App-folder sync | `data-sync/dropbox.md` | DbD | **Different by design** | — | Google Drive (connector) instead of Dropbox OAuth. |
| 226 | Sync | iCloud / CloudKit sync — Apple-only native sync | `data-sync/icloud.md` | N/A | **N/A (web)** | — | iCloud/CloudKit |
| 227 | Sync | Per-item merge with tombstones and delete-vs-live window — Revision-aware LWW; live edit kept within 30 s | `data-sync/index.md` | Pa | **Present** | SRV-01b (server-tests.js), SRV-01c (server-tests.js), R2-227 (t-r2.js) |  |
| 228 | Sync | Auto-sync triggers (startup, change, focus, heartbeat, retry backoff) — Background sync schedule | `data-sync/index.md` | Pa | **Present (fixed)** | PWA-04 (pwa-tests.js); GX-S05 (app/test/integrations-extra.smoke.js), GX-U08 (app/test/integrations-extra.test.js) | The claude.ai page now syncs on open when automatic sync is on and the device has synced before (Settings → Sync → Automatic sync on this page, on by default), plus a 15-minute heartbeat; failed automatic syncs retry after 1, 2, 4, 8 and then every 10 minutes. Focus and change triggers were already there. |
| 229 | Sync | Sync status, last sync, history, conflict count — Settings → Sync | `data-sync/index.md` | P | **Present** | SY-01 (t-misc.js) |  |
| 230 | Sync | Settings sync options (choose groups) — Theme, language, GTD, calendars, AI, filters | `data-sync/index.md` | Pa | **Present (fixed)** | SY-02 ✗ (t-misc.js); OX-S03 (app/test/org-extra.smoke.js), OX-U08/U09 (app/test/org-extra.test.js) | Settings → Sync → "Choose which settings sync": six groups (contexts and tags, saved filters, daily log and stats on; GTD preferences, language and display, calendar off by default). A group that is off is neither sent nor applied by this device; plain-value settings now merge (newer change wins). Theme stays per device. |
| 231 | Sync | Sync encryption (passphrase, AES-256-GCM) — End-to-end for file/WebDAV/Dropbox | `data-sync/index.md` | P | **Present** | SY-01 (t-misc.js), SRV-10 (server-tests.js) |  |
| 232 | Sync | Server REST tasks: list/filter, create, get, patch, delete, complete, archive — Cloud API convenience routes | `developers/cloud-api.md` | P | **Present** | SRV-02 (server-tests.js) |  |
| 233 | Sync | Server REST projects CRUD — Cloud API | `developers/cloud-api.md` | P | **Present** | SRV-03 (server-tests.js) |  |
| 234 | Sync | Server REST areas and sections — Cloud API | `developers/cloud-api.md` | M | **Present** | SRV-04 (server-tests.js), SRV-04b (server-tests.js) |  |
| 235 | Sync | Server search endpoint — GET /v1/search | `developers/cloud-api.md` | P | **Present** | SRV-05 (server-tests.js) |  |
| 236 | Sync | Server capture webhook + capture-only tokens + captureId replay — POST /v1/capture | `power-users/capture-webhook.md` | Pa | **Present** | SRV-06 (server-tests.js), SRV-06b (server-tests.js), SRV-06c (server-tests.js) |  |
| 237 | Sync | Server attachments and orphan cleanup — /v1/attachments/… | `developers/cloud-api.md` | P | **Present** | SRV-07 (server-tests.js) |  |
| 238 | Sync | Server ETag / If-Match on task and project reads — Optimistic concurrency | `developers/cloud-api.md` | P | **Present** | SRV-02 (server-tests.js) |  |
| 239 | Sync | Server MCP adapter — AI clients via your server | `power-users/mcp.md` | P | **Present** | SRV-08 (server-tests.js) |  |
| 240 | Sync | HTTPS required except private hosts — Transport rule | `data-sync/self-hosted-cloud.md` | P | **Present** | PWA-03 (pwa-tests.js) |  |
| 241 | Sync | Workspaces (separate libraries) — Personal/Work switcher | `use/desktop.md` | M | **Present (fixed)** | SY-03 ✗ (t-misc.js); OX-S01, OX-S02 (app/test/org-extra.smoke.js), OX-U10 (app/test/org-extra.test.js); WS-S01–WS-S04 (app/test/workspaces-scope.smoke.js); server/test/workspaces.test.js | Workspaces (Settings → Data, switcher at the top of the sidebar): separate projects, areas and tasks per workspace; records carry workspaceId (absent = default, so one workspace behaves as before); all workspaces are stored and synced in one dataset (sync merge + server unchanged in shape; REST takes ?workspace=); the open workspace is per device. Contexts, tags, saved filters and settings are shared. Backups, recovery snapshots and full exports hold every workspace (optional per-workspace export); reminders, notifications and the lifecycle sweep run over every workspace; search/Ctrl+K are scoped with a “Search all workspaces” toggle; import dedupe checks every workspace. |
| 242 | Sync | Desktop proxy URL — HTTP(S) proxy for sync | `data-sync/index.md` | N/A | **N/A (web)** | — | Desktop proxy setting |
| 243 | Sync | Diagnostics / debug logs export — Bug report logs | `data-sync/diagnostics-logs.md` | Pa | **Present** | SY-01d (t-misc.js), R2-243 (t-r2.js) |  |
| 244 | Integrations | Email capture (desktop IMAP folder watch) — Each message → Inbox task | `power-users/email-capture.md` | DbD | **Different by design** | — | Gmail label import through the connector instead of an IMAP folder watch. |
| 245 | Integrations | Email forwarding to self-hosted capture — n8n, Zapier, Power Automate recipes | `power-users/email-capture.md` | P | **Present** | SRV-06 (server-tests.js) |  |
| 246 | Integrations | Apple Shortcuts actions (Capture, Open list, Get tasks) — App Intents | `power-users/apple-shortcuts.md` | Nat | **Native — not testable here** | — | Apple Shortcuts via deep links |
| 247 | Integrations | Obsidian vault tasks (watch, deep links, limited write-back) — Desktop file integration | `power-users/obsidian.md` | M | **Partial (improved)** | IO-S06 (io-extra.smoke.js); IO-U10, IO-U11 (io-extra.test.js) | Vault import from a folder or ZIP: inline checkboxes (nesting, #tags + frontmatter tags, Tasks-plugin dates/priority/repeat, Dataview [due:: ]), TaskNotes files take precedence, required-tag filter, Open in Obsidian deep links; re-import dedupes and can update completions. Left: no file watching and no write-back to the vault. |
| 248 | Integrations | Jira capture (automation email/web request) — One-way capture | `power-users/jira-capture.md` | DbD | **Different by design** | — | Pulls Jira issues through the Atlassian connector instead of Jira automation pushing to the server. |
| 249 | Integrations | Local REST API (desktop, bearer token, full task CRUD) — Scripts on localhost | `power-users/local-api.md` | Nat | **Native — not testable here** | — | local capture endpoint in apps |
| 250 | Integrations | MCP server (local SQLite or cloud mode, read-only by default) — AI agent access | `power-users/mcp.md` | Pa | **Present (fixed)** | LM-01..03 (server/test/mcp-stdio.test.js) | server/src/mcp-stdio.js (`trellis-mcp`): local stdio MCP server, read-only by default (--write adds add/complete/update/delete), over the apps' sync folder (merges all device files, writes its own file), a single snapshot/backup file, or the sync server REST API (cloud mode). |
| 251 | Integrations | Internal links [[task:id/label]] with picker — Navigational links in notes | `use/markdown-links.md` | P | **Present** | INT-01 (t-misc.js) |  |
| 252 | Integrations | Deleted link target struck through with Restore — Tombstone-aware | `use/markdown-links.md` | P | **Present** | INT-01 (t-misc.js) |  |
| 253 | Integrations | Copy app link / Copy task ID — mindwtr://open?task=… | `use/markdown-links.md` | P | **Present** | ORG-14 (t-organize.js) |  |
| 254 | Integrations | Attachments: files and links on tasks and projects — Copies vs links; drag files onto editor | `use/attachments.md` | Pa | **Present** | INT-02 (t-misc.js), R2-254 (t-r2.js) |  |
| 255 | Integrations | Paste image into description — Saved as attachment | `use/attachments.md` | M | **Present** | INT-03 (t-misc.js), R2-254 (t-r2.js) |  |
| 256 | AI | AI Clarify (vague task → next action + contexts) — BYOK, on demand | `power-users/ai-assistant.md` | DbD | **Different by design** | — | AI Clarify through the host model. |
| 257 | AI | AI Breakdown into checklist — Choose what to apply | `power-users/ai-assistant.md` | DbD | **Different by design** | — | AI Breakdown through the host model. |
| 258 | AI | AI Copilot suggestions (contexts, tags, estimates) — While typing; approval required | `power-users/ai-assistant.md` | DbD | **Different by design** | — | AI suggestions through the host model. |
| 259 | AI | BYOK providers (OpenAI, Gemini, Anthropic, OpenAI-compatible local) — Provider, model, base URL, timeouts | `power-users/ai-assistant.md` | Nat | **Native — not testable here** | — | BYOK AI only when env().app (Tauri/Capacitor), not the PWA |
| 260 | Keyboard shortcuts — Standard preset | / open search — Focus search | `use/keyboard-shortcuts.md` | P | **Present** | SR-01 (t-review.js) |  |
| 261 | Keyboard shortcuts — Standard preset | ? shortcut help (with quick-add table) — Preset-specific sheet | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 262 | Keyboard shortcuts — Standard preset | gi / gn / gf — Go to Inbox / Next / Focus | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 263 | Keyboard shortcuts — Standard preset | j / k move selection; Enter open — Row navigation | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 264 | Keyboard shortcuts — Standard preset | Shift+Enter edit selected — Open in edit mode | `use/desktop.md` | DbD | **Different by design** | KB-02 (t-misc.js) | The drawer is always editable, so Enter opens it in edit state; no separate Shift+Enter edit mode. |
| 265 | Keyboard shortcuts — Standard preset | e mark done/undone — Toggle completion | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 266 | Keyboard shortcuts — Standard preset | x select for bulk — Selection | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 267 | Keyboard shortcuts — Standard preset | S toggle Today's Focus — Focus star | `use/keyboard-shortcuts.md` | P | **Present** | FOC-02 (t-focus.js) |  |
| 268 | Keyboard shortcuts — Standard preset | F2 rename — Inline rename | `use/keyboard-shortcuts.md` | P | **Present** | KB-02 (t-misc.js) |  |
| 268b | Keyboard shortcuts — Standard preset | Delete key (#) moves the task to Trash — Move to Trash | `use/desktop.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 269 | Keyboard shortcuts — Standard preset | z and Ctrl/Cmd+Z undo last complete/delete — Undo | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 270 | Keyboard shortcuts — Standard preset | s then i/n/w/s/d/a sets status with undo toast — Status chords | `use/keyboard-shortcuts.md` | P | **Present** | KB-03 (t-misc.js) |  |
| 271 | Keyboard shortcuts — Standard preset | a / o / Insert add task (contextual) — Focus add input | `use/keyboard-shortcuts.md` | P | **Present** | KB-01 (t-misc.js) |  |
| 272 | Keyboard shortcuts — Standard preset | 1–9 area, 0 clear; Shift+A chord — Area filter keys | `use/keyboard-shortcuts.md` | P | **Present** | AR-01 (t-areas.js) |  |
| 273 | Keyboard shortcuts — Standard preset | Ctrl+\\ focus mode; Ctrl+Shift+C density — Layout keys | `use/desktop.md` | P | **Present** | ORG-11 (t-organize.js) |  |
| 274 | Keyboard shortcuts — Standard preset | Ctrl+Alt+S manual sync — Run sync | `use/keyboard-shortcuts.md` | P | **Present** | KB-04 (t-misc.js) |  |
| 275 | Keyboard shortcuts — Standard preset | Ctrl/Cmd+C copy highlighted task title(s) — Clipboard | `use/keyboard-shortcuts.md` | P | **Present** | ORG-14 (t-organize.js) |  |
| 276 | Keyboard shortcuts — Standard preset | Arrow navigation sidebar → project list → tasks — Pane traversal | `use/keyboard-shortcuts.md` | M | **Present** | KB-05 (t-misc.js), R2-276 (t-r2.js) |  |
| 277 | Keyboard shortcuts — Standard preset | Context menu keys (Shift+F10, arrows, Enter, Esc) — Keyboard context menu | `use/keyboard-shortcuts.md` | P | **Present** | ORG-15 (t-organize.js) |  |
| 278 | Keyboard shortcuts — Vim preset | Vim j/k, Enter, e edit, x done, dd delete — Vim bindings | `use/desktop.md` | P | **Present** | KB-06 (t-misc.js) |  |
| 279 | Keyboard shortcuts — Vim preset | Vim yy / yi copy title / title+description — Clipboard | `use/desktop.md` | P | **Present** | KB-06 (t-misc.js) |  |
| 280 | Keyboard shortcuts — Vim preset | Vim l / h pane navigation — Projects pane | `use/keyboard-shortcuts.md` | M | **Present** | KB-05 (t-misc.js), R2-276 (t-r2.js) |  |
| 281 | Keyboard shortcuts — Emacs preset | Emacs keybinding preset — Third preset | `use/desktop.md` | P | **Present** | KB-07 (t-misc.js) |  |
| 282 | Settings | Appearance themes (System, Light, Dark, E-Ink, Nord, Dracula, Gruvbox, Sepia, OLED …) — Theme picker | `use/desktop.md` | Pa | **Present** | SET-01p (t-misc.js), R2-282 (t-r2.js) |  |
| 283 | Settings | Font picker — System fonts | `use/desktop.md` | N/A | **N/A (web)** | — | System font picker |
| 285 | Settings | Language (23 languages) — UI language | `use/desktop.md` | Pa | **Present (fixed)** | IX-01, IX-02, IX-09 (app/test/i18n-extra.smoke.js), IX-U1/U3 (app/test/i18n-extra.test.js) | Settings → Appearance → Language: Automatic (browser) plus English, Español, Deutsch, Français, Português (Brasil), العربية; switches live without a reload. 6 languages, not 23; strings still hard-coded in older modules fall back to English unless they match a catalogue string. |
| 286 | Settings | Date format — System or explicit format | `use/mobile.md` | M | **Present** | SET-03 (t-misc.js), R2-286 (t-r2.js) |  |
| 287 | Settings | Week start — Calendar week layout | `use/daily-review.md` | P | **Present** | SET-04 (t-misc.js) |  |
| 288 | Settings | Sidebar views (hide entries) — Per-device nav pruning | `use/desktop.md` | P | **Present** | SET-05 (t-misc.js) |  |
| 289 | Settings | Notifications settings (task reminders, digests, weekly review) — Notification switches | `use/desktop.md` | P | **Present** | RM-03 (t-dates.js) |  |
| 291 | Settings | Priorities feature toggle — Show priority flags | `use/desktop.md` | P | **Present** | SET-06a (t-misc.js) |  |
| 292 | Settings | Time estimates feature toggle (parsing off when disabled) — Optional estimate field | `use/desktop.md` | Pa | **Present** | SET-06 (t-misc.js), R2-292 (t-r2.js) |  |
| 294 | Settings | Inbox processing Guided/Quick and step toggles — GTD settings | `use/desktop.md` | P | **Present** | CL-02 (t-clarify.js) |  |
| 295 | Settings | Task editor layout (visible fields, sections, In-row vs Pop-up, open in Preview/Edit) — Editor customisation | `use/desktop.md` | M | **Present (fixed)** | SET-07 ✗ (t-misc.js); UX-03 (app/test/ui-extra.smoke.js; js/ui-extra.js) | Settings → Focus & review → Task editor layout: open the editor as Side panel, Pop-up (centred; details left, properties right in wide windows) or In-row (under the task's row); notes open in Preview, Markdown or Rich text; show/hide each of 23 fields (hidden fields still show with a value, or under "Show N more fields") and reorder fields and sections. Synced (settings.editorLayout). The drawer is always editable, so there is no separate read-only view. |
| 296 | Settings | Manage Areas / People / Contexts / Tags / Someday sections — One place for metadata | `use/desktop.md` | P | **Present** | SET-08 (t-misc.js) |  |
| 297 | Settings | Default schedule time — Prefills manual scheduling | `use/daily-review.md` | Pa | **Present** | CAL-03b (t-calendar.js), R2-297 (t-r2.js) |  |
| 299 | Settings | Keyboard preset selector — Standard / Vim / Emacs | `use/desktop.md` | P | **Present** | KB-07 (t-misc.js) |  |
| 300 | Settings | Global quick-add shortcut setting — Change or disable | `use/desktop.md` | Nat | **Native — not testable here** | — | global shortcut setting |
| 301 | Settings | Launch at startup, tray, close behaviour, window decorations — Desktop window options | `use/desktop.md` | Nat | **Native — not testable here** | — | autostart/tray/window options |
| 302 | Settings | App lock (biometrics) — Lock on open/background | `use/desktop.md` | N/A | **N/A (web)** | — | Biometric app lock |
| 303 | Settings | About: version, check for updates, send feedback — About page | `use/desktop.md` | P | **Present** | SET-09 (t-misc.js) |  |
| 304 | Settings | Settings layout as categorised page — General, Notifications, GTD, Data & Sync, Advanced, About | `use/desktop.md` | P | **Present** | SET-01 (t-misc.js) |  |
| 305 | Accessibility & i18n | Keyboard focus outlines, aria labels, aria-live toasts — Accessible controls | `use/desktop.md` | P | **Present** | A11Y-01 (t-misc.js) |  |
| 306 | Accessibility & i18n | Reduced motion — Respect OS setting | `—` | P | **Present** | A11Y-01 (t-misc.js) |  |
| 307 | Accessibility & i18n | Screen-reader row actions (swipe equivalents) — Actions menu per row | `use/mobile.md` | P | **Present** | A11Y-01 (t-misc.js) |  |
| 308 | Accessibility & i18n | Translations and RTL languages (Arabic, Persian) — Localised UI | `use/desktop.md` | M | **Present (fixed)** | IX-01, IX-03 (app/test/i18n-extra.smoke.js) | Full catalogues for es/de/fr/pt-BR/ar; Arabic sets `<html dir=rtl>` and RTL overrides move the sidebar, drawer, alerts, menus and row details (no horizontal scroll at 400px). No Persian. |
| 310 | Platforms | Desktop app (Windows, macOS, Linux) — Native Tauri app | `start/desktop-installation.md` | Nat | **Native — not testable here** | — | Tauri desktop app |
| 311 | Platforms | Mobile apps (Android, iOS) — Native app | `start/mobile-installation.md` | Nat | **Native — not testable here** | — | Capacitor mobile app |
| 312 | Platforms | Web app / PWA (manifest, service worker, offline shell) — Browser install | `power-users/web-app-pwa.md` | P | **Present** | PWA-01 (pwa-tests.js) |  |
| 313 | Platforms | Browser local storage — Origin-scoped data | `power-users/web-app-pwa.md` | P | **Present** | PLT-01 (t-misc.js) |  |
| 314 | Platforms | Offline use of the page — Works without network | `power-users/web-app-pwa.md` | P | **Present** | PWA-01 (pwa-tests.js) |  |
| 315 | Platforms | Docker self-hosting — Web app and sync server | `power-users/docker-deployment.md` | Pa | **Present (fixed)** | WA-01 (server/test/webapp.test.js); server/Dockerfile | server/Dockerfile now builds the Trellis web app (PWA build) in a first stage and the sync server serves it at / on the same origin (TRELLIS_SYNC_WEB_DIR); docker-compose builds from the repository root. The image itself was not built here (no Docker daemon); the build stage's commands were run locally. |
| 316 | Platforms | Narrow-window compact navigation — Adaptive layout | `use/desktop.md` | P | **Present** | PLT-01 (t-misc.js) |  |
| 317 | Platforms | Mobile bottom tabs (Inbox, Focus, Capture, Review, Menu) with customisable slots — Core flows one tap away | `use/mobile.md` | P | **Present** | PLT-02 (t-misc.js), PLT-02d (t-misc.js) |  |
| 318 | Platforms | Swipe actions (Done/Focus right; Organize/Dates/Delete left) — Touch gestures | `use/mobile.md` | P | **Present** | PLT-03 (t-misc.js) |  |
| 319 | Platforms | Long-press for start date / selection — Touch shortcuts | `use/mobile.md` | P | **Present** | PLT-03 (t-misc.js) |  |
| 320 | Platforms | First-launch onboarding (Getting Started project, hints) — Guided start | `start/getting-started.md` | Pa | **Present** | R2-320 (t-r2.js) |  |
| A01 | Capture | Paste several lines into a checklist item to get one item per line (bullets, numbers, [x] recognised) | `use/desktop.md` | M | **Present** | ADD-01 (t-misc.js), R2-A01 (t-r2.js) |  |
| A02 | Organize / lists | Project… picker on a task can create a new project inline | `use/desktop.md` | Pa | **Partial** | R2-A02 ✗ (t-r2.js) | The inline "New project" field is only injected when the menu is opened through Interact.openMenu; the real right-click → Move to project panel, the row ⋯ menu and the drawer Project picker offer no Create. |
| A03 | Focus | Starring an Inbox task clarifies it to Next; moving it back to Inbox drops the star | `use/desktop.md` | P | **Present** | ADD-03 (t-misc.js) |  |
| A04 | Focus | Focused Next tasks show a small star in lists and on the Board | `use/desktop.md` | Pa | **Present** | BRD-04 (t-calendar.js), R2-A04 (t-r2.js) |  |
| A05 | Organize / lists | Done/Archived bulk moves: file Done to Archived early; Archived back to Done keeps the completion time | `use/desktop.md` | Pa | **Present** | ADD-08 (t-misc.js), R2-A05 (t-r2.js) |  |
| A06 | Integrations | Description Markdown: lists and [ ] / [x] checkboxes (notes only, not the checklist) | `use/desktop.md` | Pa | **Present** | ADD-04 (t-misc.js), R2-A06 (t-r2.js) |  |
| A07 | Areas, contexts, tags, people | Deleting a person keeps their tasks and clears the assignee | `use/gtd-workflow.md` | P | **Present** | AR-06 (t-areas.js) |  |
| A08 | Clarify | Reference choice in clarify offers Area and Project pickers (project hides area) | `use/gtd-workflow.md` | P | **Present** | CL-09 (t-clarify.js) |  |
| A09 | Reviews | Weekly Review has a Process Inbox action that runs the normal clarify flow | `use/gtd-workflow.md` | P | **Present** | ADD-05 (t-misc.js) |  |
| A10 | Dates & status rules | Time estimate presets (5 min to 4 h+) plus a custom value | `use/desktop.md` | P | **Present** | ADD-06 (t-misc.js) |  |
| A11 | Focus | Fold the Today's Focus heading on its own, count still visible | `use/gtd-workflow.md` | M | **Present** | FOC-09b (t-focus.js), R2-A11 (t-r2.js) |  |
| A12 | Projects & sections | Section headers carry notes (section notes) | `use/desktop.md` | M | **Present** | PRJ-13 (t-project.js), R2-A12 (t-r2.js) |  |
| A13 | Projects & sections | Projects list grouped by area with next-action preview and a Someday/Waiting group | `use/desktop.md` | P | **Present** | PRJ-01 (t-project.js) |  |
| A14 | Settings | Choosing a theme applies it everywhere (manual dark), and dark layout holds at phone width | `use/desktop.md` | P | **Present** | SET-01b (t-misc.js), PLT-02d (t-misc.js) |  |
| A15 | Organize / lists | Select mode button in list headers for bulk actions | `use/desktop.md` | DbD | **Different by design** | ADD-07 ✗ (t-misc.js) | No Select button; multi-select is reached with x, Ctrl/Cmd-click, Shift-click or long-press, which covers the same bulk workflow. |
| A16 | Capture | Mindwtr token meanings out of the box: #tag, +Project, !Area, %Person (rows 2–5 were tested with the Mindwtr syntax selected) | `start/getting-started.md` | Pa | **Present** | EXT-01 (x-extra.js), EXT-02 (x-extra.js), R2-A16 (t-r2.js), R2-A16b (t-r2.js) |  |
| A17 | Organize / lists | Drop a task on Calendar in the sidebar to open the calendar (today) with the task in hand for scheduling | `use/desktop.md` | new | **Missing** | R2-A17 ✗ (t-r2.js) | Dropping a task row on the sidebar Calendar entry does nothing (R2-A17). |

## Changed vs round 1

54 rows changed status (49 now Present). Round-1 → round-2:

| # | Feature | Round 1 | Round 2 | Reason / evidence |
|---|---|---|---|---|
| 3 | +Project, multi-word, +"Quoted" | Present | **Partial** | Existing projects match (single, multi-word, quoted), but +Name for a project that does not exist yet stays in the title; Mindwtr capture assigns it to a new project of that name (found in round 2: R2-03). |
| 30 | Save audio attachments | Missing | **Partial** | The self-hosted capture webhook stores a multipart recording and attaches it to the new task (SRV-06c); capture inside the app keeps no recording. |
| 33 | Add Inbox item to a task's checklist | Partial | **Present** | own tests pass: CAP-13 (t-capture.js), R2-33 (t-r2.js) |
| 34 | Inbox session recap ("Completed in this session") | Partial | **Present** | own tests pass: CAP-14 (t-capture.js), R2-34 (t-r2.js) |
| 45 | Saved links shown/added while processing | Partial | **Present** | own tests pass: CL-06b (t-clarify.js), R2-45 (t-r2.js) |
| 54 | Move to section… (bulk) and Someday projects in sections | Partial | **Present** | own tests pass: ORG-04 (t-organize.js), R2-54 (t-r2.js) |
| 66 | Drag task onto sidebar status lists (Inbox, Someday, Waiting, Reference, History) | Partial | **Present** | own tests pass: ORG-12 (t-organize.js), R2-66 (t-r2.js) |
| 70 | Right-click context menus on tasks/projects | Partial | **Present** | own tests pass: ORG-15 (t-organize.js), ORG-15b (t-organize.js), R2-70 (t-r2.js) |
| 73 | Archived Tasks / Projects switch | Partial | **Present** | own tests pass: ORG-17 (t-organize.js), ORG-17c (t-organize.js), R2-73 (t-r2.js) |
| 81 | Archive retention (delete archived after N days, default Never, confirm) | Partial | **Present** | own tests pass: ORG-20b (t-organize.js), R2-81 (t-r2.js) |
| 86 | Bulk organize dates (Start/Due/Review, Today/Tomorrow) and create destination inline | Partial | **Present** | own tests pass: ORG-23 (t-organize.js), R2-86 (t-r2.js) |
| 102 | Relative weekday dates in Focus rows (Today, Tomorrow, weekday) | Partial | **Present** | own tests pass: FOC-01b (t-focus.js), R2-102 (t-r2.js) |
| 106 | Play button on task row starts session | Partial | **Present** | own tests pass: FOC-12 (t-focus.js), R2-106 (t-r2.js) |
| 124 | Convert project to section of another project | Missing | **Partial** | Convert to section… moves all tasks (incl. completed) into a new section, carries project notes, trashes the source and has Undo; there is no choice of section name and no task-count review before confirming. |
| 125 | Create project from task (+ turn checklist items into tasks) | Partial | **Present** | own tests pass: R2-125 (t-r2.js) |
| 134 | Contexts view: click to filter, Ctrl-click multi-select, All/Any | Partial | **Present** | own tests pass: AR-02 (t-areas.js), R2-134 (t-r2.js) |
| 140 | person:"Name" search (assignee or @name context) | Partial | **Present** | own tests pass: AR-04c (t-areas.js) |
| 141 | Saved Context filters (statuses, exclude projects) | Partial | **Present** | own tests pass: AR-07 (t-areas.js), R2-134 (t-r2.js) |
| 146 | Review date tickler | Partial | **Present** | own tests pass: FOC-04b (t-focus.js), FOC-04 (t-focus.js) |
| 161 | Complete with actual earlier time affects next date | Partial | **Present** | own tests pass: RC-03 (t-dates.js), RC-03b (t-dates.js), R2-161 (t-r2.js) |
| 184 | Operators status, -status, context, tag, @ # %, assigned, project, location/where, id, due | Partial | **Present** | own tests pass: AR-04 (t-areas.js), AR-04b (t-areas.js) |
| 186 | Search Filters panel (status, scope, area, due, location, context, tag; include Done/Archi | Partial | **Present** | own tests pass: SR-02 (t-review.js), R2-186 (t-r2.js) |
| 191 | Drag to reschedule / resize blocks (5-min snap) | Partial | **Present** | own tests pass: CAL-02b (t-calendar.js), R2-191 (t-r2.js) |
| 195 | Calendar state in URL (view, date, month) | Missing | **Partial** | The hash now follows view and date (#calendar-<view>-<date>) and in-app hash changes restore them, but opening a bookmarked calendar URL in a new tab or reloading it falls back to Focus whenever the library has data. |
| 198 | Create task from an external event | Missing | **Present** | own tests pass: R2-198 (t-r2.js) |
| 207 | Timeline vertical reorder shares project order | Missing | **Present** | own tests pass: BRD-03 (t-calendar.js), R2-207 (t-r2.js) |
| 211 | Recovery snapshots list | Partial | **Present** | own tests pass: IMP-08 (t-import.js), R2-211 (t-r2.js) |
| 213 | Todoist CSV and ZIP import | Partial | **Present** | own tests pass: IMP-03 (t-import.js), IMP-03z (t-import.js), R2-213 (t-r2.js), R2-213s (t-r2.js) |
| 214 | TickTick CSV and ZIP import | Partial | **Present** | own tests pass: IMP-04 (t-import.js), R2-214 (t-r2.js) |
| 215 | DGT GTD JSON and ZIP import | Partial | **Present** | own tests pass: IMP-05 (t-import.js), R2-215 (t-r2.js) |
| 216 | OmniFocus CSV / JSON / ZIP import | Partial | **Present** | own tests pass: IMP-06 (t-import.js), R2-216 (t-r2.js) |
| 218 | Export as TaskNotes (ZIP of Markdown) | Missing | **Present** | own tests pass: IMP-09 (t-import.js), R2-218 (t-r2.js) |
| 221 | Attachment orphan cleanup | Partial | **Present** | own tests pass: IMP-08 (t-import.js), R2-221 (t-r2.js) |
| 227 | Per-item merge with tombstones and delete-vs-live window | Partial | **Present** | own tests pass: SRV-01b (server-tests.js), SRV-01c (server-tests.js), R2-227 (t-r2.js) |
| 234 | Server REST areas and sections | Missing | **Present** | own tests pass: SRV-04 (server-tests.js), SRV-04b (server-tests.js) |
| 236 | Server capture webhook + capture-only tokens + captureId replay | Partial | **Present** | own tests pass: SRV-06 (server-tests.js), SRV-06b (server-tests.js), SRV-06c (server-tests.js) |
| 243 | Diagnostics / debug logs export | Partial | **Present** | own tests pass: SY-01d (t-misc.js), R2-243 (t-r2.js) |
| 254 | Attachments: files and links on tasks and projects | Partial | **Present** | own tests pass: INT-02 (t-misc.js), R2-254 (t-r2.js) |
| 255 | Paste image into description | Missing | **Present** | own tests pass: INT-03 (t-misc.js), R2-254 (t-r2.js) |
| 276 | Arrow navigation sidebar → project list → tasks | Missing | **Present** | own tests pass: KB-05 (t-misc.js), R2-276 (t-r2.js) |
| 280 | Vim l / h pane navigation | Missing | **Present** | own tests pass: KB-05 (t-misc.js), R2-276 (t-r2.js) |
| 282 | Appearance themes (System, Light, Dark, E-Ink, Nord, Dracula, Gruvbox, Sepia, OLED …) | Partial | **Present** | own tests pass: SET-01p (t-misc.js), R2-282 (t-r2.js) |
| 286 | Date format | Missing | **Present** | own tests pass: SET-03 (t-misc.js), R2-286 (t-r2.js) |
| 292 | Time estimates feature toggle (parsing off when disabled) | Partial | **Present** | own tests pass: SET-06 (t-misc.js), R2-292 (t-r2.js) |
| 297 | Default schedule time | Partial | **Present** | own tests pass: CAL-03b (t-calendar.js), R2-297 (t-r2.js) |
| 320 | First-launch onboarding (Getting Started project, hints) | Partial | **Present** | own tests pass: R2-320 (t-r2.js) |
| A01 | Paste several lines into a checklist item to get one item per line (bullets, numbers, [x]  | Missing | **Present** | own tests pass: ADD-01 (t-misc.js), R2-A01 (t-r2.js) |
| A04 | Focused Next tasks show a small star in lists and on the Board | Partial | **Present** | own tests pass: BRD-04 (t-calendar.js), R2-A04 (t-r2.js) |
| A05 | Done/Archived bulk moves: file Done to Archived early; Archived back to Done keeps the com | Partial | **Present** | own tests pass: ADD-08 (t-misc.js), R2-A05 (t-r2.js) |
| A06 | Description Markdown: lists and [ ] / [x] checkboxes (notes only, not the checklist) | Partial | **Present** | own tests pass: ADD-04 (t-misc.js), R2-A06 (t-r2.js) |
| A11 | Fold the Today's Focus heading on its own, count still visible | Missing | **Present** | own tests pass: FOC-09b (t-focus.js), R2-A11 (t-r2.js) |
| A12 | Section headers carry notes (section notes) | Missing | **Present** | own tests pass: PRJ-13 (t-project.js), R2-A12 (t-r2.js) |
| A16 | Mindwtr token meanings out of the box: #tag, +Project, !Area, %Person (rows 2–5 were teste | Partial | **Present** | own tests pass: EXT-01 (x-extra.js), EXT-02 (x-extra.js), R2-A16 (t-r2.js), R2-A16b (t-r2.js) |
| A17 | Drop a task on Calendar in the sidebar to open the calendar (today) with the task in hand  | (new row) | **Missing** | Dropping a task row on the sidebar Calendar entry does nothing (R2-A17). |

Round-1 Partial/Missing rows that did not change (18): 14 (M), 61 (Pa), 128 (M), 170 (Pa), 178 (Pa), 199 (M), 200 (M), 206 (Pa), 228 (Pa), 230 (Pa), 241 (M), 247 (M), 250 (Pa), 285 (Pa), 295 (M), 308 (M), 315 (Pa), A02 (Pa).

### Round-1 test expectations corrected

- **CAL-05** (t-calendar.js) — looked for a slash form of the URL; Mindwtr only requires the state in the URL (R2-195 tests that instead). Its failure no longer counts.
- **PRJ-10** (t-project.js) — expected automatic checklist expansion; Mindwtr makes it opt-in, unchecked (R2-125). Its failure no longer counts.
- **PLT-04** (t-misc.js) — expected a Getting Started project without asking; Mindwtr offers it as the first-launch choice (R2-320). Its failure no longer counts.
- **ADD-02** (t-misc.js) — called the internal Interact.openMenu; replaced by the real right-click path in R2-A02. Its failure no longer counts.

## Builder claims NOT confirmed

7 of 56 "Present (fixed)" rows did not hold up under the auditor's own tests:

| # | Builder claim | Round-2 status | Why not confirmed (auditor test) |
|---|---|---|---|
| 30 | Capture webhook stores the recording and attaches it to the new task (no transcription). | **Partial** | The self-hosted capture webhook stores a multipart recording and attaches it to the new task (SRV-06c); capture inside the app keeps no recording. (SRV-06c (server-tests.js)) |
| 61 | Folded groups are remembered per device across reloads. | **Partial** | Per-list grouping and Focus folds are now remembered after reload; context (and other grouped-list) headings still have no fold control. (ORG-08 (t-organize.js), R2-61 ✗ (t-r2.js)) |
| 124 | Convert to section… in the project menus, with Undo. | **Partial** | Convert to section… moves all tasks (incl. completed) into a new section, carries project notes, trashes the source and has Undo; there is no choice of section name and no task-count review before confirming. (ADD-09 (t-misc.js), R2-124 ✗ (t-r2.js), R2-124b (t-r2.js)) |
| 178 | Share my reflection card renders a PNG with the week count and note. | **Partial** | Share my reflection card makes a PNG with the note; no preview or style choice (Reflection/Minimal/Ripple), no 140-character limit, and it adds a completed-task count although Mindwtr keeps task data off the card. (RV-05 (t-review.js), R2-178 (t-r2.js)) |
| 195 | URL carries view and date as #calendar-<view>-<YYYY-MM-DD> (hash-safe names; the audit test looked for a slash). | **Partial** | The hash now follows view and date (#calendar-<view>-<date>) and in-app hash changes restore them, but opening a bookmarked calendar URL in a new tab or reloading it falls back to Focus whenever the library has data. (R2-195 ✗ (t-r2.js)) |
| 206 | Timeline bars drag and resize; Status filter. | **Partial** | Bars drag (both dates) and resize (one edge), Undo works, completed tasks are locked and a Status filter exists; Escape does not cancel a drag and the filter is single-choice instead of multi-select. (BRD-03 (t-calendar.js), R2-206 ✗ (t-r2.js)) |
| A02 | Move to project menu can create a project inline. | **Partial** | The inline "New project" field is only injected when the menu is opened through Interact.openMenu; the real right-click → Move to project panel, the row ⋯ menu and the drawer Project picker offer no Create. (R2-A02 ✗ (t-r2.js)) |

The other claims were confirmed. Where a builder claim was right but my round-1 test was wrong (CAL-05 URL form, PRJ-10 opt-in expansion, PLT-04 first-launch choice) the round-1 test is listed above as corrected; the corresponding behaviour was re-tested with a new test.

## Prioritised gap list (round 2)

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week. Ordered by how much a Mindwtr user would notice it in daily use.

| # | Gap | Rows | Effort | Why it matters |
|---|---|---|---|---|
| 1 | `+Name` for a project that does not exist yet stays in the title, so a capture never creates its project. Mindwtr capture is now the **default** syntax | 3 | S | The first capture a Mindwtr user types (`Call vendor +HomeReno`) silently does nothing with the project |
| 2 | Bookmarked or reloaded calendar URLs (`#calendar-week-2026-11-23`) fall back to Focus when the library has data. Only in-app hash changes work | 195 | S | The whole point of the URL state (bookmark or share a planning window) fails in real use |
| 3 | Inline "New project" create is missing from the menus users actually open (right-click → Move to project, row ⋯ menu, drawer Project picker). It only shows when code calls `Interact.openMenu` directly | A02 | S | The builder's test used the internal call, so the claim passed without the feature working |
| 4 | Grouped-list headings (context, area, tag …) cannot be folded. Only Focus groups fold, and those folds are remembered | 61 | S | Mindwtr folds every group and remembers it per list |
| 5 | Timeline: Escape does not cancel a drag, and the Status filter takes one status instead of several (Mindwtr default: Inbox, Next, Waiting, Someday) | 206 | S | Drags can't be backed out, and the default view differs |
| 6 | Convert to section: no choice of section name and no task-count review before confirming | 124 | S | Both steps are in Mindwtr's flow |
| 7 | Dropping a task on the sidebar **Calendar** entry does nothing (Mindwtr opens the calendar with the task in hand) | A17 | S–M | Drag-to-schedule from any list |
| 8 | Reflection card: no preview or style choice, no 140-character limit, and it adds a completed-task count that Mindwtr deliberately leaves off | 178 | S | Privacy/intent mismatch and missing options |
| 9 | Choose which settings groups sync | 230 | M | Mindwtr lets users keep theme/AI/calendar settings per device |
| 10 | Task editor layout (visible fields, sections, In-row vs Pop-up, open in Preview/Edit) | 295 | M | Personalisation of the most-used screen |
| 11 | External calendars: per-area visibility, ICS CATEGORIES and feed colours, calendar link on projects. Event → task does not copy the calendar name | 199, 200, 128, (198) | M | Calendar-heavy users |
| 12 | Audio capture inside the app keeps no recording. Only the self-hosted webhook attaches audio | 30 | M | Voice notes are lost unless captured through the server |
| 13 | Localisation: UI languages, RTL, non-English date words | 14, 285, 308 | L | Fixed (js/i18n-extra.js; IX-01..IX-09) |
| 14 | Workspaces (separate libraries) | 241 | L | Personal/Work separation |
| 15 | Obsidian vault integration (TaskNotes export exists, import/sync does not). No local desktop MCP helper. Docker image without the web app | 247, 250, 315 | M–L | Power-user integrations |

## Test notes and caveats

- Browser tests run `file:///home/user/trellis/app/index.html` in local mode with all http(s) requests blocked, so SortableJS, marked and DOMPurify use their fallbacks.
- Mindwtr syntax is now the default quick-add mode. Round-1 capture tests already set `quickAddMode: 'mindwtr'` explicitly, and all of them still pass. The round-2 tests R2-A16 and R2-03 use the default, with no mode set.
- Most round-2 tests drive the real UI: right-click, Playwright mouse drags on the calendar and timeline, the clipboard with Ctrl+V, real file inputs and downloads. A few steps still use small app hooks: `S.sel` for selections, and `TRELLIS_CALENDAR_OVERLAYS` to inject an external event, because ICS feeds are native-only. `mergeSnapshots` is called directly for the pure merge check.
- ZIP imports were tested with archives built by an independent writer (Node `zlib` deflate, plus stored entries), not with the app's own `Zip.write`. The TaskNotes export was unzipped with an independent reader.
- **Observation, not a Mindwtr row:** a task created less than about 150 ms before a reload is lost: reload at 0 ms or 100 ms loses it, at 400 ms it survives. Nothing flushes pending storage writes on `pagehide`. Closing the tab right after a capture could lose that capture. Seen in `dbg2.js` probes, with and without the pinned clock.
- **Corrected false lead:** an early probe suggested calendar URLs also broke after visiting Settings. That came from programmatic navigation while a settings input still had focus (the app skips re-rendering then). It is not counted. Only the fresh-tab/reload failure in row 195 is.
- Server rows ran against a real `server/src/server.js` with a temporary data directory (15 tests). PWA rows ran against a fresh `node scripts/build-web.js pwa` build (4 tests).
- How to reproduce: `NODE_PATH=/opt/node22/lib/node_modules OUT=results-r2.json node run.js` (round-1 suite; it also loads `t-r2.js` unless `ONLY_FILES` is set), `ONLY_FILES=t-r2.js OUT=results-r2x.json node run.js`, `node server-tests.js`, `node pwa-tests.js`, then `python3 gen_r2.py`.
