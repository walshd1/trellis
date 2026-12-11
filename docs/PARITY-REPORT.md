# Trellis ↔ Mindwtr parity audit

> **Superseded: kept for history only. Don't plan from this file.** This audit is from 2026-11-15. Nearly every Partial / Missing row it lists has been built since. The current status is in [`docs/benchmarks/FULL-MINDWTR.md`](benchmarks/FULL-MINDWTR.md) (re-audited over eleven benchmark rounds) and in [`docs/GAP-REAUDIT-2026-12.md`](GAP-REAUDIT-2026-12.md), which checked every open row against the code. As of 2026-12-11 no buildable gap is left; what remains needs native devices, real accounts or human review, or is a won't-fix by design.

Audit date: 2026-11-15 · Trellis branch `feat/sync-and-native` · Mindwtr English docs at `scratchpad/ref/src/mindwtr-web/docs/` (start/, use/, data-sync/, import/, power-users/, plus developers/cloud-api.md for endpoints).

I read Mindwtr's documentation and screenshots for behaviour only. I copied no Mindwtr text, code or artwork. I did not change any Trellis app code.

## Summary

**320 feature rows.** Present counts include the verified and fixed rows. Counts start from the independent re-audit (`docs/PARITY-REAUDIT.md`: 219 Present, 39 Partial, 23 Missing) and add the third pass, which fixed 13 of its rows and re-verified each in the browser (see "Changes since audit" at the end). The original audit had 178 Present, 54 Partial, 50 Missing, 15 Different by design.

| Status | Rows |
|---|---|
| Present | 232 (of which **Verified in browser: 50**, **Present (fixed) since the audit: 46**, **Present (fixed, re-verified): 13**) |
| Partial | 27 |
| Missing | 22 |
| Different by design | 16 |
| Not applicable to a web page | 8 |
| In progress (native) | 15 |

How rows were judged:
- **Present**: I found the implementing code, and it does what the Mindwtr docs describe.
- **Verified**: I also exercised it with Playwright against `file:///<checkout>/app/index.html` in local mode, with example tasks loaded. 42 scripted checks: 39 passed on the first run, and the three that failed passed when re-checked by hand (two failures were mistakes in my check script; the Plan panel shows only in Day and Week views, as the docs describe). A single check can verify several rows. The script is `scratchpad/pw/verify.js` and its results are in `scratchpad/pw/verify-results.json`.
- **Partial**: the feature exists but differs in a way a user would notice. The gap column says how.
- **Different by design**: Trellis does the same job another way, usually through the claude.ai host (dictation, model calls, Gmail, Google Drive, Atlassian connectors).
- **In progress (native)**: the code is in `platform.js`, `desktop/`, `mobile/` or `scripts/build-web.js`, which another agent is still editing. I did not test these.

Findings worth noting before the tables:
- **Bug.** Sections created by the example data and by the importers use a `title` field, but the project view reads `name`, so their section headers show no name. See screenshot 04-project and `ui-flows.js` l.1103 and l.1302 against `ui-project.js` l.244.
- **Biggest structural gaps.** There is no mobile bottom navigation. Focus buries Today's Focus under always-visible filter rows, a time-tracking strip and a Pomodoro panel (Pomodoro is on by default; Mindwtr's is off). The sidebar has 30 entries. Settings is a flat modal with no theme choice.
- **Biggest feature gaps.** Saved Focus filters, token autocomplete, a shared Sort/Group/Details toolbar on all lists, Board search and filters, right-click menus and copy actions, sync encryption, a global Timeline, the Emacs preset, and localisation.
- **Environment caveat.** In this sandbox the CDN scripts (SortableJS, marked, DOMPurify) failed to load. The app fell back gracefully, with no page errors.

## A. Feature parity

Status key: Present (Verified) · Present · Partial · Missing · Different by design · Not applicable to a web page · In progress (native).


### Capture

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 1 | Quick-add input on every list view | Inline add field on list views; new items go to Inbox unless the view implies otherwise | `use/desktop.md` | **Present (Verified)** | ui-base.js renderHead/quickAdd; verify QA-tokens |  |
| 2 | @context, nested @a/b, quoted @"two words" | Adds contexts, slash makes hierarchy | `start/getting-started.md` | **Present** | parse.js QuickAdd.parse; verify QA-tokens |  |

