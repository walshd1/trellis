Todoist: Coverage 95.3% (incl. partial 96.3%), rows 151, Present 141, Partial 3, Missing 2, Different 2, N/A 1, Native 2; bugs 4

# Trellis vs Todoist — full benchmark, round 10

- **Tool:** Todoist (closed source)
- **Source basis:** knowledge-based. Outside documentation could not be fetched from this container (outbound hosts blocked), so the checklist comes from the round-9 report and my own knowledge of Todoist as of 2025–2026; rows marked "(uncertain)" are features I am not sure the product has.
- **Date:** 2026-12-01
- **Trellis commit:** `19884b22` (frozen copy in `fullbench/r10/ticktick-todoist/trellis`, no .git; app/vendor included; PWA built from it with `node scripts/build-web.js pwa`).
- **Auditor:** independent, round 10. Previous report and builder claims (`docs/benchmarks/FULL-TODOIST.md`) used only as a starting checklist; every status below comes from my own tests.
- **Method:** RUBRIC.md + R10-BRIEF.md. Playwright Chromium on the frozen copy (file:// local mode, locale en-US, 1280×860; 400×860 dark for layout rows; clock pinned to 2026-11-16 10:00 except real-time server/sync tests). CDN libraries were served from the copy's app/vendor through request routing (the container blocks the CDNs). Todoist-syntax tests set quickAddMode "todoist"; look rows choose the look through Settings → Appearance like a user. Server rows ran against the copy's real server (`node src/server.js`, PWA served at /) with my own fakes: SMTP sink, webhook / Slack catch server, an HTTPS Web Push service (self-signed CA; VAPID checked, aes128gcm payload decrypted with my own RFC 8291 code), a Microsoft Graph calendar fake, an iCal feed and an OpenAI-compatible AI fake. Lazy modules were not preloaded except where a test says so (first use loaded them). Any page error fails a test.
- **Tests:** folder `fullbench/r10/ticktick-todoist/`: single runner `run.js` (`NODE_PATH=/opt/node22/lib/node_modules node run.js [regex]`), shared harness `lib.js`, server fakes `srv.js`, test files `tests-*.js`, mapping `rows.js`, report generator `gen.js`. Results: `results-todoist.json` (row → status + each test pass/fail + message) and `results-all.json` (every test).

## Score

| Rows | Present | Partial | Missing | Different by design | N/A (web) | Native — not testable | Denominator | Coverage | Coverage incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| 151 | 141 | 3 | 2 | 2 | 1 | 2 | 148 | **95.3%** | **96.3%** |

Round 9 (b99e899, other auditor): 151 rows, Present 141, Partial 2, Missing 3, Different 2, N/A 1, Native 2 → 95.3% (95.9% incl. partial).

Coverage = Present ÷ (rows − N/A − Native). Incl. partial = (Present + 0.5 × Partial) ÷ same denominator.

## Group breakdown

| Group | Rows | Present | Partial | Missing | Different | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Quick add | 20 | 20 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Dates | 7 | 6 | 1 | 0 | 0 | 0 | 0 | 85.7% | 92.9% |
| Recurring | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Reminders | 7 | 6 | 0 | 0 | 0 | 1 | 0 | 100.0% | 100.0% |
| Views | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Projects | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Collaboration | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Sections | 7 | 6 | 0 | 0 | 1 | 0 | 0 | 85.7% | 85.7% |
| Sub-tasks | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Priorities | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Labels | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Filters | 11 | 11 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Comments | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| History | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Productivity | 5 | 5 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Templates | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Integrations | 11 | 7 | 2 | 1 | 1 | 0 | 0 | 63.6% | 72.7% |
| Keyboard | 6 | 5 | 0 | 0 | 0 | 0 | 1 | 100.0% | 100.0% |
| Platform | 6 | 4 | 0 | 1 | 0 | 0 | 1 | 80.0% | 80.0% |
| Customisation | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |
| Tasks | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100.0% | 100.0% |

## Checklist completeness

Re-checked against Todoist's personal-use features. No rows added or removed: the 151 round-9 rows cover quick add, dates, recurring, reminders, views, projects, collaboration, sections, sub-tasks, labels, filters, comments, history, productivity, templates, integrations, keyboard, platform and look. Row wording is my own.

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test → result, file:test) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Quick add | Quick Add composer reachable from any view (q / + button) | knowledge-based | Present | A-td-composer pass (tests-a-capture.js:T['A-td-composer']) |  |
| 2 | Quick add | Natural-language dates ("tomorrow", "in 3 days", "next fri") | knowledge-based | Present | A-td-dates pass (tests-a-capture.js:T['A-td-dates']) |  |
| 3 | Quick add | Natural-language times ("at 5pm", "17:00") | knowledge-based | Present | A-td-times pass (tests-a-capture.js:T['A-td-times']) |  |
| 4 | Quick add | Recognised tokens highlighted inline while typing | knowledge-based | Present | A-td-highlight pass (tests-a-capture.js:T['A-td-highlight']) |  |
| 5 | Quick add | #Project files the task in an existing project | knowledge-based | Present | A-td-project pass (tests-a-capture.js:T['A-td-project']) | A full multi-word name typed after # ("#Launch the club newsletter") picks the project but leaves the rest of the name in the title (bug, Low). |
| 6 | Quick add | Unknown #Name creates that project (uncertain) | knowledge-based | Present | A-td-newproj pass (tests-a-capture.js:T['A-td-newproj']) |  |
| 7 | Quick add | "#Project /Section" puts the task in that section | knowledge-based | Present | A-td-section pass (tests-a-capture.js:T['A-td-section']) |  |
| 8 | Quick add | @label adds labels | knowledge-based | Present | A-td-label pass (tests-a-capture.js:T['A-td-label']) |  |
| 9 | Quick add | p1–p4 set priority | knowledge-based | Present | A-td-prio pass (tests-a-capture.js:T['A-td-prio']) |  |
| 10 | Quick add | +name assigns the task to a collaborator | knowledge-based | Present | A-td-assign pass (tests-a-capture.js:T['A-td-assign']); I-share-assign pass (tests-i-collab.js:T['I-share-assign']) | Real members only in a shared space (Labs, sync server); "+Ann" alone stays free text when the member is "Ann Lee". |
| 11 | Quick add | "!" token adds a reminder (!3pm, !30 min before) | knowledge-based | Present | A-td-reminder pass (tests-a-capture.js:T['A-td-reminder']) |  |
| 12 | Quick add | {date} sets a deadline separate from the date | knowledge-based | Present | A-td-deadline pass (tests-a-capture.js:T['A-td-deadline']) |  |
| 13 | Quick add | "for 45 min" / "for 1h 30m" sets a duration | knowledge-based | Present | A-td-duration pass (tests-a-capture.js:T['A-td-duration']) |  |
| 14 | Quick add | Description line in the composer | knowledge-based | Present | A-td-desc pass (tests-a-capture.js:T['A-td-desc']) | A note field under the composer (Alt+2), not a second line in the box. |
| 15 | Quick add | Pasting several lines offers one task per line | knowledge-based | Present | A-paste-lines pass (tests-a-capture.js:T['A-paste-lines']) |  |
| 16 | Quick add | Click a highlighted token to keep it as plain text | knowledge-based | Present | A-td-literal pass (tests-a-capture.js:T['A-td-literal']) |  |
| 17 | Quick add | Setting to turn off smart date recognition | knowledge-based | Present | A-td-nodetect pass (tests-a-capture.js:T['A-td-nodetect']) |  |
| 18 | Quick add | Typing # or @ suggests projects / labels | knowledge-based | Present | A-td-suggest pass (tests-a-capture.js:T['A-td-suggest']) |  |
| 19 | Dates | Date picker with Today / Tomorrow / Next week / No date and a calendar | knowledge-based | Present | D-td-datepicker pass (tests-d-time.js:T['D-td-datepicker']) |  |
| 20 | Dates | Time zone per task (floating or fixed) | knowledge-based | Present | D-td-tz pass (tests-d-time.js:T['D-td-tz']) |  |
| 21 | Dates | Separate date and deadline, both shown | knowledge-based | Present | D-td-date-deadline pass (tests-d-time.js:T['D-td-date-deadline']) |  |
| 22 | Dates | Timed tasks with a duration shown as a block in calendar layouts | knowledge-based | Partial | D-td-duration-block FAIL (tests-d-time.js:T['D-td-duration-block']) | A task with a Todoist date and time ("tomorrow 10am for 90 min", stored as planned) is not on the Week / Day time grid: it sits in "Plan next actions" as unscheduled; only start-dated tasks become blocks (bug, Medium). (supporting test failed: D-td-duration-block) |
| 23 | Dates | One-click Reschedule of all overdue tasks in Today | knowledge-based | Present | D-td-resched-overdue pass (tests-d-time.js:T['D-td-resched-overdue']) |  |
| 24 | Dates | Smart reschedule suggestions (days by load) | knowledge-based | Present | D-td-suggested pass (tests-d-time.js:T['D-td-suggested']) |  |
| 25 | Recurring | Recurring phrases in Quick Add | knowledge-based | Present | A-tt-repeat pass (tests-a-capture.js:T['A-tt-repeat']); D-td-timeofday pass (tests-d-time.js:T['D-td-timeofday']) |  |
| 26 | Recurring | Complex patterns: every 2nd tue, last day, weekday, every 3 months | knowledge-based | Present | D-td-complex pass (tests-d-time.js:T['D-td-complex']) |  |
| 27 | Recurring | "every!" schedules from completion | knowledge-based | Present | D-td-everybang pass (tests-d-time.js:T['D-td-everybang']) |  |
| 28 | Recurring | "starting", "until", "for N times" bound the series | knowledge-based | Present | D-td-bounds pass (tests-d-time.js:T['D-td-bounds']) |  |
| 29 | Recurring | Completing a recurring task moves it to the next date | knowledge-based | Present | D-td-advance pass (tests-d-time.js:T['D-td-advance']) |  |
| 30 | Recurring | Skip one occurrence / complete forever | knowledge-based | Present | D-td-skip-forever pass (tests-d-time.js:T['D-td-skip-forever']) |  |
| 31 | Reminders | Reminder at a date and time, shown when due | knowledge-based | Present | D-multi-rem pass (tests-d-time.js:T['D-multi-rem']) |  |
| 32 | Reminders | Relative reminder ("15 min before") that fires | knowledge-based | Present | D-multi-rem pass (tests-d-time.js:T['D-multi-rem']) |  |
| 33 | Reminders | Automatic default reminder for timed tasks | knowledge-based | Present | D-default-timed pass (tests-d-time.js:T['D-default-timed']) |  |
| 34 | Reminders | Location reminders | knowledge-based | N/A (web) | — | PWA: no (no background geofencing). |
| 35 | Reminders | Push notifications on every device, app closed | knowledge-based | Present | G-push pass (tests-g-server.js:T['G-push']); G-sw-actions pass (tests-g-server.js:T['G-sw-actions']) | Sync server + installed web app (or native); my own push fake, not real push services. |
| 36 | Reminders | E-mail reminders / daily digest | knowledge-based | Present | G-email-reminders pass (tests-g-server.js:T['G-email-reminders']) | Sync server with SMTP. |
| 37 | Views | Inbox as the default capture list | knowledge-based | Present | B-inbox-default pass (tests-b-lists.js:T['B-inbox-default']) |  |
| 38 | Views | Today: overdue first, then today | knowledge-based | Present | B-today pass (tests-b-lists.js:T['B-today']) |  |
| 39 | Views | Upcoming: tasks day by day | knowledge-based | Present | B-next7 pass (tests-b-lists.js:T['B-next7']) |  |
| 40 | Views | Calendar layout (month / week) for scheduled tasks | knowledge-based | Present | F-td-calendar-layout pass (tests-f-views.js:T['F-td-calendar-layout']); D-cal-month pass (tests-d-time.js:T['D-cal-month']); D-cal-week pass (tests-d-time.js:T['D-cal-week']) |  |
| 41 | Views | Drag tasks between days in Upcoming | knowledge-based | Present | F-td-upcoming-drag pass (tests-f-views.js:T['F-td-upcoming-drag']) |  |
| 42 | Views | Group by and sort by in a view | knowledge-based | Present | F-sort-group pass (tests-f-views.js:T['F-sort-group']) |  |
| 43 | Views | Per-view filter by priority / label / assignee / date | knowledge-based | Present | F-td-view-filter pass (tests-f-views.js:T['F-td-view-filter']) |  |
| 44 | Views | Show / hide completed tasks in a project | knowledge-based | Present | F-show-completed-project pass (tests-f-views.js:T['F-show-completed-project']) |  |
| 45 | Views | Search by name and description | knowledge-based | Present | C-search pass (tests-c-tasks.js:T['C-search']) |  |
| 46 | Views | Command menu (Ctrl/Cmd+K) | knowledge-based | Present | F-td-cmdk pass (tests-f-views.js:T['F-td-cmdk']) |  |
| 47 | Projects | Create projects | knowledge-based | Present | B-create-project pass (tests-b-lists.js:T['B-create-project']) |  |
| 48 | Projects | Sub-projects nested in the sidebar | knowledge-based | Present | F-td-subprojects pass (tests-f-views.js:T['F-td-subprojects']) |  |
| 49 | Projects | Colour per project | knowledge-based | Present | B-color-icon pass (tests-b-lists.js:T['B-color-icon']) |  |
| 50 | Projects | Favourites for projects, labels and filters | knowledge-based | Present | F-td-favourites pass (tests-f-views.js:T['F-td-favourites']) |  |
| 51 | Projects | Archive and unarchive a project | knowledge-based | Present | B-archive-list pass (tests-b-lists.js:T['B-archive-list']) |  |
| 52 | Projects | Project description | knowledge-based | Present | F-td-description-comments pass (tests-f-views.js:T['F-td-description-comments']) |  |
| 53 | Projects | Comments on a project | knowledge-based | Present | F-td-description-comments pass (tests-f-views.js:T['F-td-description-comments']) |  |
| 54 | Projects | Switch a project between list, board and calendar layouts | knowledge-based | Present | F-td-switch-layouts pass (tests-f-views.js:T['F-td-switch-layouts']); F-td-calendar-layout pass (tests-f-views.js:T['F-td-calendar-layout']) |  |
| 55 | Projects | Duplicate a project with its tasks | knowledge-based | Present | F-td-dup-project pass (tests-f-views.js:T['F-td-dup-project']) |  |
| 56 | Collaboration | Share projects, invite people, roles | knowledge-based | Present | I-share-assign pass (tests-i-collab.js:T['I-share-assign']) | Needs a Trellis Sync server with shared spaces on (Labs, experimental): share moves the project into a space, invite links with roles, join, member assignment. |
| 57 | Sections | Sections inside a project | knowledge-based | Present | B-sections pass (tests-b-lists.js:T['B-sections']) |  |
| 58 | Sections | Add a task directly in a section | knowledge-based | Present | F-td-add-in-section pass (tests-f-views.js:T['F-td-add-in-section']) |  |
| 59 | Sections | Collapse a section | knowledge-based | Present | F-td-section-ops pass (tests-f-views.js:T['F-td-section-ops']) |  |
| 60 | Sections | Reorder sections | knowledge-based | Present | F-td-section-ops pass (tests-f-views.js:T['F-td-section-ops']) |  |
| 61 | Sections | Archive a finished section | knowledge-based | Present | F-td-section-ops pass (tests-f-views.js:T['F-td-section-ops']) |  |
| 62 | Sections | In board layout, sections are the columns | knowledge-based | Different by design | F-kanban-sections pass (tests-f-views.js:T['F-kanban-sections']) | Board columns are status buckets (To-Do / Doing / Done) chosen per board, not the list sections. |
| 63 | Sub-tasks | Sub-tasks indented under the parent | knowledge-based | Present | C-subtasks pass (tests-c-tasks.js:T['C-subtasks']) |  |
| 64 | Sub-tasks | Indent / outdent to make a sub-task | knowledge-based | Present | C-indent-keys pass (tests-c-tasks.js:T['C-indent-keys']) |  |
| 65 | Sub-tasks | Parent shows done/total count | knowledge-based | Present | C-subcount pass (tests-c-tasks.js:T['C-subcount']) |  |
| 66 | Sub-tasks | Collapse a parent's sub-tasks | knowledge-based | Present | C-subcollapse pass (tests-c-tasks.js:T['C-subcollapse']) |  |
| 67 | Priorities | Four priorities with distinct colours | knowledge-based | Present | C-prio4 pass (tests-c-tasks.js:T['C-prio4']); A-td-prio pass (tests-a-capture.js:T['A-td-prio']) |  |
| 68 | Labels | Labels on tasks | knowledge-based | Present | A-td-label pass (tests-a-capture.js:T['A-td-label']); B-multi-tags pass (tests-b-lists.js:T['B-multi-tags']) |  |
| 69 | Labels | Colour per label | knowledge-based | Present | B-tag-color pass (tests-b-lists.js:T['B-tag-color']) |  |
| 70 | Labels | Open a label to see its tasks | knowledge-based | Present | B-tags-sidebar pass (tests-b-lists.js:T['B-tags-sidebar']) |  |
| 71 | Labels | Rename and delete labels | knowledge-based | Present | F-tag-rename-merge pass (tests-f-views.js:T['F-tag-rename-merge']); F-td-label-colour-rename-delete pass (tests-f-views.js:T['F-td-label-colour-rename-delete']) |  |
| 72 | Filters | Saved custom filters with a query | knowledge-based | Present | B-tt-filter-save pass (tests-b-lists.js:T['B-tt-filter-save']); L-td-filters pass (tests-l-filters.js:T['L-td-filters']) |  |
| 73 | Filters | Query words today / overdue / tomorrow / no date | knowledge-based | Present | L-td-filters pass (tests-l-filters.js:T['L-td-filters']) |  |
| 74 | Filters | Query "7 days" / next N days | knowledge-based | Present | L-td-filters pass (tests-l-filters.js:T['L-td-filters']) |  |
| 75 | Filters | Query "due before:" / "due after:" | knowledge-based | Present | L-td-filters pass (tests-l-filters.js:T['L-td-filters']) |  |
| 76 | Filters | Query atoms p1, #project, @label | knowledge-based | Present | L-td-filters pass (tests-l-filters.js:T['L-td-filters']) |  |
| 77 | Filters | ##project includes sub-projects | knowledge-based | Present | L-td-filters pass (tests-l-filters.js:T['L-td-filters']) |  |
| 78 | Filters | Query /section | knowledge-based | Present | L-td-filters pass (tests-l-filters.js:T['L-td-filters']) |  |
| 79 | Filters | Boolean AND (&), OR, NOT (!) and parentheses | knowledge-based | Present | L-td-filters pass (tests-l-filters.js:T['L-td-filters']) |  |
| 80 | Filters | Comma shows several lists in one filter | knowledge-based | Present | L-td-comma pass (tests-l-filters.js:T['L-td-comma']) |  |
| 81 | Filters | Extra atoms: search:, assigned to:, created:, recurring, subtask, no labels | knowledge-based | Present | L-td-filters pass (tests-l-filters.js:T['L-td-filters']) |  |
| 82 | Filters | Filter colours and favourites | knowledge-based | Present | L-td-filter-colour pass (tests-l-filters.js:T['L-td-filter-colour']) |  |
| 83 | Comments | Comment thread on a task | knowledge-based | Present | C-comments pass (tests-c-tasks.js:T['C-comments']) |  |
| 84 | Comments | File attachments on comments/tasks | knowledge-based | Present | C-attach pass (tests-c-tasks.js:T['C-attach']) | Files attach to the task (not to a single comment). |
| 85 | Comments | Voice notes, emoji reactions, @mentions | knowledge-based | Present | K-comment-extras pass (tests-k-misc.js:T['K-comment-extras']); K-voice-note-comment pass (tests-k-misc.js:T['K-voice-note-comment']) |  |
| 86 | History | Browse completed tasks | knowledge-based | Present | B-completed pass (tests-b-lists.js:T['B-completed']); C-reopen pass (tests-c-tasks.js:T['C-reopen']) |  |
| 87 | History | Activity log across projects | knowledge-based | Present | F-td-history-activity pass (tests-f-views.js:T['F-td-history-activity']) |  |
| 88 | History | Undo from the toast after complete/delete | knowledge-based | Present | C-undo pass (tests-c-tasks.js:T['C-undo']); C-delete-undo pass (tests-c-tasks.js:T['C-delete-undo']) |  |
| 89 | Productivity | Karma points and levels | knowledge-based | Present | E-karma pass (tests-e-focus.js:T['E-karma']) |  |
| 90 | Productivity | Daily goal with streak | knowledge-based | Present | E-daily-goal-streak pass (tests-e-focus.js:T['E-daily-goal-streak']) |  |
| 91 | Productivity | Weekly goal | knowledge-based | Present | E-weekly-goal pass (tests-e-focus.js:T['E-weekly-goal']) |  |
| 92 | Productivity | Days off / vacation protect the streak | knowledge-based | Present | E-days-off pass (tests-e-focus.js:T['E-days-off']) |  |
| 93 | Productivity | Completed-per-day chart | knowledge-based | Present | E-chart pass (tests-e-focus.js:T['E-chart']) |  |
| 94 | Templates | Save a project as a template and start new projects from it | knowledge-based | Present | E-save-proj-template pass (tests-e-focus.js:T['E-save-proj-template']) |  |
| 95 | Templates | Export / import a project as a CSV template | knowledge-based | Present | E-csv-template pass (tests-e-focus.js:T['E-csv-template']) |  |
| 96 | Integrations | Two-way Google Calendar sync | knowledge-based | Partial | — | Only through the claude.ai Google Calendar connector; the web page, installed web app and native apps have no Google two-way path (read-only iCal URL instead). Not run here (no connector). |
| 97 | Integrations | Outlook calendar sync | knowledge-based | Present | J-outlook-2way pass (tests-j-graph.js:T['J-outlook-2way']) | Tested against my own Microsoft Graph fake with a pasted access token. |
| 98 | Integrations | Calendar feed (ICS) of your tasks (uncertain) | knowledge-based | Present | G-ical-feed pass (tests-g-server.js:T['G-ical-feed']) |  |
| 99 | Integrations | Forward an email to create a task | knowledge-based | Present | G-email-in pass (tests-g-server.js:T['G-email-in']) |  |
| 100 | Integrations | Gmail / Outlook add-ins | knowledge-based | Missing | — | No mail add-in; e-mail-in address and Gmail capture inside claude.ai only. PWA: no (mail add-ins are separate Office / Workspace add-on packages). |
| 101 | Integrations | Slack, Zapier, IFTTT and similar apps | knowledge-based | Present | G-webhooks pass (tests-g-server.js:T['G-webhooks']) | Through signed webhooks, incoming URLs and a Slack digest on the sync server; no listed Zapier / Slack apps. |
| 102 | Integrations | Browser extension to add the current page | knowledge-based | Different by design | K-bookmarklet pass (tests-k-misc.js:T['K-bookmarklet']); G-share-target pass (tests-g-server.js:T['G-share-target']) | A bookmarklet and the installed web app's share target instead of an extension. |
| 103 | Integrations | Voice assistants (Siri / Google / Alexa) | knowledge-based | Partial | K-url-scheme pass (tests-k-misc.js:T['K-url-scheme']) | URL scheme a Shortcut can call; no Siri, Google Assistant or Alexa integration. PWA: partial (URLs / protocol handler from Shortcuts; no assistant integration). |
| 104 | Integrations | Public REST API | knowledge-based | Present | G-rest pass (tests-g-server.js:T['G-rest']) |  |
| 105 | Integrations | AI assistant (task breakdown, voice-to-tasks) (uncertain) | knowledge-based | Present | H-ai-breakdown pass (tests-h-ai.js:T['H-ai-breakdown']); H-ramble pass (tests-h-ai.js:T['H-ramble']) | User's own API key; tested with my own OpenAI-compatible fake. |
| 106 | Keyboard | Shortcut cheat sheet (?) | knowledge-based | Present | F-td-cheatsheet pass (tests-f-views.js:T['F-td-cheatsheet']) |  |
| 107 | Keyboard | Go-to sequences (g t, g u, g i) | knowledge-based | Present | F-td-goto pass (tests-f-views.js:T['F-td-goto']) |  |
| 108 | Keyboard | Keys act on the selected task | knowledge-based | Present | F-td-keys-selected pass (tests-f-views.js:T['F-td-keys-selected']) |  |
| 109 | Keyboard | System-wide Quick Add hotkey | knowledge-based | Native — not testable here | — | PWA: no (no global shortcuts for web apps). |
| 110 | Platform | Apps for desktop, mobile, watch | knowledge-based | Native — not testable here | — | Desktop and mobile shells exist; no watch app. PWA: partial (installable on desktop and phones; no watch). |
| 111 | Platform | Home-screen widgets | knowledge-based | Missing | — | PWA: partial (Windows 11 Widgets board, Edge only). |
| 112 | Platform | Works offline | knowledge-based | Present | G-pwa-offline pass (tests-g-server.js:T['G-pwa-offline']) |  |
| 113 | Platform | Sync across devices | knowledge-based | Present | G-sync-2dev pass (tests-g-server.js:T['G-sync-2dev']) |  |
| 114 | Platform | Automatic backups | knowledge-based | Present | K-backups pass (tests-k-misc.js:T['K-backups']) |  |
| 115 | Platform | Import from CSV / other apps | knowledge-based | Present | E-csv-template pass (tests-e-focus.js:T['E-csv-template']); K-tt-import-export pass (tests-k-misc.js:T['K-tt-import-export']) |  |
| 116 | Customisation | Colour themes | knowledge-based | Present | F-themes pass (tests-f-views.js:T['F-themes']) |  |
| 117 | Customisation | Follow system dark mode | knowledge-based | Present | F-dark-system pass (tests-f-views.js:T['F-dark-system']) |  |
| 118 | Customisation | Hide / show sidebar views | knowledge-based | Present | F-td-hide-views-start pass (tests-f-views.js:T['F-td-hide-views-start']); B-navhide pass (tests-b-lists.js:T['B-navhide']) |  |
| 119 | Customisation | Choose the start view | knowledge-based | Present | F-td-hide-views-start pass (tests-f-views.js:T['F-td-hide-views-start']) |  |
| 120 | Tasks | Markdown in the task description | knowledge-based | Present | C-markdown pass (tests-c-tasks.js:T['C-markdown']) |  |
| 121 | Tasks | Duplicate a task | knowledge-based | Present | C-dup-move-note pass (tests-c-tasks.js:T['C-dup-move-note']) |  |
| 122 | Tasks | Move a task to another project | knowledge-based | Present | C-dup-move-note pass (tests-c-tasks.js:T['C-dup-move-note']); A-td-reparse pass (tests-a-capture.js:T['A-td-reparse']) |  |
| 123 | Tasks | Copy a link that opens the task | knowledge-based | Present | C-copy-link pass (tests-c-tasks.js:T['C-copy-link']) |  |
| 124 | Tasks | Multi-select and bulk edit | knowledge-based | Present | C-multiselect pass (tests-c-tasks.js:T['C-multiselect']) |  |
| 125 | Tasks | Drag to reorder tasks by hand | knowledge-based | Present | C-drag-order pass (tests-c-tasks.js:T['C-drag-order']) |  |
| 126 | Tasks | Delete tasks (with undo) | knowledge-based | Present | C-delete-undo pass (tests-c-tasks.js:T['C-delete-undo']) |  |
| 127 | Tasks | Print a project (uncertain) | knowledge-based | Present | F-td-print pass (tests-f-views.js:T['F-td-print']) |  |
| 128 | Views | Board layout for Today, Upcoming and filters too (uncertain) | knowledge-based | Present | F-td-board-today pass (tests-f-views.js:T['F-td-board-today']) |  |
| 129 | Views | Calendar events shown in Today and Upcoming | knowledge-based | Present | D-cal-ics pass (tests-d-time.js:T['D-cal-ics']) |  |
| 130 | Sub-tasks | Completing a parent completes its sub-tasks | knowledge-based | Present | C-parent-completes pass (tests-c-tasks.js:T['C-parent-completes']) | By default a toast asks ("Complete them"); automatic with the setting on. |
| 131 | Tasks | Reopen a completed task | knowledge-based | Present | C-reopen pass (tests-c-tasks.js:T['C-reopen']) |  |
| 132 | Sections | Sections in the Inbox (uncertain) | knowledge-based | Present | F-td-inbox-sections pass (tests-f-views.js:T['F-td-inbox-sections']) |  |
| 133 | Dates | Type natural language in the task's date field | knowledge-based | Present | D-td-nl-field pass (tests-d-time.js:T['D-td-nl-field']) |  |
| 134 | Views | Task counts next to projects and views | knowledge-based | Present | F-td-counts pass (tests-f-views.js:T['F-td-counts']) |  |
| 135 | Projects | Reorder projects in the sidebar by drag | knowledge-based | Present | F-td-project-reorder pass (tests-f-views.js:T['F-td-project-reorder']) |  |
| 136 | Tasks | Add a task directly above or below another | knowledge-based | Present | C-add-above-below pass (tests-c-tasks.js:T['C-add-above-below']) |  |
| 137 | Quick add | Editing a task name re-reads tokens | knowledge-based | Present | A-td-reparse pass (tests-a-capture.js:T['A-td-reparse']) |  |
| 138 | Projects | Delete a project | knowledge-based | Present | F-td-delete-project pass (tests-f-views.js:T['F-td-delete-project']) |  |
| 139 | Customisation | Start-of-week setting used by dates and calendars | knowledge-based | Present | F-td-weekstart pass (tests-f-views.js:T['F-td-weekstart']) |  |
| 140 | Recurring | Recurring with a time of day | knowledge-based | Present | D-td-timeofday pass (tests-d-time.js:T['D-td-timeofday']) |  |
| 141 | Keyboard | "t" on the selected task opens its date | knowledge-based | Present | F-td-keys-selected pass (tests-f-views.js:T['F-td-keys-selected']) |  |
| 142 | Tasks | "* " prefix makes an uncompletable task | knowledge-based | Present | A-td-uncompletable pass (tests-a-capture.js:T['A-td-uncompletable']) |  |
| 143 | Reminders | Snooze a reminder from the notification | knowledge-based | Present | G-push pass (tests-g-server.js:T['G-push']); D-snooze pass (tests-d-time.js:T['D-snooze']) |  |
| 144 | Views | Add a task on a day picked in the calendar layout | knowledge-based | Present | F-td-cal-add-day pass (tests-f-views.js:T['F-td-cal-add-day']) |  |
| 145 | Tasks | Markdown formatting in task names shown in lists | knowledge-based | Present | C-md-names pass (tests-c-tasks.js:T['C-md-names']) |  |
| 146 | Quick add | Quick Add reads dates in the app language | knowledge-based | Present | A-td-lang pass (tests-a-capture.js:T['A-td-lang']) |  |
| 147 | Templates | Template gallery of ready-made projects | knowledge-based | Present | E-project-template pass (tests-e-focus.js:T['E-project-template']) |  |
| 148 | Integrations | Ramble: speak freely, AI makes separate tasks (uncertain) | knowledge-based | Present | H-ramble pass (tests-h-ai.js:T['H-ramble']) |  |
| 149 | Keyboard | z / Ctrl+Z undoes the last action | knowledge-based | Present | C-z-undo pass (tests-c-tasks.js:T['C-z-undo']); C-undo pass (tests-c-tasks.js:T['C-undo']) |  |
| 150 | Customisation | Time format setting (12 / 24 h) | knowledge-based | Present | F-timeformat pass (tests-f-views.js:T['F-timeformat']); F-timeformat-de pass (tests-f-views.js:T['F-timeformat-de']) |  |
| 151 | Customisation | Todoist look: warm sidebar, flat rows with priority circles, task opens in a centred window | knowledge-based | Present | F-td-look pass (tests-f-views.js:T['F-td-look']); F-look-phone pass (tests-f-views.js:T['F-look-phone']) |  |

