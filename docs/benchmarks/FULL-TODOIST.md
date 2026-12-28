# Todoist — full benchmark, Round 11

| | |
|---|---|
| Tool | Todoist |
| Source basis | knowledge-based (Todoist help-centre behaviour from memory; network blocked) + Trellis code at e00e7ca3 |
| Date | 2026-12-03 |
| Trellis commit | e00e7ca3 (branch feat/sync-and-native), frozen copy |
| Round | Round 11 (auditor a11-e) |
| Previous report | docs/benchmarks/FULL-TODOIST.md (round 10: 151 rows, Present 141, Partial 3, Missing 2, Different 2, N/A 1, Native 2 → 95.3% (96.3% incl. partial), 4 bugs) |

Auditor a11-e re-tested every row on a frozen copy of e00e7ca3 (`git archive`, app/vendor copied, node_modules linked), Missing/Partial rows first, then the rest. Nothing under the repository root was changed.

- Browser: Playwright Chromium, one browser at a time, a fresh context per test, 1280×860 (phone rows also at 400×860, dark where relevant), clock pinned to 2026-11-16 10:00 unless the test needs real time. Any page error fails the test.
- The page's three CDN libraries (Sortable, marked, DOMPurify) are answered from the app's own vendored copies (tree/app/vendor) and KaTeX 0.16.9 from the npm package copy whose SRI hash matches; every other outside request is aborted.
- Server rows ran against the copy's real Trellis Sync server (server/src/server.js) as a child process. Accounts are local fakes written for this audit (t/fakes.js): an SMTP sink, a webhook receiver, a Google OAuth + Calendar v3 fake (PKCE, token refresh, events), a Microsoft Graph fake, a Web Push service that decrypts RFC 8291 payloads with the server's own key, and an OpenAI-compatible AI endpoint (chat + transcription).
- Installed-app rows ran against the PWA build dist/web-pwa served over http by the frozen copy's sync server with the service worker on (offline reload, share target, file handler via launchQueue, shortcuts, notification actions, Background Sync, Document Picture-in-Picture).
- Single runner: `NODE_PATH=/opt/node22/lib/node_modules node t/run.js [id-regex]` → t/results.json (test id → rows, pass, message); `node t/gen.js` writes this report and t/results-rows.json (row id → status, pass/fail, messages).

## Score

| Status | Rows |
|---|---|
| Present | 142 |
| Partial | 5 |
| Missing | 1 |
| Different by design | 1 |
| N/A (web) | 1 |
| Native — not testable here | 1 |
| **Total rows** | **151** |

**Coverage = Present ÷ (rows − N/A − Native) = 142 ÷ 149 = 95.3%**  
**Coverage incl. partial = (Present + 0.5 × Partial) ÷ 149 = (142 + 0.5 × 5) ÷ 149 = 97.0%**  
Round 10: 151 rows, Present 141, Partial 3, Missing 2, Different 2, N/A 1, Native 2 → 95.3% (96.3% incl. partial), 4 bugs.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Diff. by design | N/A (web) | Native | Coverage | incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick add | 20 | 19 | 1 | 0 | 0 | 0 | 0 | 95.0% | 97.5% |
| Dates | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Recurring | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders | 7 | 5 | 1 | 0 | 0 | 1 | 0 | 83.3% | 91.7% |
| Views | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Projects | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Collaboration | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Sections | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Sub-tasks | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Priorities | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Labels | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Filters | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Comments | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| History | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Productivity | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Templates | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 11 | 8 | 1 | 1 | 1 | 0 | 0 | 72.7% | 77.3% |
| Keyboard | 6 | 5 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Platform | 6 | 4 | 2 | 0 | 0 | 0 | 0 | 66.7% | 83.3% |
| Customisation | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Full table

Evidence: test id, ✓ passed / ✗ failed in the final run, and where it lives (file:test). All scripts are in this folder's t/ (runner t/run.js, results t/results.json, per row t/results-rows.json).