### tag incl. quoted|Adds tags|start/getting-started.md|V|parse.js; verify QA-tokens|

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 3 | +Project, multi-word, +"Quoted" | Assigns to existing project, longest match | `start/getting-started.md` | **Present (Verified)** | parse.js; verify QA-tokens (+Refresh the kitchen) |  |
| 4 | !Area and /area:Name | Assigns to area | `start/getting-started.md` | **Present** | parse.js (node check: !Work resolved) |  |
| 5 | %Person, %"Full Name" | Sets assignee, status unchanged | `use/areas-people.md` | **Present** | parse.js (node check); ui-base.js fieldsFromParsed→ensurePerson |  |
| 6 | /due: /start: /review: | Sets dates; ISO absolute dates | `start/getting-started.md` | **Present** | parse.js (node check) |  |
| 7 | /remind-due:<d> and /remind-start:<d> | Advance reminder at capture; needs timed date; 0m off | `use/desktop.md` | **Present** | parse.js → rel reminders (node check) |  |
| 8 | /energy: /priority: /estimate: (/duration alias) | Sets energy, priority, estimate; 1h30m form | `use/desktop.md` | **Present (Verified)** | parse.js; verify QA-tokens (priority 3, est 45) |  |
| 9 | /note:text and /link:url | Adds description / link | `start/getting-started.md` | **Present** | parse.js (node check) |  |
| 10 | /status tokens (/next /waiting /someday /reference /done /archived /inbox) | Sets status; explicit status wins over start-date rule | `start/getting-started.md` | **Present (Verified)** | verify Explicit-status-wins |  |
| 11 | Backslash escaping (\@ \# …) | Keeps symbol literal | `start/getting-started.md` | **Present** | parse.js (node: "Call \@support") |  |
| 12 | Trailing natural-language date becomes due | Only the end of the text is read; words kept unless Clean up is on (default off) | `use/desktop.md` | **Different by design** | parse.js cleanDates; Settings → Quick add "Clean up date text" | Trellis's default quick-add style is Todoist-like and strips recognised dates; the switch turns it off (Mindwtr defaults to off) |
| 13 | Detect natural-language dates toggle | Setting to keep dates literal | `use/desktop.md` | **Present** | ui-flows.js settings "Detect natural dates" |  |
| 14 | Localized date phrases (de, es, fr, ja, zh…) | Non-English date words detected when UI runs in that language | `use/desktop.md` | **Missing** | no non-English date words in parse.js | Parser is English-only |
| 15 | Day-first numeric dates (26.06., 26.06.2026) | Accepted date formats | `use/desktop.md` | **Present** | parse.js (node: /due:26.06. → 2027-06-26) |  |
| 16 | Live preview chips under capture field, warning chip | Shows what was recognised before saving | `start/getting-started.md` | **Present (Verified)** | main.js input handler → previewChips; verify QA-preview-chips |  |
| 17 | Start date on new capture puts task in Next | Unless a status is chosen; Someday/Waiting lists keep status | `start/getting-started.md` | **Present (Verified)** | core.js createTask(implicitStatus) + Engine.applyEditRules; verify Start-date-clarifies |  |
| 18 | Focus star beside Quick Add | Capture straight into Today's Focus (as Next) | `use/desktop.md` | **Present (fixed)** | ui-interact.js qa-star (Focus star beside quick add); ui-interact.smoke |  |
| 19 | Token autocomplete popup (@ # + ! % /) in capture and title | Suggestion list with arrow keys, Enter/Tab inserts | `use/desktop.md` | **Present (fixed, re-verified)** | ui-interact.js token suggestions in quick add, the task title (#d-title, `data-qa-suggest="apply"`: the accepted token sets its field and leaves the title; unaccepted text stays) and the clarify title; parity3.smoke |  |
| 20 | Add-task dialog keys (Shift+Enter keep open, Ctrl+Enter open editor) | Batch capture and open-in-editor shortcuts | `use/desktop.md` | **Present (fixed)** | ui-layout.js qaKeyIntent + ui-interact.js #qa handler: Enter saves, Shift+Enter saves and keeps destination/sheet open, Ctrl/Cmd+Enter saves and opens the editor; Shift+Enter adds a line only when the text already has several lines; parity2.smoke |  |
| 21 | Paste multi-line → one task per line; blank line keeps one task | Batch create with confirmation | `import/index.md` | **Present (Verified)** | ui-base.js batchAdd, parse.js parseBatch; verify Paste-multiline-batch |  |
| 22 | Import .txt from capture UI | One quick-add line per task | `import/index.md` | **Present** | ui-flows.js openDump "Import .txt file" |  |
| 23 | Mind Sweep guided capture | Prompts across work/home/people/errands/someday | `use/gtd-workflow.md` | **Present (Verified)** | ui-flows.js openSweep; verify Mind-sweep |  |
| 24 | Quick Capture Destination picker | Shows/edits project, section or default Area before saving | `use/desktop.md` | **Present (fixed, re-verified)** | ui-interact.js qa-dest picker: Default, **None** (clears project, section and area; beats title syntax), Inbox, projects, areas; a Section picker appears for a project with sections; parity3.smoke |  |
| 25 | Global quick-add hotkey | System-wide capture window | `use/desktop.md` | **In progress (native)** | platform.js pf-shortcut (Tauri) |  |
| 26 | Tray icon capture / tray count | Background tray with Focus count | `use/desktop.md` | **In progress (native)** | desktop/src-tauri (not verified) |  |
| 27 | Share sheet / share target to Inbox | Share text/links from other apps | `use/mobile.md` | **In progress (native)** | platform.js share-target handler |  |
| 28 | URL-scheme capture (app://capture?title=…) | Deep-link capture and open-feature | `power-users/apple-shortcuts.md` | **In progress (native)** | platform.js trellis://add, trellis://open |  |
| 29 | Audio capture with transcription (cloud or offline Whisper, Smart Parse) | Mic in Quick Add and description | `use/desktop.md` | **Different by design** | parity.js dictation via window.claude.use("dictation"); dictSmart submits | Uses the host's dictation service; no provider choice, offline model or Smart/Transcript mode switch |
| 30 | Save audio attachments | Keep the voice note as attachment | `use/attachments.md` | **Missing** | — |  |
| 31 | Home/lock-screen/macOS widgets | Focus list widgets with quick capture | `use/mobile.md` | **Not applicable to a web page** | — |  |
| 32 | Android tile, voice actions, notification-bar capture, Tasker intents | OS capture surfaces | `use/mobile.md` | **Not applicable to a web page** | — |  |
| 33 | Add Inbox item to a task's checklist | Right-click → Add to checklist…; inbox item trashed; Undo | `use/desktop.md` | **Present (fixed)** | ui-interact.js task menu "Add to checklist…" → picker (cl-pick): unchecked step, Inbox item to Trash, Undo restores both; parity2.smoke |  |
| 34 | Inbox session recap ("Completed in this session") | Collapsed list of items completed from Inbox this session | `use/desktop.md` | **Present** | ui-base.js BODY.inbox (S.sessionDone) |  |

### Clarify

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 35 | Process Inbox guided wizard | Step-by-step GTD questions | `use/gtd-workflow.md` | **Present (Verified)** | ui-flows.js startClarify; verify Clarify-wizard |  |
| 36 | Quick (one-screen) processing mode | Compact alternative to guided | `use/desktop.md` | **Present** | ui-flows.js clarifyMode "quick" |  |
| 37 | Editable title with quick-add tokens; contexts add, status ignored, unknown +project stays | Refine during processing | `use/gtd-workflow.md` | **Present** | ui-flows.js titlePatch (comment l.296) |  |
| 38 | Not actionable → Trash / Someday / Reference / Incubate | Incubate = Someday + review date, returns to clarify | `use/gtd-workflow.md` | **Present** | ui-flows.js stepHTML "No" branch |  |
| 39 | Yes, but not yet → Start later | Next action with start date | `use/gtd-workflow.md` | **Present** | ui-flows.js (choice "Yes, but not yet") |  |
| 40 | More than one step → make project + next action + extra actions back to Inbox | Project from capture | `use/gtd-workflow.md` | **Present (Verified)** | ui-flows.js case "multi"; verify Clarify-more-than-one-step |  |
| 41 | Two-minute rule → Done | Do it now | `use/gtd-workflow.md` | **Present** | ui-flows.js twoMin step |  |
| 42 | Delegate → Waiting For with note/person | Who should do it | `use/gtd-workflow.md` | **Present** | ui-flows.js delegate path |  |
| 43 | Pick contexts/tags, project and section during processing | Organize step | `use/gtd-workflow.md` | **Present** | ui-flows.js contexts/project steps |  |
| 44 | Similar tasks hint (up to 3, incl. completed) | Duplicate warning, offline | `use/gtd-workflow.md` | **Present (Verified)** | ui-flows.js similar; seen in verify Clarify-wizard output |  |
| 45 | Saved links shown/added while processing | Open article before deciding | `use/gtd-workflow.md` | **Partial** | ui-flows.js (links via /link: token) | No explicit "Add link" field in the wizard |
| 46 | Processing step toggles (2-min, project early, contexts, schedule, reference) | Shared settings | `use/desktop.md` | **Present** | ui-flows.js settings "Clarify"; verify Settings-sections |  |
| 47 | Back to clarify (incubated items return on review date) | Shown in processing, stays Someday | `use/gtd-workflow.md` | **Present** | ui-base.js BODY.inbox "Back to clarify"; Engine.clarifyQueue |  |
| 48 | What's the next action? prompt after last project action (quick-add, Save & edit) | Keeps projects alive | `use/gtd-workflow.md` | **Present** | ui-flows.js nextActionPrompt; "Save & edit" present |  |

### Organize / lists

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 49 | Next Actions full available list | Status next, available now | `use/gtd-workflow.md` | **Present** | ui-base.js BODY.next |  |
| 50 | Waiting For list shows person name | Person visible even with details off | `use/desktop.md` | **Present** | ui-base.js BODY.waiting (grouped by assignee); verify Waiting-by-person-notdue |  |
| 51 | Waiting "Not due yet" group by review/start date | Deferred follow-ups folded | `use/weekly-review.md` | **Present (Verified)** | Engine.followUpDue; verify |  |
| 52 | Someday/Maybe list | Incubated ideas | `use/desktop.md` | **Present** | ui-base.js BODY.someday |  |
| 53 | Someday sections (create, delete, group) | Named themes in Someday | `use/gtd-workflow.md` | **Present (Verified)** | ui-base.js form:sdsec; re-verified after blur | Inline add does not re-render until the field loses focus |
| 54 | Move to section… (bulk) and Someday projects in sections | Picker incl. New section; Undo | `use/desktop.md` | **Partial** | main.js bulk "Move to…" lists Someday sections (sd:<id>); ui-detail.js "Someday section" field | Projects still can't be placed in Someday sections (they show under a collapsible Someday projects heading) |
| 55 | Collapsible Projects heading in Someday/Waiting | Project rows within those lists | `use/gtd-workflow.md` | **Present (fixed)** | ui-base.js projectsGroupHTML: collapsible Someday projects / Waiting projects headings |  |
| 56 | Reference list | Notes-first rows and editor | `use/desktop.md` | **Present** | ui-base.js BODY.reference |  |
| 57 | Reference multi-term literal search | All terms anywhere, case-insensitive | `use/desktop.md` | **Present (Verified)** | BODY.reference; verify Reference-multiterm-search |  |
| 58 | Reference "Include archived projects" filter | Find material from closed projects | `use/desktop.md` | **Present (fixed)** | ui-base.js BODY.reference "Include archived projects (n)" switch (off by default); parity2.smoke |  |
| 59 | Reference checklists never complete the item | Tick entries as records | `use/desktop.md` | **Present** | No rule completes a task from its checklist (code check: no steps-complete auto-completion), so Reference checklists are records |  |
| 60 | Group control on all lists (context/area/project/tag) | Per-list grouping incl. Inbox/Waiting/Someday/Reference/Done | `use/contexts-tags.md` | **Present (fixed)** | ui-base.js listToolbarHTML/toolbarList on Inbox, Focus, Next, Waiting, Someday, Reference, History, search and saved filters (incl. tag and completion-date grouping) |  |
| 61 | Per-list remembered grouping and folded groups | Each list remembers its grouping/folds per device | `use/desktop.md` | **Partial** | ui-base.js lpGet/lpSet sort:/group:/details: per view, sidebar folds (trellis-layout-v1 in localStorage) | Grouping, sort and details persist per device; folded group headings (S.ui.expanded) are still in-memory |
| 62 | Done grouping by completion date (Today, Yesterday, Previous 7 days, months) | Log-style grouping | `use/desktop.md` | **Present (fixed)** | ui-views.js BODY.history groups by completion date (Today, Yesterday, Previous 7 days, months) via groupBy("completed"); parity2.smoke |  |
| 63 | Sort control on lists (due, start, review, priority, estimate, title, created, completion) | Sort dropdown per list; per project synced | `use/desktop.md` | **Present (fixed)** | ui-base.js SORTS + ltb-sort on every list toolbar (due, start, review, priority, estimate, title, created, completed) |  |
| 64 | Details toggle (first description line in rows) | Show/hide description preview | `use/desktop.md` | **Present (fixed, re-verified)** | ui-base.js notesLineHTML: with Details on, rows show the first description line as inline Markdown; compact rows hide it; parity3.smoke |  |
| 65 | List density Comfortable/Compact/Condensed + Ctrl+Shift+C | Row density setting and shortcut | `use/desktop.md` | **Present (fixed)** | ui-layout.js adds Condensed to DENSITIES; Settings and list toolbar | Spacious is kept as a fourth option |
| 66 | Drag task onto sidebar status lists (Inbox, Someday, Waiting, Reference, History) | Change status by drop, Undo | `use/desktop.md` | **Partial** | ui-project.js sidebar drop (projects/areas only) | Status lists are not drop targets |
| 67 | Postponement hourglass badge after 3 pushes | Nudge to re-clarify | `use/desktop.md` | **Present** | ui-base.js rowMeta pushCount |  |
| 68 | Copy Title / Copy task details / Ctrl+C on highlighted task | Clipboard actions with toast | `use/desktop.md` | **Present (fixed)** | ui-detail.js Copy title / Copy details / Copy link; ui-interact.js menu copy + Ctrl/Cmd+C |  |
| 69 | Rename task inline from ⋯ menu | Enter saves, Esc cancels | `use/desktop.md` | **Different by design** | main.js F2 opens drawer and focuses title | Title edits happen in the drawer |
| 70 | Right-click context menus on tasks/projects | Task actions, Move to, Dates, Priority panels | `use/desktop.md` | **Present (fixed)** | ui-interact.js context menu (Open, Complete, Focus, Status, Move to project, Dates, Priority, labels, copy, archive, cancel, trash) |  |
| 71 | Ctrl/Cmd-click and Shift-click multi-select | Select without Select mode; range select | `use/desktop.md` | **Present (fixed)** | ui-interact.js Ctrl/Cmd-click toggle and Shift-click range select |  |
| 72 | History with Done and Archived tabs | Short-term log and filed history | `use/desktop.md` | **Present (Verified)** | ui-views.js BODY.history |  |
| 73 | Archived Tasks / Projects switch | Restore reactivates project; delete to Trash | `use/desktop.md` | **Present** | BODY.history "Completed projects" tab; proj-reactivate |  |
| 74 | Open archived task read-only | View notes without restoring | `use/desktop.md` | **Present (fixed)** | ui-detail.js renderDrawer: archived tasks open read-only (inert body + banner) |  |
| 75 | Correct completion timestamp after completing | Click Completed timestamp | `use/desktop.md` | **Present (fixed)** | ui-detail.js d-done-edit (change when a done task was completed) |  |
| 76 | Restore archived task to Inbox | Row restore action | `use/desktop.md` | **Present (Verified)** | ACT hist-restore; verify Archived-restore-to-inbox |  |
| 77 | Trash: restore, delete permanently (confirm), Clear Trash | Deleted tasks and projects | `use/desktop.md` | **Present (Verified)** | ui-views.js BODY.trash; verify Trash-restore-purge-confirm |  |
| 78 | Trash multi-select restore/delete | Select / Select all | `use/desktop.md` | **Present (fixed)** | ui-views.js BODY.trash checkboxes + Select all; main.js trash bulk bar Restore / Delete for good (confirm); Ctrl/Shift-click works; parity2.smoke |  |
| 79 | Trash auto-purge after 90 days | Fixed retention | `use/desktop.md` | **Present (fixed)** | core.js trashDays default 90; migrateDefaults() moves an unchanged 30 to 90 once (never an explicit choice: trashDaysSet); engine.test, parity2.smoke | Still configurable in Settings → Data |
| 80 | Auto-archive Done after N days (default 7, Never) | Lowering the delay archives immediately | `use/desktop.md` | **Present (Verified)** | core.js sweep; verify Auto-archive |  |
| 81 | Archive retention (delete archived after N days, default Never, confirm) | Permanent cleanup policy | `use/desktop.md` | **Partial** | settings archiveRetentionDays (30/90/180/365) | Fixed choices; no confirmation listing eligible items |
| 82 | Cancel task (kept in Archive, marked Cancelled) | Not counted as completed | `use/gtd-workflow.md` | **Present (Verified)** | core.js cancelTask; verify Cancel-task |  |
| 83 | Cancel recurring series | Archive current occurrence, no next | `use/gtd-workflow.md` | **Present** | ui-detail.js d-cancel-series; core.js cancelSeries |  |
| 84 | Cancel project (Closed: Completed or Cancelled; Reactivate restores) | Keeps record | `use/gtd-workflow.md` | **Present** | core.js cancelProject/reactivateProject |  |
| 85 | Bulk actions: status, destination, add/remove tag, add/remove context, delete | Selection action bar | `use/desktop.md` | **Present (Verified)** | main.js renderBulkBar; verify Bulk-select-status |  |
| 86 | Bulk organize dates (Start/Due/Review, Today/Tomorrow) and create destination inline | Mobile bulk organize sheet | `use/mobile.md` | **Present (fixed)** | main.js bulk "Dates…" menu: Due / Start / Review → Today, Tomorrow, In a week, Pick a date, Clear (keeps time of day; Undo); parity2.smoke | Destinations are picked from existing projects/areas (no inline create) |

### Focus

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 87 | Focus dashboard sections in order (Today's Focus, Today, Next Actions, Review Due, Upcoming) | Engage dashboard, not full inventory | `use/desktop.md` | **Present (Verified)** | ui-views.js BODY.focus; Engine.focusSections; verify Focus-section-order |  |
| 88 | Today's Focus star with configurable limit | Limit counts arrived stars only | `use/desktop.md` | **Present (Verified)** | ui-views.js toggleFocus; verify Focus-limit |  |
| 89 | Queued future-start stars | Star in Upcoming; joins on start day; no slot used | `use/gtd-workflow.md` | **Present** | BODY.focus "Queued for later" group | Shown in its own group rather than inside Upcoming |
| 90 | Today section incl. overdue, due today, starting today; Later today group | Time-ordered | `use/gtd-workflow.md` | **Present** | BODY.focus sec.today / sec.laterToday |  |
| 91 | Include tasks starting today in Today (setting) | Synced GTD setting | `use/desktop.md` | **Present** | settings includeStartingToday |  |
| 92 | Default Next Actions order (due-soon, undated, far-future; then priority, start, created) | Focus sort logic | `use/gtd-workflow.md` | **Present** | Engine.sortNext (unverified ordering) |  |
| 93 | Review Due with Mark reviewed / Review in 1 week | Tickler queue | `use/gtd-workflow.md` | **Present** | ACT mark-reviewed, review-week |  |
| 94 | Upcoming 7-day preview with appear date | Includes recurring next dates | `use/gtd-workflow.md` | **Present** | BODY.focus sec.upcoming "Appears …" |  |
| 95 | Focus filters for contexts and tags (include/exclude) | Grouped picker | `use/desktop.md` | **Present (fixed)** | ui-base.js filtersPopHTML: Filters popover with contexts and tags (include/exclude), energy, time |  |
| 96 | Saved Focus filters (chips, All, delete) | Reusable criteria incl. project, priority, energy, estimate | `use/desktop.md` | **Present (fixed, re-verified)** | ui-views.js saved Focus filters as header chips (All + each saved filter; click again to clear), delete in Filters; criteria include project and priority (ui-base.js filterBodyHTML/applyNextFilters); parity3.smoke |  |
| 97 | Task dates filter (Today, 7/14/30 days, All upcoming, Overdue + 7) | Date-range filter | `use/desktop.md` | **Present** | BODY.focus focus-range select |  |
| 98 | Group next actions by (Next Actions only) | Context grouping with No context last | `use/desktop.md` | **Present** | BODY.focus focus-group |  |
| 99 | Focus only / Expand sections (fold others, counts visible) | Section folding with remembered state | `use/gtd-workflow.md` | **Present (fixed, re-verified)** | ui-views.js Focus only folds sections with counts and is remembered per device (lpSet → localStorage, try/catch); parity3.smoke reloads to check |  |
| 100 | Zen / focus mode (hide sidebar, 800px) | Ctrl+\\ | `use/desktop.md` | **Present (Verified)** | main.js body.zen; verify Focus-mode-ctrl-backslash |  |
| 101 | Manual reorder of Today's Focus | Drag grip; synced | `use/gtd-workflow.md` | **Present** | ui-views.js AFTER drag (focusOrder) |  |
| 102 | Relative weekday dates in Focus rows (Today, Tomorrow, weekday) | Exact date on hover | `use/desktop.md` | **Present** | core.js fmtWhen |  |
| 103 | Pomodoro panel (15/3, 25/5, 50/10, one custom) | Optional, off by default | `use/pomodoro-focus.md` | **Present (fixed)** | ui-views.js timerShown(): timer hidden until turned on; Settings → Time | Flowtime/Countdown modes kept as extras |
| 104 | Link timer to task, Mark task done | Optional task link | `use/pomodoro-focus.md` | **Present** | ACT pomo-link, pomo-done |  |
| 105 | Time Spent from linked focus sessions | Single total per task | `use/pomodoro-focus.md` | **Present** | ui-views.js pomoTrack; drawer "Time spent" |  |
| 106 | Play button on task row starts session | Hover play button with session count | `use/pomodoro-focus.md` | **Present** | ui-sp.js row play button (sp-play) |  |
| 107 | Session-end alert switch and collapsible timer | Sound/notification; slim row | `use/pomodoro-focus.md` | **Present (fixed)** | ui-views.js pomo-slim (collapse to a slim row, remembered per device); Settings → Time "Alert when a session ends" |  |

### Projects & sections

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 108 | Projects with tasks, counts in sidebar | Multi-step outcomes | `use/desktop.md` | **Present** | ui-base.js renderSide projectNav; ui-project.js BODY.project |  |
| 109 | Sequential and Parallel flow | Only first available task reaches Focus | `use/desktop.md` | **Present (Verified)** | Engine.laterMap; verify Sequential-per-section |  |
| 110 | Sequential across sections / within sections / Per-section flow labels | Section-level sequencing | `use/desktop.md` | **Present (Verified)** | project flow "seq-section"; ACT pj-sec-flow |  |
| 111 | Later in sequence tasks muted with label | Queued tasks visible in project | `use/gtd-workflow.md` | **Present (Verified)** | rowHTML later-tag (screenshot 04-project) |  |
| 112 | Project status Active, Waiting, Someday, Archived | Status picker | `use/desktop.md` | **Present** | ui-project.js project modal |  |
| 113 | Areas group projects; drag project onto area | Sidebar organisation | `use/desktop.md` | **Present** | ui-project.js area-drop |  |
| 114 | Drag task onto a project in the sidebar | Move with Undo toast | `use/desktop.md` | **Present (fixed, re-verified)** | ui-interact.js §7: mouse rows in every list (Inbox, Next, Focus, project lists…) drag onto a sidebar project (move, Undo toast; archived projects refuse) or onto a sidebar context (shown as drop targets while dragging; adds it), with a dashed drop highlight; keyboard: task menu Move to project / Add context; parity3.smoke (Playwright dragTo + DragEvent) |  |
| 115 | Project tags and tag filter | Filter project list by tag | `use/desktop.md` | **Present (fixed)** | ui-project.js project tags + tag filter on the Projects page |  |
| 116 | References section in project (incl. tag-matched references) | Reference material below tasks | `use/desktop.md` | **Present (fixed)** | ui-project.js listGroups: References include Reference items sharing a project tag; parity2.smoke |  |
| 117 | Project notes / support material | Planning notes | `use/desktop.md` | **Present** | project "Goal"/notes in header |  |
| 118 | Sections: add, rename, delete, reorder, + add task in section | Headings inside a project | `use/desktop.md` | **Present (fixed, re-verified)** | ui-project.js section grip (drag) and ↑/↓ buttons reorder sections; order saved in project.sections; parity3.smoke |  |
| 119 | Columns view of sections with drag between | Side-by-side sections | `use/desktop.md` | **Different by design** | ui-project.js Kanban view (bucket columns) | Kanban uses its own buckets, not sections |
| 120 | Project start and due dates (Timeline span) | Project bars on Timeline | `use/desktop.md` | **Present (fixed, re-verified)** | ui-project.js projectSpan/projBarHTML: a project with start/due gets a thicker bar above its tasks in the project Gantt; new `timeline` route (Extras) with project bars, task bars, today line, day/week/month zoom; parity3.smoke |  |
| 121 | Project review date | Tickler for project review | `use/desktop.md` | **Present** | project reviewAt (ui-flows.js stale/review) |  |
| 122 | Complete project (tasks completed, Completed section, Reactivate) | Header ⋯ menu | `use/desktop.md` | **Present (Verified)** | core.js completeProject; verify Project-complete-reactivate |  |
| 123 | Duplicate project (sections and tasks, fresh copy) | Template projects | `use/reusable-lists.md` | **Present** | core.js duplicateProject |  |
| 124 | Convert project to section of another project | Move simple project into destination; Undo | `use/desktop.md` | **Missing** | — |  |
| 125 | Create project from task (+ turn checklist items into tasks) | Expansion option, original trashed | `use/desktop.md` | **Present** | ui-detail.js d-to-project: checklist items always become tasks of the new project; original trashed with Undo | Always expands (no opt-out switch) |
| 126 | Priority (starred) projects at top of area | Up to five | `use/mobile.md` | **Present** | ui-project.js pj-focus / favourites | No five-project limit |
| 127 | Project colour with Use Area colour inheritance | Override or inherit | `use/areas-people.md` | **Present (fixed)** | ui-project.js project modal "Area" colour choice (inheritColor) follows the area colour when it changes |  |
| 128 | Link calendar event to project | Next scheduled commitment reference | `use/calendar-integration.md` | **Missing** | — |  |
| 129 | Deleting a project keeps its tasks (detached) | No cascading delete | `use/gtd-workflow.md` | **Different by design** | core.js trashProject(withTasks) | Trellis can trash tasks with the project (restorable together) |

### Areas, contexts, tags, people

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 130 | Areas create, rename, colour, delete (tasks kept) | Responsibility buckets | `use/areas-people.md` | **Present** | ui-project.js new-area/edit-area/pj-area-del |  |
| 131 | Area filter Selected → Excluded → Off across views; Inbox unified | Global area switcher | `use/areas-people.md` | **Present (Verified)** | ui-base.js areaFiltered; verify Area-filter-inbox-unified |  |
| 132 | Area switcher control location (sidebar bottom / mobile header) | Single dropdown summary with reset | `use/areas-people.md` | **Different by design** | per-area toggle buttons beside each area heading in the sidebar | No combined area dropdown or All-areas reset |
| 133 | Area keyboard 1–9 and 0 | Switch/clear area filter | `use/keyboard-shortcuts.md` | **Present** | main.js one["0"], digits |  |
| 134 | Contexts view: click to filter, Ctrl-click multi-select, All/Any | Context/tag browser with task list | `use/desktop.md` | **Partial** | ui-flows.js BODY.contexts (manager; click opens search @ctx) | No in-view multi-select or All/Any |
| 135 | Drag task onto a context to add it | Undo toast | `use/desktop.md` | **Missing** | — |  |
| 136 | Parent context includes children | @work matches @work/meetings | `use/contexts-tags.md` | **Present (Verified)** | ui-base.js contextMatch; parse.js Filter; verify Hierarchical-context-filter |  |
| 137 | Context/tag manager (add before use, rename, merge, delete) | Settings → Manage | `use/contexts-tags.md` | **Present** | ui-flows.js BODY.contexts | Lives on its own page, linked from Settings |
| 138 | People manager (notes, reference link, task count → search) | Reusable assignees | `use/areas-people.md` | **Present** | ui-flows.js BODY.people |  |
| 139 | Assigned to field with New Person | Create while assigning | `use/areas-people.md` | **Present** | ui-detail.js d-assignee + ensurePerson |  |
| 140 | person:"Name" search (assignee or @name context) | Combined person list | `use/areas-people.md` | **Present** | parse.js Filter (node check) |  |
| 141 | Saved Context filters (statuses, exclude projects) | Reusable context views and widget lists | `use/contexts-tags.md` | **Partial** | saved filters via query language | No dedicated Context filter UI |
| 142 | Autocomplete includes contexts from completed tasks | Suggestions while typing | `use/contexts-tags.md` | **Present (fixed)** | ui-interact.js autocomplete uses allContexts() (includes contexts on completed tasks) |  |

### Dates & status rules

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 143 | Dates never change status (except Inbox + start → Next) | Status and dates separate | `use/gtd-workflow.md` | **Present** | Engine.applyEditRules |  |
| 144 | Start date defers availability (timed start hides until time) | Defer gate | `use/gtd-workflow.md` | **Present** | Engine.isAvailable / startPassed |  |
| 145 | Someday/Waiting keep status when dated | Ticklers and follow-ups | `use/gtd-workflow.md` | **Present** | Engine.applyEditRules (unverified) |  |
| 146 | Review date tickler | Surfaces in Review Due | `use/gtd-workflow.md` | **Present** | Engine.focusSections reviewDue |  |
| 147 | Relative start lead time follows due date (incl. recurrence) | Offset is source of truth | `use/gtd-workflow.md` | **Present (Verified)** | ui-detail.js relStart; verify Relative-start-follows-due |  |
| 148 | Due date deadline emphasis and overdue styling | Display, sorting pressure | `use/gtd-workflow.md` | **Present** | ui-base.js rowMeta m-over |  |
| 149 | Recurring task without start stays hidden until next date | Different from one-off due tasks | `use/recurring-tasks.md` | **Present** | Engine.surfaceDate; toggleFocus guard |  |
| 150 | Date picker quick suggestions (Today, Tomorrow, +2, +3, Next week, Next month, No date) | Beside month grid | `use/desktop.md` | **Present (fixed, re-verified)** | ui-detail.js quick date picks: Today, Tomorrow, +2 days, +3 days, Next week, Next month, Clear (once set); parity3.smoke |  |

### Recurrence

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 151 | Daily / weekly / monthly / yearly with Repeat every N | Recurrence field | `use/recurring-tasks.md` | **Present (Verified)** | ui-detail.js recurEditor; verify Recurrence-strict-next |  |
| 152 | Weekly weekdays; monthly several days; nth weekday; last weekday (Mon–Fri) | Custom monthly patterns | `use/recurring-tasks.md` | **Present** | recurEditor rec-mmode (days, nth, lastwd) |  |
| 153 | Month-end anchor (31st → last day; 30th returns after Feb) | Anchor day | `use/recurring-tasks.md` | **Present** | recur.js anchorDay; test/recur.test.js |  |
| 154 | Strict (fixed cadence, skip missed on late completion) | Default strategy | `use/recurring-tasks.md` | **Present (Verified)** | recur.js strict; verify Recurrence-strict-next |  |
| 155 | Repeat after completion | Next from completion day | `use/recurring-tasks.md` | **Present (Verified)** | recur.js fluid; verify Recurrence-after-completion |  |
| 156 | Ends: Never / On date / After N (count includes current) | Stop series | `use/recurring-tasks.md` | **Present (Verified)** | Rule.ends; verify Recurrence-ends-after-N |  |
| 157 | Skip this occurrence (fixed schedule only) | Archive without completing, create next | `use/recurring-tasks.md` | **Present (Verified)** | core.js skipOccurrence; verify Skip-occurrence |  |
| 158 | Reset checklist for next occurrence (toggle, default on) | Checklist carry-over control | `use/recurring-tasks.md` | **Present** | Rule.resetChecklist |  |
| 159 | Undated recurring task gets next start from completion day | No deadline added | `use/recurring-tasks.md` | **Present** | recur.js (per CONTRACT) | Unverified in browser |
| 160 | Show future occurrences in Calendar (preview only) | Planning preview | `use/recurring-tasks.md` | **Present** | settings showFutureRecurrence; ui-calendar.js | Global setting, not per task |
| 161 | Complete with actual earlier time affects next date | Right-click complete / long-press Done | `use/recurring-tasks.md` | **Present** | ui-detail.js d-backdate | Only via drawer menu |
| 162 | Recurrence icon visible with details hidden; full description in details | Row icon + description | `use/desktop.md` | **Present** | rowMeta repeat icon with Recur.describe title |  |

### Reminders & notifications

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 163 | Due and start reminders at explicit times | Device notifications | `use/desktop.md` | **Present** | reminders.js checkReminders, remindAtStart/remindAtDue |  |
| 164 | Before-start alert 5/15/30/60 min | Optional lead | `use/desktop.md` | **Present** | ui-detail.js reminder presets (rel-start) |  |
| 165 | Advance due reminder 5m … 1 week | One alert before due time | `use/desktop.md` | **Present** | ui-detail.js presets (rel due) |  |
| 166 | Repeat reminder after due (5–60 min) | Nag until handled | `use/desktop.md` | **Present** | reminders.js repeat-after-due (header comment) | Unverified |
| 167 | Default task reminders Send/Skip; per task Use default/Send/Skip/Start only/Due only | Reminder mode | `use/desktop.md` | **Present** | ui-detail.js remindMode select |  |
| 168 | Morning briefing and evening review digests | Separate switches and times | `use/desktop.md` | **Present** | reminders.js checkDigests; settings digests.morning/evening |  |
| 169 | Weekly review reminder (day/time) | Notification to start review | `use/desktop.md` | **Present** | settings digests.weeklyDay/weeklyTime |  |
| 170 | System notifications | OS-level alerts | `use/desktop.md` | **Partial** | reminders.js sysNotify + in-page alert cards | Only while the page is open; native delivery in progress (platform.js LocalNotifications) |
| 171 | App icon badge (iPhone/iPad) | Count on icon | `use/mobile.md` | **Not applicable to a web page** | — |  |

### Reviews

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 172 | Weekly Review wizard (Inbox, Stale, Calendar, Waiting, Projects, Someday, Complete) | Guided steps; empty steps skipped | `use/weekly-review.md` | **Present (Verified)** | ui-flows.js WEEKLY; verify Weekly-review-steps | A Contexts step appears only in Mindwtr screenshots, not its docs, so it was not added |
| 173 | Stale items (14+ days, inactive projects; future review/start excluded) | Catch drift | `use/weekly-review.md` | **Present** | ui-flows.js stale() |  |
| 174 | Projects step: add next action with quick-add, Save & edit, complete project in review | Without leaving the review | `use/weekly-review.md` | **Present** | ui-flows.js rvProjects |  |
| 175 | Waiting step follows review/start date | Not due yet folded | `use/weekly-review.md` | **Present** | ui-flows.js waitingStep |  |
| 176 | Someday step with Not due yet group | Activate or delete | `use/weekly-review.md` | **Present** | ui-flows.js WEEKLY someday |  |
| 177 | Complete screen: week look-back counts and system status lines | Completed actions, projects moved, estimates/time | `use/weekly-review.md` | **Present** | ui-flows.js rvComplete |  |
| 178 | Share my reflection card (PNG with note) | Optional share image | `use/weekly-review.md` | **Missing** | — |  |
| 179 | Review resumes at saved step | Persisted step | `use/daily-review.md` | **Present** | S.settings.reviewState |  |
| 180 | Daily Review (Today+Calendar, Inbox, Waiting, Focus, Complete) | Lightweight reset; Focus step toggle | `use/daily-review.md` | **Present (Verified)** | ui-flows.js DAILY; verify Daily-review-steps |  |
| 181 | Review page: all tasks with status pills, Daily/Weekly buttons | Review workspace list | `use/desktop.md (screenshot review-workspace.webp)` | **Present (fixed)** | Review overview route (review-home) with Daily/Weekly cards; wizard "Step N of M" progress |  |
| 182 | AI review analysis (Someday, Archive, Break down, Keep) | Suggestions in stale step | `use/weekly-review.md` | **Different by design** | ui-flows.js rv-ai-apply (CAP.sample) | Uses the claude.ai host model, not BYOK |

### Search & filters

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 183 | Global search with / and Ctrl/Cmd+K | Search tasks and projects | `use/desktop.md` | **Present** | main.js "/" focuses #search; Ctrl+K → openPalette (ui-plane.js) |  |
| 184 | Operators status, -status, context, tag, @ # %, assigned, project, location/where, id, due, start, created, OR, leading - negation | Search grammar | `use/desktop.md` | **Present (Verified)** | parse.js Filter.compile; verify Search-operators + node checks |  |
| 185 | Date values today, tomorrow, 7d, 2w, 1m, ISO | Relative dates | `use/desktop.md` | **Present** | parse.js Filter (node: due:<=7d, created:>=30d) |  |
| 186 | Search Filters panel (status, scope, area, due, location, context, tag; include Done/Archived) | Optional text | `use/desktop.md` | **Partial** | operators only | No filter panel; done/archived only via status: |
| 187 | Saved searches in sidebar; delete; own sort | Shortcuts for queries | `use/desktop.md` | **Present (Verified)** | ACT save-search; ui-project.js BODY.savedfilter; verify Saved-search-sidebar |  |

### Calendar

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 188 | Month, Week, Day, Schedule views | Planning surface | `use/calendar-integration.md` | **Present (Verified)** | ui-calendar.js tc-mode; verify Calendar-views |  |
| 189 | Week view 2–7 days | Day-count control | `use/calendar-integration.md` | **Present** | ui-calendar.js tc-days ("Days" select) |  |
| 190 | Timed due markers; date-only in all-day lane | Deadlines vs work blocks | `use/desktop.md` | **Present** | ui-calendar.js calDueHTML |  |
| 191 | Drag to reschedule / resize blocks (5-min snap) | Direct manipulation | `use/mobile.md` | **Present** | calMoveBlock/calResizeBlock |  |
| 192 | Plan next actions panel (Day/Week) | Unscheduled next actions and due-unscheduled | `use/calendar-integration.md` | **Present (Verified)** | calPlanHTML; re-verified in Day/Week |  |
| 193 | Schedule existing or new task with conflict check; earliest free slot | Uses estimate as duration | `use/calendar-integration.md` | **Present** | calFindSlot, calScheduleTask |  |
| 194 | Completed toggle (done tasks on completion day, muted, not draggable) | Look back | `use/calendar-integration.md` | **Present** | tc-done ("Completed" chip) |  |
| 195 | Calendar state in URL (view, date, month) | Bookmarkable windows | `use/calendar-integration.md` | **Missing** | route is just #calendar |  |
| 196 | Remove from calendar (task menu) | Clear schedule | `use/desktop.md` | **Present (fixed)** | ui-interact.js task menu → Dates → "Remove from calendar" (clears the timed block; Undo); parity2.smoke |  |
| 197 | External ICS subscriptions (read-only overlay, cached) | Settings → Integrations → Calendar | `use/calendar-integration.md` | **In progress (native)** | platform.js ICS feeds (apps); parity.js Google Calendar overlay via connector (artifact) | Artifact has Google Calendar only |
| 198 | Create task from an external event | Copies title, time, location, notes | `use/calendar-integration.md` | **Missing** | — |  |
| 199 | Show in Areas for external calendars | Area-scoped calendars | `use/calendar-integration.md` | **Missing** | — |  |
| 200 | ICS CATEGORIES split into calendars, feed colours | Per-category toggles | `use/calendar-integration.md` | **Missing** | — |  |
| 201 | Push tasks to device calendar (one-way) | Dedicated Mindwtr calendar | `use/calendar-integration.md` | **Different by design** | reminders.js "Add reminders to Google Calendar" (connector) | Mirrors reminders, not scheduled/due tasks |
| 202 | Calendar subscription feed from the server (generate, regenerate, revoke) | Read-only .ics of open scheduled tasks | `data-sync/self-hosted-cloud.md` | **Present** | server/src/app.js /v1/calendar-feed, /calendar/:token.ics; server/src/ics.js | Path is /calendar/… not /v1/calendar/… |

### Board & Timeline

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 203 | Board with Inbox, Next, Waiting, Someday, Done columns; drag changes status | Kanban by status | `use/desktop.md` | **Present (Verified)** | ui-views.js BODY.board; verify Board-columns |  |
| 204 | Manual card order per column | Cleared when status changes | `use/desktop.md` | **Present (fixed, re-verified)** | ui-views.js Board: SortableJS when loaded, otherwise an HTML5 drag fallback with an insertion marker that writes pos.board; core.js clearBoardPos clears the manual position on any status change; parity3.smoke (CDN blocked) |  |
| 205 | Board search and quick filters (contexts/tags tri-state, due, projects) | Narrow cards | `use/desktop.md` | **Present (fixed, re-verified)** | ui-views.js boardActions: search + Filters popover (contexts/tags tri-state, due date: Overdue / Today / This week / No due date, project, area); parity3.smoke |  |
| 206 | Timeline: bars start→due coloured by project, today line, zoom day/week/month, drag/resize | Global dated overview | `use/desktop.md` | **Partial** | ui-project.js Gantt view per project / saved filter | A cross-project `timeline` route now exists (project and task bars, today line, day/week/month zoom); still no drag/resize on it and no status filter |
| 207 | Timeline vertical reorder shares project order | Keyboard reordering | `use/desktop.md` | **Missing** | — |  |

### Import, export, backup

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 208 | Export backup (JSON) | Full data file | `data-sync/backup-restore.md` | **Present** | ui-flows.js export-json |  |
| 209 | Restore backup (validate, summary, replace, Undo) | Local replacement | `data-sync/backup-restore.md` | **Present** | ui-flows.js restore-file / restore-undo |  |
| 210 | Merge backup (newer wins, deletions kept) | Combine instances | `data-sync/backup-restore.md` | **Present** | ui-flows.js restore "merge it in" |  |
| 211 | Recovery snapshots list | Roll back import/restore later | `data-sync/backup-restore.md` | **Partial** | Undo immediately after restore/import | No snapshot list |
| 212 | Export Mindwtr CSV / Import Mindwtr CSV | Spreadsheet round trip | `import/mindwtr-csv.md` | **Present** | Importers.toMindwtrCSV; imp-mindwtr |  |
| 213 | Todoist CSV and ZIP import | Projects, sections, labels, subtasks as checklist | `import/todoist.md` | **Partial** | imp-todoist (CSV) | ZIP backups not supported (CSV only). Section names now import and show. |
| 214 | TickTick CSV and ZIP import | Folders → areas, lists → projects | `import/ticktick.md` | **Partial** | imp-ticktick (CSV) | ZIP not supported |
| 215 | DGT GTD JSON and ZIP import | Folders, contexts, checklists | `import/dgt-gtd.md` | **Partial** | imp-dgt (JSON) | ZIP not supported |
| 216 | OmniFocus CSV / JSON / ZIP import | Folders, defer → start, flags | `import/omnifocus.md` | **Partial** | integrations.js OmniFocus CSV/JSON | ZIP not supported |
| 217 | Apple Reminders import | iOS list import | `data-sync/index.md` | **Not applicable to a web page** | — |  |
| 218 | Export as TaskNotes (ZIP of Markdown) | Obsidian TaskNotes plugin | `data-sync/index.md` | **Missing** | — |  |
| 219 | Import preview with counts and warnings; Undo import | Verify or roll back | `import/index.md` | **Present** | ui-flows.js import preview (fl-kpis), undo |  |
| 220 | Generic CSV column mapping | Fallback for other apps | `import/index.md` | **Different by design** | ui-flows.js imp-generic (column mapper) | In-app mapper instead of a CLI conversion script |
| 221 | Attachment orphan cleanup | Manual cleanup in Settings → Data | `use/attachments.md` | **Partial** | server attachments/orphans | No in-app cleanup control |

### Sync

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 222 | Folder / file sync (Syncthing, cloud drive folder) | data.json + attachments in a folder | `data-sync/index.md` | **In progress (native)** | platform.js folder provider (apps only) |  |
| 223 | WebDAV sync (Nextcloud etc.) | BYOS endpoint | `data-sync/webdav.md` | **In progress (native)** | platform.js webdav provider | Apps only; not in the artifact |
| 224 | Self-hosted server sync (GET/PUT /v1/data, server-side merge) | Own sync endpoint | `data-sync/self-hosted-cloud.md` | **Present** | server/ (app.js data routes, merge.js); sync-selfhosted.js trellis-connector |  |
| 225 | Dropbox OAuth sync | App-folder sync | `data-sync/dropbox.md` | **Different by design** | sync.js gdrive provider (Google Drive via connector) | Google Drive instead of Dropbox |
| 226 | iCloud / CloudKit sync | Apple-only native sync | `data-sync/icloud.md` | **Not applicable to a web page** | — |  |
| 227 | Per-item merge with tombstones and delete-vs-live window | Revision-aware LWW; live edit kept within 30 s | `data-sync/index.md` | **Partial** | sync.js mergeSnapshots; server/src/merge.js | Deliberately unchanged: newest operation wins and a tie goes to the delete. Adopting the 30-second live-edit window needs a coordinated client and server merge change |
| 228 | Auto-sync triggers (startup, change, focus, heartbeat, retry backoff) | Background sync schedule | `data-sync/index.md` | **Partial** | parity.js: 5-minute check, sync on page focus (30 s throttle) and 30 s after edits; apps: platform.js driver | The page never syncs on open (connector calls need a click first) and has no retry backoff |
| 229 | Sync status, last sync, history, conflict count | Settings → Sync | `data-sync/index.md` | **Present (fixed)** | parity.js pxSyncHistoryHTML: last 10 sync runs per device (result or error code) |  |
| 230 | Settings sync options (choose groups) | Theme, language, GTD, calendars, AI, filters | `data-sync/index.md` | **Partial** | sync.js settings subset + settingsMeta | Fixed subset; not user-selectable |
| 231 | Sync encryption (passphrase, AES-256-GCM) | End-to-end for file/WebDAV/Dropbox | `data-sync/index.md` | **Present (fixed)** | sync.js Keyring/encryptText: PBKDF2-SHA256 (310k) → AES-256-GCM envelope {format:"trellis-sync-enc", v, kdf, salt, iv, data}; file providers (runFileSync codec) and server providers (runServerSync: client-side merge + If-Match); passphrase never stored, optional "Remember on this device" keeps the derived key; server stores envelopes opaquely (server/src/service.js); sync-crypto.test, server encrypted.test, parity2.smoke | PBKDF2 instead of Argon2id (WebCrypto has no Argon2) |
| 232 | Server REST tasks: list/filter, create, get, patch, delete, complete, archive | Cloud API convenience routes | `developers/cloud-api.md` | **Present** | server/src/app.js tasks routes |  |
| 233 | Server REST projects CRUD | Cloud API | `developers/cloud-api.md` | **Present** | server/src/app.js projects routes |  |
| 234 | Server REST areas and sections | Cloud API | `developers/cloud-api.md` | **Missing** | — | No /v1/areas or /v1/sections |
| 235 | Server search endpoint | GET /v1/search | `developers/cloud-api.md` | **Present** | server/src/app.js search |  |
| 236 | Server capture webhook + capture-only tokens + captureId replay | POST /v1/capture | `power-users/capture-webhook.md` | **Present** | server/src/app.js capture, capture-tokens | Audio multipart not verified |
| 237 | Server attachments and orphan cleanup | /v1/attachments/… | `developers/cloud-api.md` | **Present** | server/src/app.js attachments() |  |
| 238 | Server ETag / If-Match on task and project reads | Optimistic concurrency | `developers/cloud-api.md` | **Present** | server/src/app.js (ETag handling present) |  |
| 239 | Server MCP adapter | AI clients via your server | `power-users/mcp.md` | **Present** | server/src/mcp.js |  |
| 240 | HTTPS required except private hosts | Transport rule | `data-sync/self-hosted-cloud.md` | **Present** | platform.js private-host check (l.31) |  |
| 241 | Workspaces (separate libraries) | Personal/Work switcher | `use/desktop.md` | **Missing** | — |  |
| 242 | Desktop proxy URL | HTTP(S) proxy for sync | `data-sync/index.md` | **Not applicable to a web page** | — |  |
| 243 | Diagnostics / debug logs export | Bug report logs | `data-sync/diagnostics-logs.md` | **Present (fixed)** | parity.js pxDiagnostics: Settings → About → Copy diagnostics (version, platform, storage, sync status and recent runs; no task text) | A summary, not a rolling log file |

### Integrations

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 244 | Email capture (desktop IMAP folder watch) | Each message → Inbox task | `power-users/email-capture.md` | **Different by design** | parity.js px-email-import (Gmail connector, label-based) | Gmail via the host connector instead of IMAP |
| 245 | Email forwarding to self-hosted capture | n8n, Zapier, Power Automate recipes | `power-users/email-capture.md` | **Present** | server POST /v1/capture |  |
| 246 | Apple Shortcuts actions (Capture, Open list, Get tasks) | App Intents | `power-users/apple-shortcuts.md` | **In progress (native)** | platform.js deep links; docs/native.md recipe |  |
| 247 | Obsidian vault tasks (watch, deep links, limited write-back) | Desktop file integration | `power-users/obsidian.md` | **Missing** | — |  |
| 248 | Jira capture (automation email/web request) | One-way capture | `power-users/jira-capture.md` | **Different by design** | integrations.js BODY.jira (Atlassian connector import); server capture | Pull via connector rather than push from Jira automation |
| 249 | Local REST API (desktop, bearer token, full task CRUD) | Scripts on localhost | `power-users/local-api.md` | **In progress (native)** | platform.js "Local capture endpoint" (capture only) |  |
| 250 | MCP server (local SQLite or cloud mode, read-only by default) | AI agent access | `power-users/mcp.md` | **Partial** | server/src/mcp.js (self-hosted) | No local desktop MCP helper |
| 251 | Internal links [[task:id/label]] with picker | Navigational links in notes | `use/markdown-links.md` | **Present** | ui-detail.js linkTaskPicker; parity.js notesMarkdownHTML |  |
| 252 | Deleted link target struck through with Restore | Tombstone-aware | `use/markdown-links.md` | **Present (fixed)** | parity.js notesMarkdownHTML: trashed link targets show a Restore button (md-restore) |  |
| 253 | Copy app link / Copy task ID | mindwtr://open?task=… | `use/markdown-links.md` | **Present (fixed)** | ui-detail.js Copy link and ui-interact.js menu Copy link (#task-<id> deep link) |  |
| 254 | Attachments: files and links on tasks and projects | Copies vs links; drag files onto editor | `use/attachments.md` | **Partial** | ui-detail.js links & files (CAP.assets on claude.ai) | Files need the host asset store; projects have no attachments |
| 255 | Paste image into description | Saved as attachment | `use/attachments.md` | **Missing** | — |  |

### AI

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 256 | AI Clarify (vague task → next action + contexts) | BYOK, on demand | `power-users/ai-assistant.md` | **Different by design** | ui-flows.js cl-ai (CAP.sample) | Host model via claude.ai; no provider settings |
| 257 | AI Breakdown into checklist | Choose what to apply | `power-users/ai-assistant.md` | **Different by design** | ui-detail.js ai-steps / ai-steps-apply | Host model |
| 258 | AI Copilot suggestions (contexts, tags, estimates) | While typing; approval required | `power-users/ai-assistant.md` | **Different by design** | parity.js px-ai-suggest | Host model |
| 259 | BYOK providers (OpenAI, Gemini, Anthropic, OpenAI-compatible local) | Provider, model, base URL, timeouts | `power-users/ai-assistant.md` | **In progress (native)** | platform.js bring-your-own AI (native builds) |  |

### Keyboard shortcuts — Standard preset

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 260 | / open search | Focus search | `use/keyboard-shortcuts.md` | **Present** | main.js one["/"] |  |
| 261 | ? shortcut help (with quick-add table) | Preset-specific sheet | `use/keyboard-shortcuts.md` | **Present (Verified)** | main.js helpModal; verify Shortcut-help-? | The sheet now ends with the quick-add keys and syntax table (qaHelpTable) |
| 262 | gi / gn / gf | Go to Inbox / Next / Focus | `use/keyboard-shortcuts.md` | **Present (Verified)** | main.js two{}; verify Keys-gi-j-e-z |  |
| 263 | j / k move selection; Enter open | Row navigation | `use/keyboard-shortcuts.md` | **Present (Verified)** | main.js kbMove; verify |  |
| 264 | Shift+Enter edit selected | Open in edit mode | `use/desktop.md` | **Different by design** | main.js Enter / F2 open the drawer | The drawer is always editable, so there is no separate edit mode |
| 265 | e mark done/undone | Toggle completion | `use/keyboard-shortcuts.md` | **Present (Verified)** | main.js one.e; verify |  |
| 266 | x select for bulk | Selection | `use/keyboard-shortcuts.md` | **Present (Verified)** | main.js one.x; verify Bulk-select-status |  |
| 267 | S toggle Today's Focus | Focus star | `use/keyboard-shortcuts.md` | **Present** | main.js one.S → toggleFocus |  |
| 268 | F2 rename | Inline rename | `use/keyboard-shortcuts.md` | **Present** | main.js F2 (drawer title) |  |

### delete|Move to Trash|use/desktop.md|P|main.js one["#"]|

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 269 | z and Ctrl/Cmd+Z undo last complete/delete | Undo | `use/keyboard-shortcuts.md` | **Present (Verified)** | S.lastUndo; verify Keys-gi-j-e-z |  |
| 270 | s then i/n/w/s/d/a sets status with undo toast | Status chords | `use/keyboard-shortcuts.md` | **Present (fixed)** | main.js chordStatus: s-chords show an undo toast; parity2.smoke |  |
| 271 | a / o / Insert add task (contextual) | Focus add input | `use/keyboard-shortcuts.md` | **Present** | main.js one.a/o/q/Insert |  |
| 272 | 1–9 area, 0 clear; Shift+A chord | Area filter keys | `use/keyboard-shortcuts.md` | **Present (fixed)** | main.js Shift+A chord then 1–9 / 0 |  |
| 273 | Ctrl+\\ focus mode; Ctrl+Shift+C density | Layout keys | `use/desktop.md` | **Present (Verified)** | main.js; parity.js; verify |  |
| 274 | Ctrl+Alt+S manual sync | Run sync | `use/keyboard-shortcuts.md` | **Present (fixed)** | main.js Ctrl+Alt+S → manualSync() (page provider or app driver) |  |
| 275 | Ctrl/Cmd+C copy highlighted task title(s) | Clipboard | `use/keyboard-shortcuts.md` | **Present (fixed)** | ui-interact.js Ctrl/Cmd+C copies highlighted or selected titles |  |
| 276 | Arrow navigation sidebar → project list → tasks | Pane traversal | `use/keyboard-shortcuts.md` | **Missing** | — |  |
| 277 | Context menu keys (Shift+F10, arrows, Enter, Esc) | Keyboard context menu | `use/keyboard-shortcuts.md` | **Present (fixed)** | ui-interact.js Shift+F10 / Menu key, arrows, → / ←, Enter, Esc |  |

### Keyboard shortcuts — Vim preset

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 278 | Vim j/k, Enter, e edit, x done, dd delete | Vim bindings | `use/desktop.md` | **Present** | main.js vim branch |  |
| 279 | Vim yy / yi copy title / title+description | Clipboard | `use/desktop.md` | **Present** | main.js two.yy/yi |  |
| 280 | Vim l / h pane navigation | Projects pane | `use/keyboard-shortcuts.md` | **Missing** | — |  |

### Keyboard shortcuts — Emacs preset

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 281 | Emacs keybinding preset | Third preset | `use/desktop.md` | **Present (fixed)** | main.js emacsKey: M-n/M-p, C-d, C-k, M-s, M-a, C-s, M-x, C-g, C-/, C-c i/n/f; parity2.smoke | Mindwtr doesn't document its Emacs bindings, so these are Trellis's own |

### Settings

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 282 | Appearance themes (System, Light, Dark, E-Ink, Nord, Dracula, Gruvbox, Sepia, OLED …) | Theme picker | `use/desktop.md` | **Partial** | ui-layout.js applyTheme: System / Light / Dark per device | No extra palettes (E-Ink, Nord, Dracula…) |
| 283 | Font picker | System fonts | `use/desktop.md` | **Not applicable to a web page** | — |  |
| 284 | Density setting | Comfortable / Compact / Condensed | `use/desktop.md` | **Present** | parity.js Appearance section | Spacious instead of Condensed |
| 285 | Language (23 languages) | UI language | `use/desktop.md` | **Partial** | i18n.js, locales/en.json | English only ("More languages coming") |
| 286 | Date format | System or explicit format | `use/mobile.md` | **Missing** | — |  |
| 287 | Week start | Calendar week layout | `use/daily-review.md` | **Present** | settings weekStart |  |
| 288 | Sidebar views (hide entries) | Per-device nav pruning | `use/desktop.md` | **Present (fixed)** | ui-flows.js sidebarHTML "Show in sidebar" (per device; Inbox and Projects fixed) |  |
| 289 | Notifications settings (task reminders, digests, weekly review) | Notification switches | `use/desktop.md` | **Present** | ui-flows.js settings "Reminders" |  |
| 290 | Focus task limit | GTD option | `use/desktop.md` | **Present (Verified)** | settings focusLimit; verify Focus-limit |  |
| 291 | Priorities feature toggle | Show priority flags | `use/desktop.md` | **Present** | settings priorities |  |
| 292 | Time estimates feature toggle (parsing off when disabled) | Optional estimate field | `use/desktop.md` | **Present (fixed)** | Settings → Priorities "Time estimates"; off hides the field and chips and ignores the token (parseQuick/batchAdd) |  |
| 293 | Pomodoro feature toggle with Link timer and Alert switches | Opt-in timer | `use/pomodoro-focus.md` | **Present (fixed)** | Timer off by default; Settings → Time "Link the timer to a task" and "Alert when a session ends" |  |
| 294 | Inbox processing Guided/Quick and step toggles | GTD settings | `use/desktop.md` | **Present** | settings Clarify; verify Settings-sections |  |
| 295 | Task editor layout (visible fields, sections, In-row vs Pop-up, open in Preview/Edit) | Editor customisation | `use/desktop.md` | **Missing** | — |  |
| 296 | Manage Areas / People / Contexts / Tags / Someday sections | One place for metadata | `use/desktop.md` | **Present (fixed)** | ui-flows.js Manage: Contexts & tags, People, Areas and projects, Someday sections |  |
| 297 | Default schedule time | Prefills manual scheduling | `use/daily-review.md` | **Partial** | settings defaultDueTime | Applies to due dates, not scheduling |
| 298 | Clean up quick add text / Detect dates | GTD settings | `use/desktop.md` | **Present** | settings cleanDates/detectDates |  |
| 299 | Keyboard preset selector | Standard / Vim / Emacs | `use/desktop.md` | **Present (fixed)** | ui-flows.js keyPreset: Standard / Vim / Emacs |  |
| 300 | Global quick-add shortcut setting | Change or disable | `use/desktop.md` | **In progress (native)** | platform.js pf-shortcut |  |
| 301 | Launch at startup, tray, close behaviour, window decorations | Desktop window options | `use/desktop.md` | **In progress (native)** | platform.js pf-autostart |  |
| 302 | App lock (biometrics) | Lock on open/background | `use/desktop.md` | **Not applicable to a web page** | — |  |
| 303 | About: version, check for updates, send feedback | About page | `use/desktop.md` | **Present (fixed, re-verified)** | ui-flows.js aboutHTML: version (TRELLIS_BUILD.version, else app/js/core/version.js kept in sync with package.json by scripts/build-web.js), Report a problem (GitHub issues), Check for updates in native builds (platform.js checkForUpdates → latest GitHub release via native HTTP), Releases link on the page; parity3.smoke |  |
| 304 | Settings layout as categorised page | General, Notifications, GTD, Data & Sync, Advanced, About | `use/desktop.md` | **Present (fixed)** | ui-flows.js routed Settings page (#settings/<category>) with 13 categories |  |

### Accessibility & i18n

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 305 | Keyboard focus outlines, aria labels, aria-live toasts | Accessible controls | `use/desktop.md` | **Present** | index.html :focus-visible, aria-* attributes, #toasts aria-live |  |
| 306 | Reduced motion | Respect OS setting | `—` | **Present** | index.html prefers-reduced-motion |  |
| 307 | Screen-reader row actions (swipe equivalents) | Actions menu per row | `use/mobile.md` | **Present (fixed)** | ui-base.js rowHTML per-row "Actions" button (visible on focus) opens the task menu; Shift+F10; parity2.smoke |  |
| 308 | Translations and RTL languages (Arabic, Persian) | Localised UI | `use/desktop.md` | **Missing** | — |  |
| 309 | Localised docs/date parsing | Non-English input | `use/desktop.md` | **Missing** | — |  |

### Platforms

| # | Feature | Mindwtr behaviour | Doc source | Trellis status | Trellis evidence | Gap (for Partial or Missing; notes) |
|---|---|---|---|---|---|---|
| 310 | Desktop app (Windows, macOS, Linux) | Native Tauri app | `start/desktop-installation.md` | **In progress (native)** | desktop/src-tauri |  |
| 311 | Mobile apps (Android, iOS) | Native app | `start/mobile-installation.md` | **In progress (native)** | mobile/ (Capacitor) |  |
| 312 | Web app / PWA (manifest, service worker, offline shell) | Browser install | `power-users/web-app-pwa.md` | **In progress (native)** | scripts/build-web.js (manifest, sw.js) |  |
| 313 | Browser local storage | Origin-scoped data | `power-users/web-app-pwa.md` | **Present** | storage.js fallbackLocalStore (mode "local") |  |
| 314 | Offline use of the page | Works without network | `power-users/web-app-pwa.md` | **Partial** | CDN scripts (Sortable, marked, DOMPurify) fail offline; fallbacks used | Drag on Board/Focus degrades to native DnD; markdown uses fallback renderer |
| 315 | Docker self-hosting | Web app and sync server | `power-users/docker-deployment.md` | **Partial** | server/Dockerfile, docker-compose.yml, Caddyfile | The compose file serves the sync server only (with Caddy for TLS); the web app is not in the image. Not run here (no Docker daemon). |
| 316 | Narrow-window compact navigation | Adaptive layout | `use/desktop.md` | **Present** | index.html @media (max-width:860px) slide-in sidebar |  |
| 317 | Mobile bottom tabs (Inbox, Focus, Capture, Review, Menu) with customisable slots | Core flows one tap away | `use/mobile.md` | **Present (fixed)** | ui-layout.js phone tab bar (Inbox, Focus, Capture, slot, More); Settings → Sidebar "Fourth tab on phones"; parity2.smoke |  |
| 318 | Swipe actions (Done/Focus right; Organize/Dates/Delete left) | Touch gestures | `use/mobile.md` | **Present (fixed)** | ui-interact.js swipe right → Done / Focus (Restore to Inbox when done), left → Organize / Dates / Delete; tray buttons and the row Actions button for keyboard/screen readers; parity2.smoke |  |
| 319 | Long-press for start date / selection | Touch shortcuts | `use/mobile.md` | **Present (fixed, re-verified)** | ui-interact.js long-press (500 ms, touch): in Focus a start-date menu (Today / Tomorrow / Next week / custom, never after the due date; none for a task due today or overdue); in other lists it starts multi-select. The full menu stays on the row's Actions button (visible on touch); parity3.smoke |  |
| 320 | First-launch onboarding (Getting Started project, hints) | Guided start | `start/getting-started.md` | **Partial** | ui-base.js onboarding callout + Load example tasks | Examples instead of a Getting Started project; no contextual hints |

## B. Layout and structure parity

Sources on the Mindwtr side: `shared-assets/screenshots/desktop-focus.png`, `desktop-projects.png`, `desktop-calendar.png`, `mobile-focus.png`, `articles/focus-today-desktop-poster.webp`, `articles/review-workspace.webp`, `articles/weekly-review-desktop-poster.webp`, `tour-clarify.webp`, plus `use/desktop.md` and `use/mobile.md`. I compared structure only: what's on each screen and in what order. I didn't compare colours, artwork or wording.

Trellis screenshots are in `scratchpad/parity-shots/`. Each screen was captured at 1280×860 and 400×860, in light and dark (`NN-screen-<width>-<scheme>.png`, 50 files):
01-focus, 02-inbox, 03-process-inbox, 04-project, 05-task-editor, 06-calendar-month, 07-calendar-week, 08-board, 09-weekly-review, 10-history, 11-settings, 12-contexts, 13-mobile-nav-open (400 px only).
They were taken in local mode with example tasks loaded. Two caveats about these captures:
- The example data contains a reminder that has already passed, so a "Missed" alert card appears in the bottom-right of most shots.
- CDN scripts (SortableJS, marked, DOMPurify) and Google Fonts were blocked in this sandbox, so the shots use fallback fonts and renderers.

### B1. Primary navigation (desktop sidebar)

| | Mindwtr | Trellis |
|---|---|---|
| Top of sidebar | App name and a collapse button. Below them, a **Search** field (Ctrl+K, "tasks, projects, people") and an **Add Task** button | App name only. Search, sync status, help (?) and Settings sit in a **top header bar** |
| Groups (in order) | **Focus**: Focus, Inbox (count). **Lists**: Projects, Someday/Maybe, Waiting For, Reference. **Organize**: Calendar, Review, Contexts, Board (+ optional Timeline). **More/Archive**: History (Done and Archived tabs), Trash. Every group can be collapsed | Ungrouped: Inbox, Focus, My Day, Today, Upcoming, Calendar, Important. **Getting things done**: Next Actions, Waiting For, Someday/Maybe, Reference, Weekly Review, Daily Review, Cycles, Modules, Finish day. **Projects**: an inline tree grouped by area. **Filters**: saved searches. **More**: Contexts & Tags, People, Board, History, Progress, Trash, Jira, Analytics, Stickies, Worklog, Habits, Boards |
| Size | About 14 entries; fits in one screen | **30 entries plus projects**. The sidebar's scroll height is 1481 px in an 860 px window. Groups can't be collapsed and entries can't be hidden |
| Projects/Contexts | A **secondary pane** opens beside the sidebar. It holds the project list with a tag filter, area groups and a collapsible Someday/Waiting section, and it can be collapsed | Projects are listed inline in the sidebar. There is **no Projects index screen** |
| Area filter | A single **"All areas" dropdown** in the sidebar footer: selected, excluded and off states, plus a reset (×) | A small toggle button beside each area heading in the project tree. No combined control and no reset |
| Footer | Settings, plus the sync status and last sync time | None. Settings opens as a modal from the header |

**Recommended changes (keep Trellis's look):**
1. Regroup the sidebar into four collapsible groups that mirror the GTD flow: Focus and Inbox; Lists (Projects, Someday, Waiting, Reference); Organize (Calendar, Review, Contexts, Board); More (History, Trash).
2. Move the Trellis-only views behind one collapsible **Extras** group: My Day, Today, Upcoming, Important, Cycles, Modules, Finish day, Progress, Jira, Analytics, Stickies, Worklog, Habits, Boards.
3. Add a **Sidebar views** setting that hides entries on this device. Inbox and Projects can't be hidden.
4. Merge Weekly Review and Daily Review into one **Review** entry.
5. Add a primary **Add task** button under the brand, or under the search field if search moves into the sidebar.
6. Replace the per-area toggles with a single area switcher in the sidebar footer, next to Settings and the sync status.
7. Add a **Projects index** route listing areas, then projects with their next action. Optionally make it a collapsible secondary pane on wide screens.

### B2. Focus screen

| | Mindwtr | Trellis (01-focus) |
|---|---|---|
| Header controls | Title, "N Next Actions" subtitle, and on the right: **Focus only / Show Top 3**, **Filters** (opens a panel), **Details on/off**, **Group** dropdown | Title and subtitle. Then a time-tracking strip, the quick-add bar and the local-mode banner. Then **three always-visible filter rows** (Contexts chips; Energy and Time chips; Group by, Dates and Focus only). Then a **Pomodoro panel** |
| First content | The **Today's Focus card** comes first, with a count of N/limit and drag handles | Today's Focus starts at about y = 590 px on desktop. At 400 px it is **below the first screen**, under the tracker, quick add, banner, filters and timer |
| Section order | Today's Focus → Today → (Review Due / Next Actions) → Upcoming. Each section has a fold chevron and a count | Today's Focus → Queued for later → Today → Later today → Next Actions → Review due → Upcoming. This matches |
| Row anatomy | Complete check, title, then chips on the right (tag, star, status pill). With Details on, a second line shows project, dates, energy, contexts, estimate and age ("3 days old"). Focus rows mark start with an arrow and due with a calendar icon | Priority-coloured check, title, then a meta line (dates, recurrence, reminders, contexts, tags, priority, estimate, energy, steps, note, project, play button). On the right: a Focus toggle and an **Important** star. Rows have **no status pill and no Details toggle**. Rows carry two star-like controls (Focus target and Important), whereas Mindwtr's star *is* Focus |
| Pomodoro | Off by default. When on, it shows as a collapsible panel | **On by default** and placed above Today's Focus |

**Recommendations:**
1. Put Today's Focus directly under the header.
2. Collapse the chip rows into a **Filters** button with a popover. The popover should cover contexts and tags (include/exclude), energy, time, dates and **saved Focus filters**.
3. Move Group, Focus only and a new **Details** toggle into the header's action area.
4. Default the Pomodoro and time-tracking strip to off, or collapse them to a slim row.
5. Pick one meaning for the star icon so that Focus and Important don't look alike. For example, keep the Focus target icon and show Important as a flag.

### B3. Inbox and processing

Mindwtr (`tour-clarify.webp`):
- A header toolbar with **Select · Sort · Group · Details · Density**.
- The processing panel sits **inline above the list**. Its header shows "Process Item", "N items remaining", a **Guided/Quick** switch, Skip and Close.
- Large decision buttons below the panel.
- The capture field sits between the panel and the list, with a mic button.

Trellis (02, 03):
- The header holds Mind sweep, Paste list and Process inbox. That covers the same set of actions.
- Processing opens a **modal dialog**: "Item 1 of N", a refine field, then choice cards.
- Guided or Quick is set only in Settings.
- The list has no Select, Sort, Group, Details or Density toolbar.

**Recommendations:**
1. Add a Guided/Quick switch and a "N remaining" count to the processing header.
2. Optionally render processing inline above the list on wide screens.
3. Add the shared list toolbar (B10).

### B4. Task editor

Mindwtr:
- A **read-only view first**, then Edit (e). Changes need Save or Cancel.
- Fields are grouped into **Basic, Scheduling, Organization and Details**. Sections are collapsible, and filled ones open automatically.
- Status, Priority and Energy use **pill** controls.
- Date pickers include quick picks (Today, Tomorrow, +2, +3, Next week, Next month, No date).
- Layout is **In-row or Pop-up**. Pop-up uses two columns: Details on the left, properties on the right.
- The header holds a Focus star and a ⋯ menu (Copy title, Copy details, Copy link, Duplicate, Skip, Cancel).

Trellis (05):
- A right-hand **drawer**. It is always editable and saves automatically.
- Fields come in a **single flat label/control grid**, in this order: Status, Assigned to, Project, Kanban column, Area, Priority pills, Due, Start/defer, Start lead, End, Review, Repeat, Reminders, Contexts, Tags, Energy, Estimate, Progress, Colour, Location, Time spent. After the grid come Steps, Notes, Relations, Links & files, Comments and Activity.
- Dates use native date and time inputs with no quick picks.
- The ⋯ menu has Duplicate, Complete as of…, Archive, Cancel, Reset checklist, Create project and Trash. It has **no copy actions**.

**Recommendations:**
1. Keep the drawer, since it's part of Trellis's identity, but group the fields under four collapsible headings: **Basic** (status, project/section, area, focus), **Scheduling** (start, due, review, repeat, reminders, lead), **Organization** (contexts, tags, people, priority, energy, estimate) and **Details** (steps, notes, links/files, relations, activity).
2. Collapse empty sections by default.
3. Add date quick-pick chips.
4. Add Copy title, Copy details and Copy link to the ⋯ menu.
5. Offer a "Show fields" layout setting.

### B5. Project screen

Mindwtr (`desktop-projects.png`):
- **Two panes**. The left pane is the Projects list: + button, tag filter, "Active projects" grouped by area with star, drag handle and next-action preview, and a collapsible Someday/Waiting group.
- The right pane shows the project:
  - A search field.
  - Name and progress ("0/8 done", progress bar), then chips for status, area and flow.
  - Header actions: Details, Duplicate, Archive, Delete.
  - An "Add a task to this project…" field and button.
  - **SECTIONS** with Add Section. Each section header has a title, count, and +, notes, rename and delete icons.
  - References below the sections.

Trellis (04):
- Header: name, chips for area, status and "N open · %", a goal line, Project settings, Edit and ⋯.
- View tabs: List, Gantt, Table, Kanban, Views.
- Quick add.
- A "Flow" select and a Sort button.
- Section groups with rename and delete icons.
- An "+ Add section" field at the bottom, and References.

Differences:
- There's no projects list pane or index.
- There's no progress bar.
- Section headers have no per-section **+ add task** or notes icon. The add-section control is at the bottom rather than in a Sections header.
- **Section names are blank** for example and imported projects (bug: `title` vs `name`).
- Trellis adds Gantt, Table and Kanban views, which Mindwtr handles with a Columns toggle and a global Timeline.

**Recommendations:**
1. Fix the section-name bug.
2. Add a per-section + button and notes.
3. Add a thin progress bar under the title.
4. Add the Projects index or pane from B1.
5. Keep the extra view tabs, but label Kanban-by-section as "Columns" when the board's buckets are the project's sections.

### B6. Review

Mindwtr (`review-workspace.webp`, `weekly-review-desktop-poster.webp`):
- **Review** is a sidebar page: a task list filtered by **status pills** (All, Inbox, Next, Waiting, Someday, Done), a Sort/Group/Select/Details toolbar, and **Daily Review** and **Weekly Review** buttons.
- The weekly wizard opens as a **modal stepper**. It shows a step title with "Step N of 8", a progress bar and step chips: Process Inbox, Stale items, Review Calendar, Waiting For, **Contexts**, Review Projects, Someday/Maybe, All Done. Back and Next Step sit in the footer.

Trellis (09):
- The wizard is a full page reached from two sidebar entries.
- Step chips: Inbox, Stale items, Calendar, Waiting For, Projects, Someday/Maybe, Complete. These are the same as Mindwtr's except that the **Contexts** step is missing.
- Next sits at the bottom.
- There is no Review overview page.

**Recommendations:**
1. Add a single Review route with status-pill filters and Daily/Weekly buttons.
2. Keep the wizard but add a "Step N of M" label and a progress bar.
3. Consider a Contexts step that lists contexts with counts so stale ones can be cleaned up.

### B7. Calendar

Mindwtr:
- Views: Day, Week (2–7 days), Month and Schedule.
- The header holds date navigation and a **Completed** toggle.
- In Day and Week, a **Plan next actions** side panel can be collapsed.
- Deadline markers appear on timed slots, and date-only items sit in an all-day lane.
- The current view and date are kept in the URL.

Trellis (06, 07): the structure matches.
- View switcher (Month, Week, Day, Schedule) and a Days select.
- Completed toggle, Plan toggle and side panel.
- An all-day lane.
- Extras: daily capacity under each day and "Flow my day".

Differences:
- A quick-add bar sits above the calendar; Mindwtr has none there.
- The view and date are not kept in the URL.
- External ICS feeds are only available in the native builds.

**Recommendation:** put the view and date in the hash (`#calendar/week/2026-11-15`).

### B8. Board

Mindwtr:
- Five status columns.
- A **search field** and a **filter button**: tri-state context and tag chips, due date, project, Clear filters.

Trellis (08):
- The same five columns with drag between them.
- **No search and no filters.**
- The quick-add bar defaults new tasks to Inbox.

**Recommendation:** add a board toolbar with search and a filter popover, reusing the Focus filter component.

### B9. Settings

Mindwtr:
- A Settings **page** with categories: **General** (Appearance/theme, Font, Density, Language, Sidebar views, Input/global shortcut), **Notifications**, **GTD** (Auto-archive, Focus limit, Features, Inbox processing, Task editor layout, Manage), **AI assistant**, **Integrations** (Calendar), **Data & Sync** (backend, settings sync, backup, import, archive retention, workspaces), **Advanced** (keyboard and window, privacy/app lock, network) and **About**.
- On mobile it's a stacked list of the same categories.

Trellis (11):
- A **modal** with about 20 accordion sections in one column, in this order: Quick add, Priorities, Focus, Clarify, Lifecycle, Reminders, Pomodoro, Calendar, Contexts/tags/people, Daily goal, Data, Import and export, Integrations, Time tracking, Sync, Appearance and language, AI assistant, Email capture, Google Calendar, plus platform sections.
- Appearance comes 16th and offers only density and language. **There is no theme choice.**

**Recommendation:** turn Settings into a routed page (`#settings/<category>`) with a category list: a left rail on desktop, and a list that drills into each category on mobile. Map the existing sections into these categories:
- **General**: Appearance with a theme picker (System, Light, Dark), density, language, sidebar views.
- **Notifications**: reminders and digests.
- **GTD**: Focus, Clarify, Quick add, Lifecycle, Pomodoro, Priorities, Daily goal, Manage.
- **Calendar**.
- **AI**.
- **Integrations**: Jira, email, Google Calendar.
- **Data & Sync**: backup, import/export, sync.
- **Advanced**: keyboard preset.
- **About**.

### B10. List chrome and density

Mindwtr puts the same control row on every task list: **Select · Sort · Group · Details · Density**. Density can be Comfortable, Compact or Condensed.

Trellis:
- The control row exists only partly, and only on Next and Focus (chips plus Group).
- Density is Comfortable, Compact or Spacious, set in Settings and cycled with Ctrl+Shift+C.

**Recommendation:** build one reusable list-toolbar component and use it on Inbox, Next, Waiting, Someday, Reference, History, contexts and saved filters. Rename or add a "Condensed" (single-line) density.

### B11. Mobile navigation (400 px)

Mindwtr:
- A **bottom tab bar**: Inbox, Focus, a raised **+ Capture** button, Review (customisable, for example Projects) and **Menu**. Menu holds Board, Calendar, Projects, Contexts, Waiting, Someday, Reference, History, Trash and Settings.
- The header has the area switcher at top left, the screen title and search.
- Rows use swipe actions and long-press for selection or start date.

Trellis (13-mobile-nav-open, 01-focus-400):
- A hamburger button opens a full-height slide-in sidebar with the same 30+ entries. There is no bottom bar, no swipe and no long-press.
- The header holds the search field, sync dot and Settings.
- The Missed-reminder alert card covers about a quarter of the screen over the content and the nav drawer.

**Recommendations:**
1. At 600 px or narrower, add a fixed bottom bar with five slots: Inbox, Focus, a central Capture button that opens quick add as a bottom sheet, Review, and **More** (opens the existing drawer). Respect `env(safe-area-inset-bottom)`.
2. Let users pick the fourth slot.
3. Move alert cards into a compact banner above the bottom bar.
4. Add swipe actions later (M).

## C. Prioritized fix list

Effort: S is under half a day, M is one to three days, L is more than three days. Ordered by user impact on GTD parity, with layout and features mixed.

| # | Fix | Type | Effort | Why |
|---|---|---|---|---|
| 1 | Create sections with `name`, not `title`, in example data and **all importers** (ui-flows.js l.1103, l.1302), and migrate stored sections that have only `title` | Bug | S | Sections from imports (Todoist) and the examples show blank headers |
| 2 | Mobile bottom tab bar (Inbox, Focus, + Capture sheet, Review or a custom slot, More), with alerts docked above it | Layout | M | Mindwtr's core mobile navigation. Trellis has only a hamburger drawer with 30 entries |
| 3 | Rework the Focus screen: Today's Focus first; one **Filters** popover (contexts and **tags** include/exclude, energy, time, dates) and header toggles (Focus only, Details, Group); Pomodoro and time-tracking strip off or collapsed by default | Layout | M | At 400 px Today's Focus sits below the first screen |
| 4 | Regroup the sidebar (Focus / Lists / Organize / More), move Trellis extras into a collapsible **Extras** group, make groups collapsible, add a **Sidebar views** setting, merge Weekly and Daily Review into one Review entry, add an Add task button | Layout | M | 30 entries in a 1481 px-tall sidebar against Mindwtr's ~14 |
| 5 | Settings as a routed, categorised page (General, Notifications, GTD, Calendar, AI, Integrations, Data & Sync, Advanced, About) with a **theme picker** (System, Light, Dark) using the existing `[data-theme]` tokens | Layout and feature | M | 20 flat accordions; no manual light or dark choice |
| 6 | Group the task drawer fields under Basic, Scheduling, Organization and Details; add date quick-pick chips; add Copy title, Copy details and Copy link to the ⋯ menu | Layout and feature | M | Matches Mindwtr's editor structure and adds the missing copy actions |
| 7 | Shared list toolbar (Select, Sort, Group incl. tag and completion date, Details, Density) on every task list; Done grouped Today / Yesterday / Previous 7 days / month | Feature | M | Sort and Group exist only on some views |
| 8 | **Saved Focus filters** (named criteria chips; All clears) | Feature | M | Missing |
| 9 | Token autocomplete in quick add and the title (@ # + ! % /), a Focus star in quick add, and a destination picker | Feature | M | Capture ergonomics |
| 10 | Review overview route (status pills, Daily and Weekly buttons); wizard with "Step N of M" and a progress bar; optional Contexts step | Layout | S–M | Mindwtr's Review screen structure |
| 11 | Board search and filter popover (reuse #3) | Feature | S | Missing |
| 12 | Right-click task menu, Ctrl/Cmd-click and Shift-click multi-select, Ctrl+C copy titles | Feature | M | Desktop interaction parity |
| 13 | Projects index or secondary pane (areas, tag filter, Someday/Waiting group), project progress bar, per-section + add task, project tags | Layout and feature | M | Mindwtr's project layout |
| 14 | Trash: 90-day default, multi-select restore/delete; editable completion timestamp on done tasks; read-only archived view | Feature | S | Data lifecycle parity |
| 15 | Sync encryption (passphrase, AES-GCM via WebCrypto) for the Drive, WebDAV and folder providers | Feature | L | Missing; it is Mindwtr's privacy story for file backends |
| 16 | Global Timeline view across projects (status filter, zoom, drag and resize) | Feature | M–L | Gantt exists only per project or filter |
| 17 | Server: `/v1/areas` and `/v1/sections` CRUD; alias `/v1/calendar/:token.ics` | Feature | S | Cloud API parity |
| 18 | Area switcher dropdown in the sidebar footer with an All-areas reset | Layout | S | Mindwtr's area filter pattern |
| 19 | Defaults: Clean up date text off, Pomodoro off, Trash 90 days, density named Condensed | Behaviour | S | Matches Mindwtr's documented defaults |
| 20 | Calendar view and date in the URL hash; Create task from an external event | Feature | S | Bookmarkable planning windows |
| 21 | Emacs preset; Ctrl+Alt+S sync; Shift+F10 menu; quick-add table in the ? sheet; undo toast on s-chords | Feature | S–M | Keyboard parity |
| 22 | Convert project to section; checklist-to-tasks option when creating a project from a task; Add Inbox item to checklist | Feature | M | Missing project tools |
| 23 | Fix inline add forms that don't re-render until the field loses focus (Someday section add) | Bug | S | The list looks unchanged after pressing Enter |
| 24 | Localisation: more UI languages and non-English date parsing | Feature | L | English only |
| 25 | Mobile swipe actions and long-press menus | Feature | M | Touch parity |

## Changes since audit

Two parity passes on `feat/sync-and-native` closed 60 Partial/Missing rows (56 now **Present (fixed)**, 2 re-judged **Present**, 2 **Different by design**); each row says why.

- **Pass 1 (layout and interaction):** blank section names; phone tab bar and capture sheet; sidebar regroup, folding and "Show in sidebar"; Focus Filters popover with tags, saved Focus filters, Details toggle, timer off by default; shared list toolbar (sort, group, details, density incl. Condensed); routed Settings page with theme; Review overview and wizard progress; docked reminder cards; Board search and filters; editor groups, quick date picks, copy actions, editable completion time; quick-add autocomplete, Focus star and destination picker; context menu, long-press, Ctrl/Shift multi-select, Ctrl+C/A; Projects page with progress, tags and reorder; per-section add.
- **Pass 2 (this change):**
  - **Sync encryption** (row 231): passphrase → PBKDF2-SHA256 (310,000 iterations) → AES-256-GCM via WebCrypto, envelope `{format:"trellis-sync-enc", v:1, kdf, salt, iv, data}`. Works for the Drive/WebDAV/folder file providers (`runFileSync` codec) and the self-hosted server (`runServerSync`: pull → decrypt → merge on the device → encrypt → PUT with If-Match, retry on 412). The passphrase is never stored or synced; derived keys stay in memory, or on the device only with "Remember on this device" (with a warning). A wrong passphrase reports clearly and writes nothing; a locked device pauses auto-sync. The server stores encrypted envelopes as-is without merging (If-Match required once data exists, 428/412 otherwise), refuses plain uploads over encrypted data without If-Match (409), and answers 409 on routes that need task data. Documented in `server/README.md`.
  - Trash: 90-day default with a one-time migration only for users who never changed it; multi-select restore/delete.
  - Quick add: Ctrl/Cmd+Enter saves and opens the editor, Shift+Enter saves and keeps the field open (new line only when the text already has several lines).
  - Bulk "Dates…" (due/start/review) and bulk move into Someday sections; task-menu Dates panel with "Remove from calendar"; Add Inbox item to a checklist.
  - Swipe actions on phone rows (right: Done/Focus; left: Organize/Dates/Delete) with a per-row Actions button and Shift+F10 as the accessible alternative; choosable fourth phone tab.
  - List toolbar on saved-filter pages and History; Done grouped by completion date; Focus only folds sections with counts.
  - Keyboard: Emacs preset, Ctrl+Alt+S, Shift+A chord, undo toast on s-chords, quick-add table in the ? sheet.
  - Settings: Time estimates toggle, timer link/alert switches and collapsible timer, Manage links for areas and Someday sections, sync history, Copy diagnostics.
  - Waiting/Someday project headings (collapsible), Reference "Include archived projects", tag-matched project references, project colour that follows its area, Restore on struck-through links.
- **Left open on purpose:** localisation (rows 14, 285, 308, 309: needs translators); native-only features (170, 198–200, 247, 250); host asset store limits (30, 254, 255); the merge tie rule (227: needs a coordinated client and server change); a Contexts review step (172: shown only in Mindwtr screenshots, not documented); larger features not yet scheduled (66, 81, 124, 128, 134, 135, 141, 178, 186, 195, 206, 207, 211, 213–218, 221, 230, 234, 241, 276, 280, 286, 295, 297, 320).
- Tests: `app/test/parity2.smoke.js` (65 checks), `app/test/sync-crypto.test.js`, `server/test/encrypted.test.js`.
- **Re-audit (`docs/PARITY-REAUDIT.md`):** moved 10 "Present (fixed)" rows and 3 plain "Present" rows to Partial, row 114 to Missing, and row 315 to Partial (the compose file serves the sync server only).
- **Pass 3 (re-audit fixes, re-verified in the browser by `app/test/parity3.smoke.js`, 78 checks):** title-field token suggestions in the editor and clarify (19); capture destination Section and None (24); first description line under the title with Details on (64); saved Focus filters as header chips, with project and priority criteria (96); Focus only remembered per device (99); drag task rows onto sidebar projects and contexts (114); section reorder by grip or ↑/↓ (118); project bars in the Gantt and a cross-project Timeline route (120, and part of 206); +2 / +3 day picks (150); Board manual order without SortableJS, cleared on status change (204); Board due-date filter (205); About version, Report a problem, Check for updates (303); long-press selects in lists and sets a start date in Focus, with the menu on the Actions button (319). Row 213's gap text updated (only ZIP is left). Summary: 232 Present, 27 Partial, 22 Missing.