## Changed vs previous report (round 9)

| # | Feature | Round 9 | Round 10 | Reason |
|---|---|---|---|---|
| 10 | +name assigns the task to a collaborator | Partial | Present | Builder claim (round "collab", COLL-02) confirmed: in a shared space on the sync server, "+Ann Lee" in quick add set assigneeId to the member, and the member's own device listed it under Assigned to me (I-share-assign). |
| 22 | Timed tasks with a duration shown as a block in calendar layouts | Present | Partial | New finding: a Todoist-dated timed task with a duration is not drawn on the Week / Day time grid (D-td-duration-block). Round 9 tested a start-dated block. |
| 56 | Share projects, invite people, roles | Missing | Present | Builder claim COLL-01 confirmed end to end on the real server: "Share this project…" (Ctrl+K) moved the project into a new shared space (personal copy to Trash), an invite link (role Editor, join at once) let a second device join as "Ann Lee", and that device saw the project (I-share-assign). |
| 96 | Two-way Google Calendar sync | Present | Partial | Strict reading: the Google two-way path exists only through the claude.ai connector; I could not exercise it (no connector, no Google fake for MCP), and the web page, installed web app and native apps have no Google two-way path. Round 9 accepted the builders' connector fake. |

## Builder claims

New claims since round 9 in docs/benchmarks/FULL-TODOIST.md: #10 (COLL-02) and #56 (COLL-01) — **both confirmed** (I-share-assign, run against the copy's real server with TRELLIS_SYNC_SPACES=1). Gap-line claims: W12C-01/02 (storage quota → IndexedDB) and W12U-10 (faster completion in big projects) are not rows and were not re-measured this round.