| # | Group | Feature | Source | Status | Evidence | Gap note |
|---|---|---|---|---|---|---|
| 1 | Quick add | Quick Add composer reachable from any view (q / + button) | knowledge-based | Present | TDA-01 ✓ (t/td-a.js:T("TDA-01")) |  |
| 2 | Quick add | Natural-language dates ("tomorrow", "in 3 days", "next fri") | knowledge-based | Present | TDA-02 ✓ (t/td-a.js:T("TDA-02")) |  |
| 3 | Quick add | Natural-language times ("at 5pm", "17:00") | knowledge-based | Present | TDA-02 ✓ (t/td-a.js:T("TDA-02")) |  |
| 4 | Quick add | Recognised tokens highlighted inline while typing | knowledge-based | Present | TDA-05 ✓ (t/td-a.js:T("TDA-05")) |  |
| 5 | Quick add | #Project files the task in an existing project | knowledge-based | Present | TDA-03 ✓ (t/td-a.js:T("TDA-03")), TDA-04 ✓ (t/td-a.js:T("TDA-04")) |  |
| 6 | Quick add | Unknown #Name creates that project (uncertain) | knowledge-based | Present | TDA-03 ✓ (t/td-a.js:T("TDA-03")) |  |
| 7 | Quick add | "#Project /Section" puts the task in that section | knowledge-based | Present | TDA-03 ✓ (t/td-a.js:T("TDA-03")) |  |
| 8 | Quick add | @label adds labels | knowledge-based | Present | TDA-02 ✓ (t/td-a.js:T("TDA-02")) |  |
| 9 | Quick add | p1–p4 set priority | knowledge-based | Present | TDA-02 ✓ (t/td-a.js:T("TDA-02")) |  |
| 10 | Quick add | +name assigns the task to a collaborator | knowledge-based | Partial | TDA-07 ✓ (t/td-a.js:T("TDA-07")), TDG-06 ✓ (t/td-g.js:T("TDG-06")) | Full names work ("+Ann Lee" assigns the space member, Ann's device lists it under Assigned to me). "+Ann" for member "Ann Lee" still assigns nobody and drops the name from the title (round-10 bug 3, still there); Todoist suggests collaborators after +. |
| 11 | Quick add | "!" token adds a reminder (!3pm, !30 min before) | knowledge-based | Present | TDA-06 ✓ (t/td-a.js:T("TDA-06")) |  |
| 12 | Quick add | {date} sets a deadline separate from the date | knowledge-based | Present | TDA-02 ✓ (t/td-a.js:T("TDA-02")) |  |
| 13 | Quick add | "for 45 min" / "for 1h 30m" sets a duration | knowledge-based | Present | TDA-02 ✓ (t/td-a.js:T("TDA-02")) |  |
| 14 | Quick add | Description line in the composer | knowledge-based | Present | TDA-06 ✓ (t/td-a.js:T("TDA-06")) |  |
| 15 | Quick add | Pasting several lines offers one task per line | knowledge-based | Present | TDA-06 ✓ (t/td-a.js:T("TDA-06")) |  |
| 16 | Quick add | Click a highlighted token to keep it as plain text | knowledge-based | Present | TDA-05 ✓ (t/td-a.js:T("TDA-05")) |  |
| 17 | Quick add | Setting to turn off smart date recognition | knowledge-based | Present | TDA-05 ✓ (t/td-a.js:T("TDA-05")) |  |
| 18 | Quick add | Typing # or @ suggests projects / labels | knowledge-based | Present | TDA-03 ✓ (t/td-a.js:T("TDA-03")) |  |
| 19 | Dates | Date picker with Today / Tomorrow / Next week / No date and a calendar | knowledge-based | Present | TDB-01 ✓ (t/td-b.js:T("TDB-01")) |  |
| 20 | Dates | Time zone per task (floating or fixed) | knowledge-based | Present | TDB-02 ✓ (t/td-b.js:T("TDB-02")) |  |
| 21 | Dates | Separate date and deadline, both shown | knowledge-based | Present | TDB-01 ✓ (t/td-b.js:T("TDB-01")) |  |
| 22 | Dates | Timed tasks with a duration shown as a block in calendar layouts | knowledge-based | Present | TDB-03 ✓ (t/td-b.js:T("TDB-03")) |  |
| 23 | Dates | One-click Reschedule of all overdue tasks in Today | knowledge-based | Present | TDB-04 ✓ (t/td-b.js:T("TDB-04")) |  |
| 24 | Dates | Smart reschedule suggestions (days by load) | knowledge-based | Present | TDB-04 ✓ (t/td-b.js:T("TDB-04")) |  |
| 25 | Recurring | Recurring phrases in Quick Add | knowledge-based | Present | TDB-05 ✓ (t/td-b.js:T("TDB-05")) |  |
| 26 | Recurring | Complex patterns: every 2nd tue, last day, weekday, every 3 months | knowledge-based | Present | TDB-05 ✓ (t/td-b.js:T("TDB-05")) |  |
| 27 | Recurring | "every!" schedules from completion | knowledge-based | Present | TDB-05 ✓ (t/td-b.js:T("TDB-05")), TDB-06 ✓ (t/td-b.js:T("TDB-06")) |  |
| 28 | Recurring | "starting", "until", "for N times" bound the series | knowledge-based | Present | TDB-05 ✓ (t/td-b.js:T("TDB-05")) |  |
| 29 | Recurring | Completing a recurring task moves it to the next date | knowledge-based | Present | TDB-06 ✓ (t/td-b.js:T("TDB-06")) |  |
| 30 | Recurring | Skip one occurrence / complete forever | knowledge-based | Present | TDB-06 ✓ (t/td-b.js:T("TDB-06")) |  |
| 31 | Reminders | Reminder at a date and time, shown when due | knowledge-based | Present | TDB-08 ✓ (t/td-b.js:T("TDB-08")), TDP-05 ✓ (t/td-p.js:T("TDP-05")) |  |
| 32 | Reminders | Relative reminder ("15 min before") that fires | knowledge-based | Present | TDB-08 ✓ (t/td-b.js:T("TDB-08")) |  |
| 33 | Reminders | Automatic default reminder for timed tasks | knowledge-based | Partial | TDB-09 ✓ (t/td-b.js:T("TDB-09")) | "Remind at a timed due date" is on by default, but Todoist-style quick add stores "tomorrow 3pm" as a timed planned date, and that gets no automatic reminder; only a timed deadline (due) does (TDB-09). A timed due alone is pushed but not e-mailed or posted to Slack. |
| 34 | Reminders | Location reminders | knowledge-based | N/A (web) | — | PWA: no (no background geofencing). |
| 35 | Reminders | Push notifications on every device, app closed | knowledge-based | Present | TDG-03 ✓ (t/td-g.js:T("TDG-03")) |  |
| 36 | Reminders | E-mail reminders / daily digest | knowledge-based | Present | TDG-03 ✓ (t/td-g.js:T("TDG-03")) |  |
| 37 | Views | Inbox as the default capture list | knowledge-based | Present | TDC-01 ✓ (t/td-c.js:T("TDC-01")) |  |
| 38 | Views | Today: overdue first, then today | knowledge-based | Present | TDC-01 ✓ (t/td-c.js:T("TDC-01")) |  |
| 39 | Views | Upcoming: tasks day by day | knowledge-based | Present | TDC-01 ✓ (t/td-c.js:T("TDC-01")) |  |
| 40 | Views | Calendar layout (month / week) for scheduled tasks | knowledge-based | Present | TDC-02 ✓ (t/td-c.js:T("TDC-02")) |  |
| 41 | Views | Drag tasks between days in Upcoming | knowledge-based | Present | TDB-07 ✓ (t/td-b.js:T("TDB-07")) |  |
| 42 | Views | Group by and sort by in a view | knowledge-based | Present | TDC-03 ✓ (t/td-c.js:T("TDC-03")) |  |
| 43 | Views | Per-view filter by priority / label / assignee / date | knowledge-based | Present | TDC-03 ✓ (t/td-c.js:T("TDC-03")) |  |
| 44 | Views | Show / hide completed tasks in a project | knowledge-based | Present | TDC-03 ✓ (t/td-c.js:T("TDC-03")) |  |
| 45 | Views | Search by name and description | knowledge-based | Present | TDC-04 ✓ (t/td-c.js:T("TDC-04")) |  |
| 46 | Views | Command menu (Ctrl/Cmd+K) | knowledge-based | Present | TDC-04 ✓ (t/td-c.js:T("TDC-04")) |  |
| 47 | Projects | Create projects | knowledge-based | Present | TDC-05 ✓ (t/td-c.js:T("TDC-05")) |  |
| 48 | Projects | Sub-projects nested in the sidebar | knowledge-based | Present | TDC-05 ✓ (t/td-c.js:T("TDC-05")) |  |
| 49 | Projects | Colour per project | knowledge-based | Present | TDC-05 ✓ (t/td-c.js:T("TDC-05")) |  |
| 50 | Projects | Favourites for projects, labels and filters | knowledge-based | Present | TDC-06 ✓ (t/td-c.js:T("TDC-06")) |  |
| 51 | Projects | Archive and unarchive a project | knowledge-based | Present | TDC-06 ✓ (t/td-c.js:T("TDC-06")) |  |
| 52 | Projects | Project description | knowledge-based | Present | TDC-05 ✓ (t/td-c.js:T("TDC-05")) |  |
| 53 | Projects | Comments on a project | knowledge-based | Present | TDC-05 ✓ (t/td-c.js:T("TDC-05")) |  |
| 54 | Projects | Switch a project between list, board and calendar layouts | knowledge-based | Present | TDC-02 ✓ (t/td-c.js:T("TDC-02")) |  |
| 55 | Projects | Duplicate a project with its tasks | knowledge-based | Present | TDC-06 ✓ (t/td-c.js:T("TDC-06")) |  |
| 56 | Collaboration | Share projects, invite people, roles | knowledge-based | Present | TDG-06 ✓ (t/td-g.js:T("TDG-06")) |  |
| 57 | Sections | Sections inside a project | knowledge-based | Present | TDC-07 ✓ (t/td-c.js:T("TDC-07")) |  |
| 58 | Sections | Add a task directly in a section | knowledge-based | Present | TDC-07 ✓ (t/td-c.js:T("TDC-07")) |  |
| 59 | Sections | Collapse a section | knowledge-based | Present | TDC-07 ✓ (t/td-c.js:T("TDC-07")) |  |
| 60 | Sections | Reorder sections | knowledge-based | Present | TDC-07 ✓ (t/td-c.js:T("TDC-07")) |  |
| 61 | Sections | Archive a finished section | knowledge-based | Present | TDC-07 ✓ (t/td-c.js:T("TDC-07")) |  |
| 62 | Sections | In board layout, sections are the columns | knowledge-based | Present | TDC-08 ✓ (t/td-c.js:T("TDC-08")) |  |
| 63 | Sub-tasks | Sub-tasks indented under the parent | knowledge-based | Present | TDD-01 ✓ (t/td-d.js:T("TDD-01")) |  |
| 64 | Sub-tasks | Indent / outdent to make a sub-task | knowledge-based | Present | TDD-01 ✓ (t/td-d.js:T("TDD-01")) |  |
| 65 | Sub-tasks | Parent shows done/total count | knowledge-based | Present | TDD-01 ✓ (t/td-d.js:T("TDD-01")) |  |
| 66 | Sub-tasks | Collapse a parent's sub-tasks | knowledge-based | Present | TDD-01 ✓ (t/td-d.js:T("TDD-01")) |  |
| 67 | Priorities | Four priorities with distinct colours | knowledge-based | Present | TDD-02 ✓ (t/td-d.js:T("TDD-02")) |  |
| 68 | Labels | Labels on tasks | knowledge-based | Present | TDD-02 ✓ (t/td-d.js:T("TDD-02")) |  |
| 69 | Labels | Colour per label | knowledge-based | Present | TDD-02 ✓ (t/td-d.js:T("TDD-02")) |  |
| 70 | Labels | Open a label to see its tasks | knowledge-based | Present | TDD-02 ✓ (t/td-d.js:T("TDD-02")) |  |
| 71 | Labels | Rename and delete labels | knowledge-based | Present | TDD-02 ✓ (t/td-d.js:T("TDD-02")) |  |
| 72 | Filters | Saved custom filters with a query | knowledge-based | Present | TDD-04 ✓ (t/td-d.js:T("TDD-04")) |  |
| 73 | Filters | Query words today / overdue / tomorrow / no date | knowledge-based | Present | TDD-04 ✓ (t/td-d.js:T("TDD-04")) |  |
| 74 | Filters | Query "7 days" / next N days | knowledge-based | Present | TDD-04 ✓ (t/td-d.js:T("TDD-04")) |  |
| 75 | Filters | Query "due before:" / "due after:" | knowledge-based | Present | TDD-04 ✓ (t/td-d.js:T("TDD-04")) |  |
| 76 | Filters | Query atoms p1, #project, @label | knowledge-based | Present | TDD-04 ✓ (t/td-d.js:T("TDD-04")) |  |
| 77 | Filters | ##project includes sub-projects | knowledge-based | Present | TDD-04 ✓ (t/td-d.js:T("TDD-04")) |  |
| 78 | Filters | Query /section | knowledge-based | Present | TDD-04 ✓ (t/td-d.js:T("TDD-04")) |  |
| 79 | Filters | Boolean AND (&), OR, NOT (!) and parentheses | knowledge-based | Present | TDD-04 ✓ (t/td-d.js:T("TDD-04")) |  |
| 80 | Filters | Comma shows several lists in one filter | knowledge-based | Present | TDD-05 ✓ (t/td-d.js:T("TDD-05")) |  |
| 81 | Filters | Extra atoms: search:, assigned to:, created:, recurring, subtask, no labels | knowledge-based | Present | TDD-04 ✓ (t/td-d.js:T("TDD-04")) |  |
| 82 | Filters | Filter colours and favourites | knowledge-based | Present | TDD-05 ✓ (t/td-d.js:T("TDD-05")) |  |
| 83 | Comments | Comment thread on a task | knowledge-based | Present | TDD-06 ✓ (t/td-d.js:T("TDD-06")) |  |
| 84 | Comments | File attachments on comments/tasks | knowledge-based | Present | TDD-06 ✓ (t/td-d.js:T("TDD-06")) |  |
| 85 | Comments | Voice notes, emoji reactions, @mentions | knowledge-based | Present | TDD-06 ✓ (t/td-d.js:T("TDD-06")) |  |
| 86 | History | Browse completed tasks | knowledge-based | Present | TDD-07 ✓ (t/td-d.js:T("TDD-07")) |  |
| 87 | History | Activity log across projects | knowledge-based | Present | TDD-07 ✓ (t/td-d.js:T("TDD-07")) |  |
| 88 | History | Undo from the toast after complete/delete | knowledge-based | Present | TDD-07 ✓ (t/td-d.js:T("TDD-07")) |  |
| 89 | Productivity | Karma points and levels | knowledge-based | Present | TDE-01 ✓ (t/td-e.js:T("TDE-01")) |  |
| 90 | Productivity | Daily goal with streak | knowledge-based | Present | TDE-01 ✓ (t/td-e.js:T("TDE-01")) |  |
| 91 | Productivity | Weekly goal | knowledge-based | Present | TDE-01 ✓ (t/td-e.js:T("TDE-01")) |  |
| 92 | Productivity | Days off / vacation protect the streak | knowledge-based | Present | TDE-01 ✓ (t/td-e.js:T("TDE-01")) |  |
| 93 | Productivity | Completed-per-day chart | knowledge-based | Present | TDE-01 ✓ (t/td-e.js:T("TDE-01")) |  |
| 94 | Templates | Save a project as a template and start new projects from it | knowledge-based | Present | TDE-02 ✓ (t/td-e.js:T("TDE-02")) |  |
| 95 | Templates | Export / import a project as a CSV template | knowledge-based | Present | TDE-02 ✓ (t/td-e.js:T("TDE-02")) |  |
| 96 | Integrations | Two-way Google Calendar sync | knowledge-based | Present | TDG-05 ✓ (t/td-g.js:T("TDG-05")) |  |
| 97 | Integrations | Outlook calendar sync | knowledge-based | Present | TDH-01 ✓ (t/td-h.js:T("TDH-01")) |  |
| 98 | Integrations | Calendar feed (ICS) of your tasks (uncertain) | knowledge-based | Present | TDG-01 ✓ (t/td-g.js:T("TDG-01")) |  |
| 99 | Integrations | Forward an email to create a task | knowledge-based | Present | TDG-01 ✓ (t/td-g.js:T("TDG-01")) |  |
| 100 | Integrations | Gmail / Outlook add-ins | knowledge-based | Missing | — (nothing to test: no add-in in the code) | No Gmail or Outlook add-in. E-mail-in address (tested in TDG-01) is the way in. PWA: no (add-ins are separate Office / Workspace packages). |
| 101 | Integrations | Slack, Zapier, IFTTT and similar apps | knowledge-based | Present | TDG-02 ✓ (t/td-g.js:T("TDG-02")), TDG-03 ✓ (t/td-g.js:T("TDG-03")), TDG-04 ✓ (t/td-g.js:T("TDG-04")) |  |
| 102 | Integrations | Browser extension to add the current page | knowledge-based | Different by design | TDH-02 ✓ (t/td-h.js:T("TDH-02")), TDP-02 ✓ (t/td-p.js:T("TDP-02")) | No browser extension; a bookmarklet (page title, address and selection become a task) and the installed app's share target (text, link and files) reach the same goal (TDH-02, TDP-02). |
| 103 | Integrations | Voice assistants (Siri / Google / Alexa) | knowledge-based | Partial | TDH-02 ✓ (t/td-h.js:T("TDH-02")) | The trellis://add?… link (and web+trellis in the PWA) can be called from Siri Shortcuts or similar once the shortcut is paired as a link provider (`token=`, docs/native.md "Adding tasks from links") (TDH-02); no Siri intents, Google Assistant or Alexa integration. |
| 104 | Integrations | Public REST API | knowledge-based | Present | TDG-01 ✓ (t/td-g.js:T("TDG-01")) |  |
| 105 | Integrations | AI assistant (task breakdown, voice-to-tasks) (uncertain) | knowledge-based | Present | TDH-03 ✓ (t/td-h.js:T("TDH-03")) |  |
| 106 | Keyboard | Shortcut cheat sheet (?) | knowledge-based | Present | TDE-03 ✓ (t/td-e.js:T("TDE-03")) |  |
| 107 | Keyboard | Go-to sequences (g t, g u, g i) | knowledge-based | Present | TDE-03 ✓ (t/td-e.js:T("TDE-03")), TDP-04 ✓ (t/td-p.js:T("TDP-04")) |  |
| 108 | Keyboard | Keys act on the selected task | knowledge-based | Present | TDE-03 ✓ (t/td-e.js:T("TDE-03")) |  |
| 109 | Keyboard | System-wide Quick Add hotkey | knowledge-based | Native — not testable here | — | Desktop shell only (desktop/). PWA: no — web apps get no system-wide hotkey (Document PiP float and app shortcuts exist, TDP-04/07, but nothing global). |
| 110 | Platform | Apps for desktop, mobile, watch | knowledge-based | Partial | TDP-01 ✓ (t/td-p.js:T("TDP-01")) | Re-scored with the PWA: installable (standalone, icons, shortcuts, file and protocol handlers) on desktop and phones, works offline (TDP-01, TDP-04); native desktop/mobile shells exist but cannot run here; no watch app. |
| 111 | Platform | Home-screen widgets | knowledge-based | Partial | TDP-01 ✓ (t/td-p.js:T("TDP-01")) | Re-scored with the PWA: the manifest declares Windows 11 Widgets (Today and Quick add) and the service worker answers widgets/today-data.json with today's tasks (TDP-01). Windows/Edge only; no iOS or Android home-screen widgets (would need the native shells). |
| 112 | Platform | Works offline | knowledge-based | Present | TDP-01 ✓ (t/td-p.js:T("TDP-01")) |  |
| 113 | Platform | Sync across devices | knowledge-based | Present | TDG-01 ✓ (t/td-g.js:T("TDG-01")) |  |
| 114 | Platform | Automatic backups | knowledge-based | Present | TDH-04 ✓ (t/td-h.js:T("TDH-04")) |  |
| 115 | Platform | Import from CSV / other apps | knowledge-based | Present | TDH-05 ✓ (t/td-h.js:T("TDH-05")), TDP-03 ✓ (t/td-p.js:T("TDP-03")) |  |
| 116 | Customisation | Colour themes | knowledge-based | Present | TDE-04 ✓ (t/td-e.js:T("TDE-04")) |  |
| 117 | Customisation | Follow system dark mode | knowledge-based | Present | TDE-04 ✓ (t/td-e.js:T("TDE-04")), TDE-05 ✓ (t/td-e.js:T("TDE-05")) |  |
| 118 | Customisation | Hide / show sidebar views | knowledge-based | Present | TDE-06 ✓ (t/td-e.js:T("TDE-06")) |  |
| 119 | Customisation | Choose the start view | knowledge-based | Present | TDE-06 ✓ (t/td-e.js:T("TDE-06")) |  |
| 120 | Tasks | Markdown in the task description | knowledge-based | Present | TDD-08 ✓ (t/td-d.js:T("TDD-08")) |  |
| 121 | Tasks | Duplicate a task | knowledge-based | Present | TDD-08 ✓ (t/td-d.js:T("TDD-08")) |  |
| 122 | Tasks | Move a task to another project | knowledge-based | Present | TDD-08 ✓ (t/td-d.js:T("TDD-08")) |  |
| 123 | Tasks | Copy a link that opens the task | knowledge-based | Present | TDD-08 ✓ (t/td-d.js:T("TDD-08")) |  |
| 124 | Tasks | Multi-select and bulk edit | knowledge-based | Present | TDD-09 ✓ (t/td-d.js:T("TDD-09")) |  |
| 125 | Tasks | Drag to reorder tasks by hand | knowledge-based | Present | TDD-09 ✓ (t/td-d.js:T("TDD-09")) |  |
| 126 | Tasks | Delete tasks (with undo) | knowledge-based | Present | TDD-07 ✓ (t/td-d.js:T("TDD-07")) |  |
| 127 | Tasks | Print a project (uncertain) | knowledge-based | Present | TDE-07 ✓ (t/td-e.js:T("TDE-07")) |  |
| 128 | Views | Board layout for Today, Upcoming and filters too (uncertain) | knowledge-based | Present | TDC-08 ✓ (t/td-c.js:T("TDC-08")) |  |
| 129 | Views | Calendar events shown in Today and Upcoming | knowledge-based | Present | TDE-07 ✓ (t/td-e.js:T("TDE-07")) |  |
| 130 | Sub-tasks | Completing a parent completes its sub-tasks | knowledge-based | Present | TDD-01 ✓ (t/td-d.js:T("TDD-01")) |  |
| 131 | Tasks | Reopen a completed task | knowledge-based | Present | TDD-07 ✓ (t/td-d.js:T("TDD-07")) |  |
| 132 | Sections | Sections in the Inbox (uncertain) | knowledge-based | Present | TDC-09 ✓ (t/td-c.js:T("TDC-09")) |  |
| 133 | Dates | Type natural language in the task's date field | knowledge-based | Present | TDB-01 ✓ (t/td-b.js:T("TDB-01")) |  |
| 134 | Views | Task counts next to projects and views | knowledge-based | Present | TDC-01 ✓ (t/td-c.js:T("TDC-01")) |  |
| 135 | Projects | Reorder projects in the sidebar by drag | knowledge-based | Present | TDC-06 ✓ (t/td-c.js:T("TDC-06")) |  |
| 136 | Tasks | Add a task directly above or below another | knowledge-based | Present | TDD-09 ✓ (t/td-d.js:T("TDD-09")) |  |
| 137 | Quick add | Editing a task name re-reads tokens | knowledge-based | Present | TDA-08 ✓ (t/td-a.js:T("TDA-08")) |  |
| 138 | Projects | Delete a project | knowledge-based | Present | TDC-05 ✓ (t/td-c.js:T("TDC-05")) |  |
| 139 | Customisation | Start-of-week setting used by dates and calendars | knowledge-based | Present | TDE-06 ✓ (t/td-e.js:T("TDE-06")) |  |
| 140 | Recurring | Recurring with a time of day | knowledge-based | Present | TDB-05 ✓ (t/td-b.js:T("TDB-05")) |  |
| 141 | Keyboard | "t" on the selected task opens its date | knowledge-based | Present | TDE-03 ✓ (t/td-e.js:T("TDE-03")) |  |
| 142 | Tasks | "* " prefix makes an uncompletable task | knowledge-based | Present | TDA-08 ✓ (t/td-a.js:T("TDA-08")) |  |
| 143 | Reminders | Snooze a reminder from the notification | knowledge-based | Present | TDB-08 ✓ (t/td-b.js:T("TDB-08")) |  |
| 144 | Views | Add a task on a day picked in the calendar layout | knowledge-based | Present | TDC-02 ✓ (t/td-c.js:T("TDC-02")) |  |
| 145 | Tasks | Markdown formatting in task names shown in lists | knowledge-based | Present | TDD-08 ✓ (t/td-d.js:T("TDD-08")) |  |
| 146 | Quick add | Quick Add reads dates in the app language | knowledge-based | Present | TDA-08 ✓ (t/td-a.js:T("TDA-08")) |  |
| 147 | Templates | Template gallery of ready-made projects | knowledge-based | Present | TDE-02 ✓ (t/td-e.js:T("TDE-02")) |  |
| 148 | Integrations | Ramble: speak freely, AI makes separate tasks (uncertain) | knowledge-based | Present | TDH-03 ✓ (t/td-h.js:T("TDH-03")) |  |
| 149 | Keyboard | z / Ctrl+Z undoes the last action | knowledge-based | Present | TDD-07 ✓ (t/td-d.js:T("TDD-07")) |  |
| 150 | Customisation | Time format setting (12 / 24 h) | knowledge-based | Present | TDE-06 ✓ (t/td-e.js:T("TDE-06")) |  |
| 151 | Customisation | Todoist look: warm sidebar, flat rows with priority circles, task opens in a centred window | knowledge-based | Present | TDE-04 ✓ (t/td-e.js:T("TDE-04")), TDE-05 ✓ (t/td-e.js:T("TDE-05")) |  |

## Changed vs previous report

7 rows changed status.

| # | Feature | Round 10 | Round 11 | Reason |
|---|---|---|---|---|
| 10 | +name assigns the task to a collaborator | Present | **Partial** | Round-10 bug 3 is still there in a shared space: "+FirstName" loses the assignee and the name (TDG-06). |
| 22 | Timed tasks with a duration shown as a block in calendar layouts | Partial | **Present** | Round-10 bug 1 fixed: "Deep work tomorrow 10am for 90 min" is a 10:00–11:30 block on the Week grid and dragging it moves the planned time (TDB-03). |
| 33 | Automatic default reminder for timed tasks | Present | **Partial** | My test shows the default reminder applies to a timed deadline only, not to the timed (planned) date Todoist quick add produces. |
| 62 | In board layout, sections are the columns | Different by design | **Present** | The project board now has a Columns switch Status / Sections; with Sections the columns are the list sections and dragging a card moves it to that section (TDC-08). |
| 96 | Two-way Google Calendar sync | Partial | **Present** | Google two-way sync now works outside claude.ai with your own client ID (Settings field), PKCE sign-in, the sync server adding the client secret: a task became a Google event, an edit in Google came back after a token refresh, and a new Google event was imported (TDG-05, against a local Google fake; not run against Google itself). |
| 110 | Apps for desktop, mobile, watch | Native — not testable here | **Partial** | Was Native. The installed web app now delivers desktop and phone apps (TDP-01/04); still no watch. |
| 111 | Home-screen widgets | Missing | **Partial** | Was Missing. The PWA's Windows widgets (Today list, Quick add) exist and serve live data (TDP-01). |

## Prioritised gap list

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Most user-visible first.

| Pri | Rows | Gap | Size | Build hint |
|---|---|---|---|---|
| 1 | 33 | Automatic reminder for the timed (planned) dates Todoist-style quick add creates | S | In the default-reminder rule (Settings → Reminders) treat a timed planned date like a timed due when the task has no reminder; also feed it to the server's reminder times (e-mail / Slack), which today use reminders + planned but skip a lone timed due. |
| 2 | 10 | +FirstName should find the space member (round-10 bug 3) | S | js/core/parse.js:1391 byFirstName / js/spaces/collab.js:180-190: when the typed name is a unique prefix of one member's name, set assignee + assigneeId; never drop the token from the title when nothing matches. |
| 3 | (PWA) | Background Sync, periodic sync and back-online flush never start a sync round (new bug N1) | S | js/platform/pwa-plus.js:182 reads G.TrellisPlatform (window), but js/platform/platform.js:18 declares a lexical const: use the lexical binding (typeof TrellisPlatform) or export it on window. |
| 4 | 111 | Home-screen widgets on iOS / Android | L | WidgetKit / Glance widgets in the mobile shell reading the same today-data JSON the PWA widget uses. |
| 5 | 103 | Voice assistants | L | App Intents (iOS) and Android shortcuts in the native shells calling the existing URL actions; an Alexa skill over the REST API. |
| 6 | 100 | Gmail / Outlook add-ins | L | An Outlook add-in (manifest + task pane) and a Workspace add-on posting to the e-mail-in / REST endpoint. |
| 7 | 110 | Watch app | L | watchOS / Wear OS companion showing Today with complete, via the REST API. |
| 8 | 79 (filters) | "created: today" with a space after the colon is refused (new bug N2) | S | js/core/parse.js:2222: trim the value after key: before reading the date, as the other keys do. |
| 9 | 101 | Listed Slack / Zapier apps | M | The signed webhooks, Slack reminders, Send to Slack and capture work against the own server; a listed Zapier app / Slack app would make them discoverable. |

## Checklist completeness

No rows added or removed (151 rows, as in round 10). I went through Todoist's personal-use areas again (quick add and its parser, dates and repeats, reminders, projects / sections / sub-tasks, labels and filters, views and layouts, collaboration, productivity and karma, templates, integrations, keyboard, look, platform) and found every user-facing feature I know of already covered by a row; the round-11 additions (Google two-way, Slack, PWA wave) map onto existing rows 96, 101, 102 and 109-112.

## Round-10 bugs

| Bug | Round 10 | Now | My test |
|---|---|---|---|
| 1 (Medium) Todoist-dated timed tasks missing from the calendar time grid | "Deep work tomorrow 10am for 90 min" not on the Week grid | **Fixed** | TDB-03 (t/td-b.js): a 10:00–11:30 block on the week grid; dragging moves the planned time |
| 2 (Low) Full multi-word project after # leaves words in the title | "Prep #Launch the club newsletter" → title "Prep the club newsletter" | **Fixed** | TDA-04 (t/td-a.js): title "Prep", project set |
| 3 (Low) "+First name" does not match a space member with a full name | "+Ann" with member Ann Lee → free text | **Still there** | TDG-06 (t/td-g.js): "Order badges +Ann" gives title "Order badges", no assignee, no member id (the name is now dropped entirely) |
| 4 (Low) Dragging a repeating task in Upcoming to another day does nothing | date stays | **Fixed** | TDB-07 (t/td-b.js): the repeating task's next date moves to the dropped day |

## New bugs

| # | Severity | Bug | Steps | Expected / actual | Where |
|---|---|---|---|---|---|
| N1 | Medium | Installed app: Background Sync ("trellis-flush"), periodic sync and the back-online flush never run a sync round | PWA served over http with the sync server; connect Settings → Sync; go offline, make a change, fire the service worker's sync event (or the online event). | Expected a sync round. The page receives it (PWAX.ran = ["flush"]) but runSync() finds no TrellisPlatform and returns null; nothing is sent until the next foreground autosync (TDP-06 ✗). | js/platform/pwa-plus.js:182 (G.TrellisPlatform is undefined: js/platform/platform.js:18 declares `const TrellisPlatform`, which is not a window property); the same pattern at pwa-plus.js:95 (link launch) |
| N2 | Low | Filter "created: today" (space after the colon) is refused | Filters → new filter "created: today". | Expected the same as "created:today". Error "Couldn't read the date '' in created:" (TDD-04). | js/core/parse.js:2222 |
| N3 | Low | Template / CSV import turns indented rows into checklist steps, not sub-tasks | Import a Todoist template CSV with INDENT 2 rows. | Todoist makes them sub-tasks; Trellis adds them as steps of the parent (they cannot get their own dates or labels) (TDE-02 note). | js/io/importers.js:417 |

## Round-11 claims checked

| Claim (brief) | Result | Tests |
|---|---|---|
| Installed-app wave: share target with files, file handlers, shortcuts, notification actions, background sync, Windows widgets, floating notes | All work except Background Sync / periodic / back-online flush (bug N1). Share target with 2 files → one Inbox task with both attachments; .md / .ics opened through the file handler import after a confirm; ?pwa=quick-add / search / new-page shortcuts and web+trellis links; notification Complete action from the service worker completes the task; widgets/today-data.json; Float notes in Document PiP. | TDP-01…07 (t/td-p.js) |
| Google Calendar two-way sync with your own client ID | Works against a local Google fake (PKCE, server-held secret, push, edit back after refresh, import). | TDG-05 |
| Slack: reminders, Send to Slack, capture via the sync server | Works: reminder posted to the Slack webhook fake, task menu Send to Slack, signed capture request creates a task (bad signature refused). | TDG-03, TDG-04 |
| Lazy-loaded AI / plug-ins / calendar sync, parallel lazy loading | Not loaded at start; first use loads them; a 12-file group's requests go out together. | AFD-04 (FULL-APPFLOWY) |
| Wave E: hidden-record leaks, plug-in and AI switch-off | Restricted project hidden from a viewer by the server and the device; Features → AI off loads no AI file and sends nothing to a configured provider; Features → Plug-ins off stops a running plug-in at once and loads nothing after a reload. | AFC-05, AFD-02, AFD-03 (FULL-APPFLOWY) |
| Translations in all 29 languages | Every one of the 8,702 English catalogue keys exists in all 29 locale files; a German sweep of 10 pages showed no common English words. | AFD-05 (FULL-APPFLOWY) |

## PWA column (rows scored N/A or Native in round 10, and Missing rows an installed app could deliver)

| # | Feature | Round 10 | Round 11 | PWA evidence |
|---|---|---|---|---|
| 34 | Location reminders | N/A (web) | N/A (web) | No background geofencing for web apps. |
| 109 | System-wide Quick Add hotkey | Native | Native | No global shortcuts for web apps; app shortcuts and Document PiP exist (TDP-04, TDP-07). |
| 110 | Apps for desktop, mobile, watch | Native | Partial | Installable on desktop and phone, offline (TDP-01, TDP-04); no watch. |
| 111 | Home-screen widgets | Missing | Partial | Windows 11 widgets with live data (TDP-01); none on iOS / Android. |
| 100 | Gmail / Outlook add-ins | Missing | Missing | Not something a PWA can provide. |

## Observations (not scored as bugs)

- A timed due date alone produces a "Due now" Web Push but no e-mail or Slack reminder (the server's reminder times use the task's reminders plus a timed planned date). Listed under row 33.
- Space members must switch to the space's workspace to see its tasks in the normal lists (Assigned to me shows them across workspaces). This is the documented model, not a defect.
- Cleanup: after the final run the PWA build and the frozen copy (tree/, 86 MB) were deleted to save disk space; to re-run, recreate tree/ as the brief describes and run `node scripts/build-web.js pwa` in it.