## Bugs

| # | Severity | Bug | Steps | Expected | Actual |
|---|---|---|---|---|---|
| 1 | Medium | Todoist-dated timed tasks are missing from the calendar time grid | Todoist quick-add style; type "Deep work tomorrow 10am for 90 min"; open Calendar → Week (or Day for tomorrow) | A 10:00–11:30 block on Tuesday, like a start-dated task | The task (stored as planned 2026-11-17T10:00, estimate 90) is not on the grid; it is listed in "Plan next actions" as unscheduled. Month and Schedule show it as a chip (D-td-duration-block, probe29.js) |
| 2 | Low | Full multi-word project name after # leaves words in the title | Todoist style; type "Prep #Launch the club newsletter" and press Enter without picking the suggestion | Task "Prep" in project "Launch the club newsletter" | Project is set, but the title becomes "Prep the club newsletter" (probe6.js) |
| 3 | Low | "+First name" does not match a space member with a full name | Shared space with member "Ann Lee"; type "Proofread +Ann" in quick add | Assigned to Ann Lee (Todoist suggests collaborators after +) | assignee "Ann" as free text, no member id; "+Ann Lee" works (I-share-assign first run) |
| 4 | Low | Dragging a repeating task in Upcoming to another day does nothing | Todoist style, example data; Upcoming; drag "Water the plants" onto Wed 18 | Its next date moves to 18 Nov (as a one-off task does: F-td-upcoming-drag) | The drop is received (drop event on the Wed group, task id in the data) but the date stays 2026-11-16; the dragged row is the Thu 19 repeat preview (probe25.js) |

## PWA column (rows scored N/A (web) or Native)

- #34 Location reminders — N/A (web). PWA: no (no background geofencing).
- #100 Gmail / Outlook add-ins — Missing. PWA: no (mail add-ins are separate Office / Workspace add-on packages).
- #103 Voice assistants (Siri / Google / Alexa) — Partial. PWA: partial (URLs / protocol handler from Shortcuts; no assistant integration).
- #109 System-wide Quick Add hotkey — Native — not testable here. PWA: no (no global shortcuts for web apps).
- #110 Apps for desktop, mobile, watch — Native — not testable here. PWA: partial (installable on desktop and phones; no watch).
- #111 Home-screen widgets — Missing. PWA: partial (Windows 11 Widgets board, Edge only).

Existing PWA build tested over http://127.0.0.1 (served by the sync server): service worker install and offline reload (G-pwa-offline), share target (G-share-target), Web Push with notification actions (G-push, G-sw-actions), two-device sync (G-sync-2dev).

## Prioritised gap list

S ≤ 1 day, M ≤ 1 week, L > 1 week; most user-visible first.

| Priority | Gap (rows) | Effort | Build hint |
|---|---|---|---|
| 1 | Todoist-dated timed tasks on the calendar time grid (22) | S | In js/calendar/calendar.js treat a timed planned date (plus estimate) like start when there is no start, for the grid and drag/resize |
| 2 | Google Calendar two-way outside claude.ai (96) | L | Google OAuth (PKCE) + a REST adapter beside graphAdapter in js/integrations/sources.js |
| 3 | Gmail / Outlook add-ins (100) | L | An Outlook add-in (manifest + task pane) and a Workspace add-on posting to the e-mail-in / capture endpoint |
| 4 | Voice assistants (103) | L | App Intents / Android shortcuts in the native shells calling the URL actions; Alexa skill via the REST API |
| 5 | Home-screen widgets (111) | L | WidgetKit / Glance widgets in the mobile shell; manifest "widgets" for Windows 11 PWAs |
| 6 | Board columns from sections (62, Different) | M | Offer "Group by section" as the board column source in project Kanban |
| 7 | +First-name assignment | S | In the collab QA layer match a member when the typed name is a unique prefix of one member name |
| 8 | Multi-word #Project typed in full | S | In parse.js prefer the longest project name that matches the words after # before cutting the title |
| 9 | Repeating-task drag in Upcoming | S | Resolve the preview row to its source task in moveToDay |
| 10 | Listed Slack / Zapier apps (101, Present) | M | Publish a Zapier app and a Slack slash command on top of the existing webhooks |

## Test observations

- 218 tests in results-all.json (one full run plus fixed reruns, see the TickTick report); the only failing test is D-td-duration-block (row 22).
- Server rows ran against the copy's real server: e-mail in (JSON and raw RFC 822), calendar feed, REST (ETag / If-Match, 412 on stale), outgoing webhook with HMAC check, incoming webhook, Slack digest, e-mail reminder over SMTP, Web Push decrypted with my own RFC 8291 code with Complete / Snooze callbacks and a forged token refused (404), two PWA devices syncing in about 2 s.
- AI rows used my own OpenAI-compatible fake (chat completions and audio transcriptions); Ramble recorded from Chromium's fake microphone.
- Phone width (400 px, dark) for the Todoist look: no horizontal scroll (F-look-phone).
- Nothing was written outside the audit folder.
