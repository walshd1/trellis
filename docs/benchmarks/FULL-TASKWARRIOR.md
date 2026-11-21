# Full benchmark: Trellis vs Taskwarrior (round 1)

- **Tool:** Taskwarrior 3.x (command-line task manager, TaskChampion storage and sync), plus the main ecosystem pieces: taskwarrior-tui, Timewarrior through the on-modify hook, the TaskChampion sync server (and the legacy Taskserver), and Bugwarrior. MIT-licensed. I studied behaviour only. I copied no Taskwarrior code, and the specs below describe behaviour.
- **Source basis:** docs. taskwarrior.org could not be reached from this session (DNS blocked by the network policy), so the inventory comes from the official man pages and repository files on `raw.githubusercontent.com/GothenburgBitFactory/taskwarrior/develop`: `doc/man/task.1.in` (commands, filters, modifiers, virtual tags, dates, frequencies, contexts), `taskrc.5.in` (reports, urgency coefficients, UDAs, colours, contexts, recurrence settings), `task-color.5.in`, `task-sync.5.in`, `README.md`, `ChangeLog`. taskwarrior-tui, Timewarrior and Bugwarrior rows come from product knowledge (their docs sites were not fetched). Source keys are listed under "Sources".
- **Date:** 2026-11-21.
- **Trellis commit:** `8c20f36` (branch feat/sync-and-native). I tested a frozen copy at `scratchpad/tw-audit/` (app/ and server/, node_modules symlinked). I wrote nothing in /home/user/trellis.
- **Previous report:** none (first Taskwarrior audit).
- **How the tests ran:**
  - Playwright Chromium, en-US, 1280×860, clock pinned to Monday 2026-11-16 10:00, `ACT.examples()` loaded. Any page error fails the run (none occurred).
  - Filters were run through the app's own `compileSearchQuery` (the search box and saved-filter compiler, including the wave-11 wrapper and the property `cf.` wrapper) on four fixture tasks in a two-level project, so each row checks which tasks match.
  - Dates and recurrence went through `QuickAdd.parseDate` / `QuickAdd.parse`; quick add `/done` and the NOT search were driven through the real input box.
  - Import: a Taskwarrior 3 export fixture (`tw-export.json`: 6 tasks with project hierarchy, tags, priority, due, scheduled, wait, depends, an annotation, a UDA `estimate`, a recurring template with `mask` and a child with `parent`/`imask`, a completed task, a started task) was fed to every JSON importer Trellis has.
  - Server: `node --test` on the frozen copy's `encrypted.test.js`, `wave10-int.test.js`, `merge.test.js` (38/38 pass).
- **Runner:** `NODE_PATH=/opt/node22/lib/node_modules node run.js` writes `results.json` (test id → pass/fail + message); `python3 gen.py` builds the tables and stops if a Present row cites a failing test. 64 probes: 45 pass, 19 fail (all failures are gaps or bugs listed below).
- **Mapping rules used.** A CLI is not required. A saved filter with views counts as a custom report, a workspace as a context, the detail drawer as `task edit`, sandboxed plug-ins / webhooks / REST / MCP as the scripting surface. Rows that only make sense on a command line (aliases, `rc.` overrides, rc includes) are N/A. Rows where Trellis reaches the same user goal another way are "Different by design" and leave the denominator unchanged, as in the other reports.

## Score

| Status | Count |
|---|---|
| Present | 119 |
| Partial | 50 |
| Missing | 29 |
| Different by design | 4 |
| N/A (command line only) | 3 |
| Native — not testable here | 0 |
| **Total rows** | **205** |
| **Coverage** = Present ÷ (all − N/A − Native) | 119 ÷ 202 = **58.9%** |
| **Coverage incl. partial** = (Present + 0.5 × Partial) ÷ same | (119 + 25) ÷ 202 = **71.3%** |

Trellis is strong where Taskwarrior overlaps a GUI task manager: commands, contexts, sync, the TUI workflow, recurrence and time tracking. It is weak on Taskwarrior's own signatures: urgency (none of its 10 rows Present), its date vocabulary, virtual tags, dependency-aware readiness, synchronous hooks, and import of Taskwarrior data.

## Group breakdown

| Group | Rows | Present | Partial | Missing | By design | N/A | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|
| Attributes | 19 | 13 | 2 | 3 | 1 | 0 | 68% | 74% |
| UDAs | 12 | 8 | 2 | 2 | 0 | 0 | 67% | 75% |
| Filters | 22 | 14 | 6 | 2 | 0 | 0 | 64% | 77% |
| Virtual tags | 15 | 5 | 6 | 3 | 0 | 1 | 36% | 57% |
| Dates | 14 | 5 | 6 | 2 | 1 | 0 | 36% | 57% |
| Recurrence | 10 | 8 | 2 | 0 | 0 | 0 | 80% | 90% |
| Urgency | 10 | 0 | 1 | 8 | 1 | 0 | 0% | 5% |
| Commands | 23 | 17 | 4 | 0 | 0 | 2 | 81% | 90% |
| Reports | 20 | 11 | 8 | 1 | 0 | 0 | 55% | 75% |
| Custom reports | 8 | 3 | 3 | 2 | 0 | 0 | 38% | 56% |
| Colours | 7 | 4 | 1 | 2 | 0 | 0 | 57% | 64% |
| Hooks | 6 | 1 | 4 | 1 | 0 | 0 | 17% | 50% |
| Import / export | 6 | 3 | 1 | 2 | 0 | 0 | 50% | 58% |
| Sync | 8 | 7 | 0 | 0 | 1 | 0 | 88% | 88% |
| Data management | 3 | 2 | 1 | 0 | 0 | 0 | 67% | 83% |
| taskwarrior-tui | 12 | 11 | 1 | 0 | 0 | 0 | 92% | 96% |
| Timewarrior | 6 | 4 | 1 | 1 | 0 | 0 | 67% | 75% |
| Bugwarrior | 4 | 3 | 1 | 0 | 0 | 0 | 75% | 88% |

## Full table

Evidence: a test id from run.js (✓ passed, ✗ failed) or a file:line in the frozen copy (app/js unless noted). Every Present row that cites a test cites a passing one (checked by gen.py).

| # | Group | Feature (Taskwarrior behaviour) | Source | Status | Evidence | Gap note |
|---|---|---|---|---|---|---|
| 1 | Attributes | description: free-text title of a task | T1 | **Present** | core.js:311 createTask (title) |  |
| 2 | Attributes | project with dotted hierarchy (Home.Garden); project:Home also matches sub-projects | T1 | **Present** | F-project-hier ✓, F-mw-project ✓ | Projects have parentId; every project filter includes descendants. |
| 3 | Attributes | tags (+tag / -tag on add, modify and filter) | T1 | **Present** | F-tag-exclude ✓, parse.js:1932 (+tag term) | Hierarchical tags too (a/b). |
| 4 | Attributes | priority H / M / L / none | T1,R5 | **Present** | F-prio-cmp ✓, CONTRACT Task model (0..5) | Six levels; priority styles H/M/L-like (low/medium/high/urgent). |
| 5 | Attributes | due date and time | T1 | **Present** | F-due-before ✓ |  |
| 6 | Attributes | scheduled: the date work can start; feeds +READY and urgency | T1 | **Partial** | CONTRACT `planned`; parse.js:1947 planned: | Mapped to planned (shows on that day, never hides). It does not gate a READY state and carries no urgency (no urgency). |
| 7 | Attributes | wait: task hidden from reports until the date; +WAITING | T1 | **Present** | ATTR-wait ✓ (engine.js:152 isAvailable/startPassed) | Trellis start (defer) date hides the task from Next / Focus until then; Upcoming lists it. |
| 8 | Attributes | until: task expires and is deleted automatically at the date | T1 | **Missing** | grep: no expiry field outside recurrence ends | Only a repeating series has an end date (R-until). |
| 9 | Attributes | start / stop: task becomes active (+ACTIVE), start time recorded | T1 | **Present** | TT-start-stop ✓ (ui-sp.js:379 spStart / spStop) | Time tracking; one task tracked at a time (Taskwarrior allows several active tasks). |
| 10 | Attributes | end: completion timestamp | T1 | **Present** | CONTRACT completedAt; core.js:361 |  |
| 11 | Attributes | entry / modified timestamps, filterable | T1 | **Present** | F-created ✓; parse.js:1647 date fields created / updated |  |
| 12 | Attributes | depends: task depends on other tasks (by id/uuid) | T1 | **Present** | DEP-blocked-label ✓ (engine.js:427 RELATIONS blocked/blocking, inverse kept) | Plus subtask, precedes/follows, related, duplicate. |
| 13 | Attributes | Blocked tasks drop out of ready lists until their dependencies are done | T1,T4 | **Missing** | DEP-ready-excludes-blocked ✗ (blocked task still available in Next) | engine.js:152 isAvailable never calls isBlocked; only a 'Blocked' label shows (ui-base.js:229). Sequential projects/groups do gate. |
| 14 | Attributes | recur / mask / imask / parent: recurrence template with child instances | T6 | **Different by design** | recur.js; CONTRACT Recurrence Rule | Trellis keeps the rule on the live task and makes the next one on completion (no template record, no mask). Same user goal. |
| 15 | Attributes | annotations: timestamped notes added to a task | T1 | **Present** | ANN-search (stamp ✓); ui-detail.js:232 comments | Task comments carry a timestamp; edit and delete exist. |
| 16 | Attributes | UUID per task, stable across replicas | T1 | **Present** | ids.js (16-char random ids, never rewritten) | Not RFC-4122 UUIDs, but stable unique ids everywhere (API, sync, filter id:). |
| 17 | Attributes | short working-set ids (1, 2, 3) used in commands; renumbered by gc | T1 | **Partial** | core.js:425 copy.num / p.nextNum; plane identifiers (KIT-12) | Sequence numbers exist only for tasks in a project (identifier per project); never renumbered, no ids for loose tasks. |
| 18 | Attributes | status values pending / completed / deleted / waiting / recurring | T1 | **Present** | CONTRACT status + deletedAt | GTD statuses are richer; deleted = Trash. |
| 19 | Attributes | Arbitrary unknown attributes kept on import/modify (orphan UDAs) | T5 | **Missing** | redteam-client.js cleanData; W9D.modelFields (plug-in API rejects unknown fields) | Unknown fields are not kept (see import rows). |
| 20 | UDAs | Define a UDA of type string | T5 | **Present** | appflowy-db.js PROP_TYPES text | Per-project properties (and a property library: js/objects.js). |
| 21 | UDAs | UDA of type numeric | T5 | **Present** | appflowy-db.js number (formats) |  |
| 22 | UDAs | UDA of type date | T5 | **Present** | appflowy-db.js date / daterange |  |
| 23 | UDAs | UDA of type duration | T5 | **Partial** | appflowy-db.js number format.time | Number shown as time; no ISO-8601 duration input (P1W, 3d). |
| 24 | UDAs | UDA of type uuid (reference to another task) | T5 | **Present** | appflowy-db.js relation | Relation property links tasks. |
| 25 | UDAs | uda.X.values: allowed value list (ordered, sorts by list order) | T5 | **Present** | appflowy-db.js select / multi options |  |
| 26 | UDAs | uda.X.default: default value on add | T5 | **Missing** | no default in project.fields shape (CONTRACT afd) |  |
| 27 | UDAs | uda.X.label: column heading | T5 | **Present** | property name |  |
| 28 | UDAs | UDAs are global: usable on every task and in every report | T5 | **Partial** | CONTRACT afd: fields live on project.fields | Properties are per project; a saved filter across projects cannot add a column for a property defined in several projects as one field. The property library copies definitions. |
| 29 | UDAs | Filter on a UDA with modifiers (estimate.any:, size:large) | T5 | **Present** | CONTRACT afd Filters: cf.<Name> op value, is [not] empty |  |
| 30 | UDAs | UDA columns and sort in reports | T5 | **Present** | CONTRACT afd view cols cf:<id> | Project views (table) sort/group by a property. |
| 31 | UDAs | uda.X.indicator and colour rules per UDA value | T5,T8 | **Missing** | grep: no property colour rule | Select options have colours on chips only. |
| 32 | Filters | Bare words search description and annotations (task foo list) | T2 | **Partial** | F-word ✓, ANN-search ✗ | Words search title + notes; comments (annotations) are not searched. |
| 33 | Filters | Quoted phrase | T2 | **Present** | F-phrase ✓ |  |
| 34 | Filters | Regular expressions /fo+/ (rc.regex) | T2 | **Present** | F-regex ✓ (wave11-search.js:589) | Title and notes. |
| 35 | Filters | attr.before / .after / .under / .over (also on dates and priority) | T2 | **Present** | F-due-before ✓, F-prio-cmp ✓ | Vikunja dialect < > on dates, priority, percent, estimate. |
| 36 | Filters | attr.by (inclusive <=) | T2 | **Present** | parse.js:1624 cmpNum <= |  |
| 37 | Filters | attr.none / attr.any | T2 | **Present** | F-none ✓, F-any ✓ |  |
| 38 | Filters | attr.is / attr.isnt (exact) | T2 | **Present** | F-project-not ✓, F-prio-in ✓ |  |
| 39 | Filters | attr.has / attr.hasnt (substring) | T2 | **Present** | F-has ✓; F-tag-exclude ✓ (-word) | like %x% and -x. |
| 40 | Filters | attr.startswith / attr.endswith | T2 | **Present** | F-startswith ✓, F-endswith ✓ | title/description/labels like x% / %x. |
| 41 | Filters | attr.word / attr.noword (whole word) | T2 | **Present** | F-word-mod ✓ (/\bfoo\b/) | Through regex word boundaries; no dedicated modifier. |
| 42 | Filters | Modifiers on any attribute (project.not:, tags.has:, description.endswith:) | T2 | **Partial** | parse.js:1575 compileVikunja VK_FIELDS | Fixed field list (title, description, labels, project, dates, priority…); 'like' only on text fields, not on project. |
| 43 | Filters | and / or with 'and' binding tighter | T2 | **Present** | F-paren ✓, F-or ✓ |  |
| 44 | Filters | Negation ! / not on a term | T2 | **Present** | F-trellis-not ✓, F-tag-exclude ✓ |  |
| 45 | Filters | Negating a parenthesised group ! ( … ) | T2 | **Partial** | F-not-group-mw ✓ (-( … )), F-not-paren ✗ (Vikunja dialect: 'Expected a field name') | Works in the word dialect, not together with && / || field conditions. |
| 46 | Filters | xor operator | T2 | **Missing** | F-xor ✗ |  |
| 47 | Filters | Relational operators = (approx.) and == (exact), != and !== | T2 | **Partial** | parse.js:1605 ops | = / != exist; no approximate-vs-exact distinction. |
| 48 | Filters | Parentheses for precedence | T2 | **Present** | F-paren ✓ |  |
| 49 | Filters | ID and ID ranges as filters (1-5,8), UUID / short-UUID filters | T2 | **Partial** | F-id ✓ | id: exact or prefix; no ranges or lists. |
| 50 | Filters | Report filter combined with the command-line filter (parenthesised) | T2 | **Present** | REP-custom ✓ + search box narrows the view |  |
| 51 | Filters | Filters on dates with named dates (due.before:eom) | T2,T3 | **Partial** | F-date-math ✓ (now+7d, now/w) | Elasticsearch-style date math, not Taskwarrior's named dates (eom, eow…). |
| 52 | Filters | Filter by status (status:pending / completed / deleted) | T2 | **Present** | parse.js:1786 status:, trash view |  |
| 53 | Filters | limit:N (rows shown) / limit:page | T2 | **Missing** | grep: no limit term |  |
| 54 | Virtual tags | +ACTIVE (started tasks) | T2 | **Partial** | TT-start-stop ✓ | The tracked task shows in the header and Worklog; no filter term for it. |
| 55 | Virtual tags | +ANNOTATED | T2 | **Missing** | grep parse.js: no comments term |  |
| 56 | Virtual tags | +BLOCKED / +UNBLOCKED | T2 | **Missing** | DEP-filter-blocked ✗ | 'blocked' is read as a text search. |
| 57 | Virtual tags | +BLOCKING | T2 | **Missing** | parse.js: no relation terms |  |
| 58 | Virtual tags | +PENDING / +COMPLETED / +DELETED | T2 | **Present** | parse.js:1786 status:, trash |  |
| 59 | Virtual tags | +DUE (due within rc.due days), +TODAY, +TOMORROW, +YESTERDAY | T2 | **Present** | F-overdue ✓, parse.js:1918 today/tomorrow/N days, dueSoonDays setting | Yesterday via date math dueDate >= now-1d/d. |
| 60 | Virtual tags | +WEEK / +MONTH / +QUARTER / +YEAR | T2 | **Partial** | dateMath parse.js:1509 (/w /M /y rounding) | Week, month and year by date math; no quarter rounding. |
| 61 | Virtual tags | +OVERDUE | T2 | **Present** | F-overdue ✓ |  |
| 62 | Virtual tags | +PROJECT / +PRIORITY / +TAGGED (has attribute) | T2 | **Present** | F-noproj ✓, F-notag ✓, todoistAtom no priority | Negated 'no project' etc. |
| 63 | Virtual tags | +READY (pending, not blocked, scheduled passed, not waiting) | T2,T4 | **Partial** | Next view = Engine.isAvailable (engine.js:152) | Available covers start/defer and on-hold, but blocked tasks are not excluded. |
| 64 | Virtual tags | +SCHEDULED / +WAITING / +UNTIL | T2 | **Partial** | parse.js:1947 planned:any; Vikunja startDate > now | No until. |
| 65 | Virtual tags | +INSTANCE / +TEMPLATE / +PARENT / +CHILD | T2 | **Partial** | parse.js:1957 recurring; todoistAtom subtask | Recurring and subtask exist; no template records. |
| 66 | Virtual tags | +LATEST | T2 | **Present** | ui-base.js:539 sort created | Newest first sort. |
| 67 | Virtual tags | +UDA / +ORPHAN | T2 | **Partial** | cf.X is not empty | Per property only. |
| 68 | Virtual tags | Adding or removing a virtual tag is an error | T2 | **N/A** |  | No virtual tags. |
| 69 | Dates | Exact dates in rc.dateformat and ISO-8601 (2013-03-14T22:30:00Z) | T3 | **Partial** | D-iso ✗ (YYYY-MM-DD and US M/D read; ISO with Z → null) |  |
| 70 | Dates | now / today / yesterday / tomorrow | T3 | **Partial** | D-basic ✗ (yesterday → null), D-relative (now → null) | today/tomorrow fine; yesterday and now not read as dates. |
| 71 | Dates | Weekday names (fri, friday) = next occurrence | T3 | **Present** | D-weekday ✓ (fri → 2026-11-20) |  |
| 72 | Dates | Ordinal day numbers (23rd) | T3 | **Present** | D-ordinal ✓ |  |
| 73 | Dates | Durations as offsets (3wks, 1day, 9hrs) | T3 | **Partial** | D-relative ✗ (in 3 days ✓; 3wks / 9hrs → null) |  |
| 74 | Dates | sow / soww / som / soq / soy | T3 | **Missing** | D-sow-eoy ✗ (all null) |  |
| 75 | Dates | eow / eoww / eom / eoq / eoy / eod | T3 | **Partial** | D-sow-eoy ✗, D-endof-words ✓ (end of month) | Only the phrase 'end of month'. |
| 76 | Dates | later / someday (wait forever) | T3 | **Different by design** | D-later-someday (null); Someday status | Trellis has a Someday status for the same goal. |
| 77 | Dates | Named holidays (easter, goodfriday, pentecost…) as dates | T3 | **Missing** | D-holidays ✗ | Holiday calendars exist for display and skipping (org-extra.js:7) but are not date words. |
| 78 | Dates | Date arithmetic in input (due:eom+2d, task calc) | T3 | **Partial** | F-date-math ✓ (filters only) | No arithmetic in quick add. |
| 79 | Dates | Times of day (monday 3pm) | T3 | **Present** | D-timed ✓ (monday 3pm → 2026-11-23T15:00) |  |
| 80 | Dates | rc.dateformat / per-report date formats | T8 | **Partial** | mindwtr-gaps.js:727 Date format setting | One global format; no per-view format. |
| 81 | Dates | rc.weekstart, week numbers | T8 | **Present** | i18n-extra.js:119 weekStartFor; settings.weekStart |  |
| 82 | Dates | Relative age display (Age column 2d, due in 3d) | T4 | **Present** | ui-base.js:205 relative dates |  |
| 83 | Recurrence | daily / weekly / monthly / yearly and N-intervals (2wks, 3mo) | T6 | **Present** | R-periods ✓ |  |
| 84 | Recurrence | weekdays | T6 | **Present** | R-periods ✓ (every weekday → Mon–Fri) | Skips holidays too (recurrence.skipHolidays). |
| 85 | Recurrence | Word synonyms biweekly / fortnight / quarterly / semiannual / biannual | T6 | **Partial** | R-tw-synonyms ✗ (annually ✓; others null) | 'every 2 weeks', 'every 3 months', 'every 6 months' work. |
| 86 | Recurrence | Sub-day periods (hourly, 4h) | T6 | **Present** | R-hourly ✓ (every 4 hours) | 'hourly' itself is not read. |
| 87 | Recurrence | until: end of the series | T6 | **Present** | R-until ✓ | Also 'after N'. |
| 88 | Recurrence | recurrence.limit: N pending instances generated ahead | T6 | **Partial** | R-limit-ahead (1 open instance); ui-plan.js:100 upcomingRepeats | Future occurrences show read-only in Upcoming/Forecast; they are not real tasks you can act on early. |
| 89 | Recurrence | Child keeps wait / scheduled offsets relative to due | T6 | **Present** | CONTRACT recurrence: every other date moves by the same delta |  |
| 90 | Recurrence | Modify or delete the whole series (template) vs one instance | T6 | **Present** | engine.js detachOccurrence, Recur.skip, paused | Edit rule, skip, detach one, pause. |
| 91 | Recurrence | recurring report | T4 | **Present** | ui-sp-vik.js:416 spv-recurring |  |
| 92 | Recurrence | Monthly on a fixed day / last day / nth weekday | T6 | **Present** | R-periods (every 15th, every last friday) ✓ |  |
| 93 | Urgency | Computed urgency value per task, shown as a column | T7 | **Missing** | grep 'urgency' app/js: only importers.js header alias |  |
| 94 | Urgency | Reports sorted by urgency (next report) | T7 | **Partial** | engine.js:176 sortNext | Next is sorted by due bucket, priority, start, age — a fixed order, not a score. |
| 95 | Urgency | Built-in coefficients (next 15, due 12, blocking 8, priority 6/3.9/1.8, scheduled 5, active 4, age 2, annotations/tags/project 1, waiting −3, blocked −5) | T7 | **Missing** | — |  |
| 96 | Urgency | Due coefficient scaled by distance to due (−7…+14 days) | T7 | **Missing** | — |  |
| 97 | Urgency | Age coefficient with urgency.age.max | T7 | **Missing** | — |  |
| 98 | Urgency | Per-tag, per-project and per-keyword coefficients (urgency.user.*) | T7 | **Missing** | — |  |
| 99 | Urgency | Per-UDA and per-UDA-value coefficients | T7 | **Missing** | — |  |
| 100 | Urgency | urgency.inherit (blocking task inherits urgency of what it blocks) | T7 | **Missing** | — |  |
| 101 | Urgency | Filter on urgency (urgency.over:10) | T7 | **Missing** | — |  |
| 102 | Urgency | Special 'next' tag boosts a task to the top | T7 | **Different by design** | Today's Focus star / My Day (CONTRACT focused, myDay) | Same intent, manual star instead of a tag weight. |
| 103 | Commands | add with inline attributes (project:, +tag, due:, priority:) | T1 | **Present** | parse.js:814 QuickAdd.parse (dialects incl. /due: /priority:) |  |
| 104 | Commands | modify one task | T1 | **Present** | core.js:332 updateTask |  |
| 105 | Commands | modify many tasks matched by a filter | T1 | **Present** | main.js:91 bulk bar (status, project, tags + BULK_EXTRA priority…) | Select rows (x / shift-click), not 'filter then modify'. |
| 106 | Commands | Bulk confirmation (rc.bulk, rc.confirmation) | T8 | **Partial** | fixes-data.js:13 confirmDelete; bulk trash offers Undo | Deletes confirm; bulk modifications apply at once (undo only for some). |
| 107 | Commands | annotate / denotate | T1 | **Present** | ui-detail.js:232 comments (add, edit, delete) |  |
| 108 | Commands | append / prepend to the description | T1 | **Present** | drawer title edit | Single task; no bulk append. |
| 109 | Commands | done (with modifications) | T1 | **Present** | core.js:361 completeTask |  |
| 110 | Commands | delete (to deleted status) and purge (remove for good) | T1 | **Present** | core.js:393 trashTask, :414 purgeTask; engine.js lifecycle trashDays | Trash, restore, delete forever, auto-purge after 90 days. |
| 111 | Commands | start / stop | T1 | **Present** | TT-start-stop ✓; Y key ui-sp.js:582 |  |
| 112 | Commands | duplicate | T1 | **Present** | CMD-duplicate ✓ (core.js:423) |  |
| 113 | Commands | log: add an already-completed task | T1 | **Partial** | CMD-log ✗ (status done but completedAt null) | Quick add '/done' works in Trellis and Mindwtr styles, but see bug 2. |
| 114 | Commands | edit: all fields at once in $EDITOR | T1 | **Present** | ui-detail.js drawer | GUI form instead of a text file. |
| 115 | Commands | undo: multi-level journal of operations | T1 | **Partial** | UNDO-multi ✗ (only the last action); core.js:570 S.lastUndo | Activity log keeps history but cannot roll back. |
| 116 | Commands | information: all attributes plus full change history | T4 | **Present** | INFO-activity ✓ (core.js:322 activity log) |  |
| 117 | Commands | count | T4 | **Present** | sidebar counts |  |
| 118 | Commands | context define / list / show / none / delete | T9 | **Present** | CTX-read-write ✓ (org-extra.js:381 OrgWs) | Workspaces act as contexts. |
| 119 | Commands | Context read filter applied to every report | T9 | **Present** | CTX-read-write ✓ |  |
| 120 | Commands | Context write filter applied to new tasks (add/log) | T9 | **Present** | CTX-read-write ✓ (new task gets the workspace) |  |
| 121 | Commands | Context defined by an arbitrary filter (context.work.read=+work or project:Job) | T9 | **Partial** | org-extra.js workspaces; OmniFocus Focus (pfocus) | Workspaces are explicit buckets, not filter expressions; a saved filter can't be made the global context. |
| 122 | Commands | Aliases for commands (alias.rm=delete) | T8 | **N/A** |  | No command line. |
| 123 | Commands | rc.<name>:<value> overrides and rc include files | T8 | **N/A** |  | No command line / rc file; settings sync instead. |
| 124 | Commands | config / show: change and list settings | T8 | **Present** | Settings page; settings sync (SYNC_KEYS) |  |
| 125 | Commands | Scripting helpers (_get DOM, _unique, export to scripts) | T10 | **Present** | server REST /v1/tasks, /v1/tasks/:id (server/README.md:156); MCP stdio |  |
| 126 | Reports | next: most urgent actionable tasks | T4 | **Partial** | BODY.next (ui-base.js), sortNext | Next actions view exists; blocked tasks included, no urgency. |
| 127 | Reports | list / ls / minimal / long variants | T4 | **Present** | ltb details + density toggles (ui-base.js:563 listToolbarHTML) |  |
| 128 | Reports | all (including completed and deleted) | T4 | **Present** | ui-todo-tt.js:93 tt-all; status filters |  |
| 129 | Reports | ready | T4 | **Partial** | Next / Focus available | See +READY. |
| 130 | Reports | blocked / unblocked / blocking reports | T4 | **Missing** | DEP-filter-blocked ✗ |  |
| 131 | Reports | waiting report (hidden by wait) | T4 | **Present** | Upcoming / Forecast list deferred tasks (engine.js:165 surfaceDate) |  |
| 132 | Reports | completed | T4 | **Present** | ui-views.js:249 History |  |
| 133 | Reports | overdue | T4 | **Present** | F-overdue ✓; Today Overdue group |  |
| 134 | Reports | active report | T4 | **Partial** | Worklog / header timer | One tracked task. |
| 135 | Reports | newest / oldest | T4 | **Present** | ui-base.js:539 sort created |  |
| 136 | Reports | projects: list with task counts | T4 | **Present** | ui-project.js:179 BODY.projects |  |
| 137 | Reports | tags: list with counts | T4 | **Present** | ui-flows.js:1379 Contexts & Tags |  |
| 138 | Reports | summary: per-project remaining and % complete | T4 | **Present** | projects page progress; ui-plane.js analytics progressInfo |  |
| 139 | Reports | burndown.daily / weekly / monthly (pending/started/done stacked) | T4 | **Partial** | ui-plane.js:109 burndown (per cycle, daily) | Only for cycles with dates; no weekly/monthly or arbitrary filter. |
| 140 | Reports | history.* (added / completed / deleted per period table) | T4 | **Partial** | ui-plane.js:171 X_AXES createdWeek / completedWeek | Weekly bar charts of created or completed; no deleted, no daily/monthly/annual, not together. |
| 141 | Reports | ghistory.* (graphical history) | T4 | **Partial** | same as above |  |
| 142 | Reports | calendar (months, due tasks, holidays, week numbers) | T4 | **Present** | ui-calendar.js:352 |  |
| 143 | Reports | timesheet (completed and started per week) | T4 | **Present** | ui-sp.js:799 Worklog; views-extra.js:560 Summary report |  |
| 144 | Reports | stats (counts, averages, data size, time to complete) | T4 | **Partial** | ui-views.js:308 Progress (totals, streak, 7 days) | No averages (age, time to complete) or per-status counts in one place. |
| 145 | Reports | udas report (defined UDAs and usage) | T4 | **Partial** | AFDB.openProperties per project |  |
| 146 | Custom reports | Named custom report with its own filter | T4 | **Present** | REP-custom ✓ (saved filter route filter-<id>) |  |
| 147 | Custom reports | report.X.columns: choose columns | T4 | **Present** | REP-custom (views list/table/kanban/gantt); CONTRACT view cols |  |
| 148 | Custom reports | report.X.sort: multi-key sort with direction (urgency-,due+) | T4 | **Partial** | CONTRACT view orderBy {by, dir} | One sort key per view (object views have several). |
| 149 | Custom reports | report.X.labels: custom column headings | T4 | **Missing** | — |  |
| 150 | Custom reports | Column formats (due.relative, description.count, project.parent, tags.count) | T4 | **Partial** | CONTRACT displayProps | Fixed renderings per column. |
| 151 | Custom reports | report.X.context: report obeys or ignores the context | T4,T9 | **Partial** | workspace scope applies to all | No per-report opt-out. |
| 152 | Custom reports | Annotations shown under the description in reports | T4 | **Missing** | row meta shows a comment count at most |  |
| 153 | Custom reports | Grouping (Taskwarrior has none; break lines by project in 'list') | T4 | **Present** | ltb group by project/context/tag… |  |
| 154 | Colours | color.tag.X | T8 | **Present** | core.js:160 tagColor |  |
| 155 | Colours | color.project.X | T8 | **Present** | project colours |  |
| 156 | Colours | color.keyword.X (description contains word) | T8 | **Missing** | — |  |
| 157 | Colours | State colours: due, due.today, overdue, active, blocked, scheduled, recurring, completed | T8 | **Partial** | ui-base.js:229 m-over (overdue, blocked label), due-soon colour | Fixed colours for overdue / due soon; not configurable per state. |
| 158 | Colours | rule.precedence.color and rule.color.merge | T8 | **Missing** | — |  |
| 159 | Colours | Colour themes (dark, light, solarized…) | T8 | **Present** | lookfeel.js:250 THEMES; dark mode |  |
| 160 | Colours | Calendar colours (today, due, holiday, weekend) | T8 | **Present** | ui-calendar.js |  |
| 161 | Hooks | on-launch hook | T10 | **Partial** | org-extra.js plug-ins start with the app | Sandboxed iframe plug-ins run at start; cannot veto. |
| 162 | Hooks | on-add hook can inspect, change or reject a new task | T10 | **Partial** | docs/automation.md:31 task.created webhook (after the fact) | Notification only; nothing can change or reject the task before it is saved. |
| 163 | Hooks | on-modify hook gets old and new JSON, can change or reject | T10 | **Partial** | task.updated webhook; plug-in on('taskCompleted') org-extra.js:931 | Post-hoc only, no old copy. |
| 164 | Hooks | on-exit hook | T10 | **Missing** | — |  |
| 165 | Hooks | Hooks in any language via JSON on stdin/stdout | T10 | **Partial** | webhooks to any HTTP endpoint (HMAC signed) |  |
| 166 | Hooks | Extension scripts / third-party add-ons ecosystem | T10 | **Present** | plug-in API (CONTRACT 'Plug-ins'), REST API, MCP |  |
| 167 | Import / export | task export: JSON array of tasks (filterable) | T5 | **Present** | main.js:63 bulk-export; W9D.buildZip backup; GET /v1/tasks?query= | Trellis' own JSON shape. |
| 168 | Import / export | task import of a Taskwarrior JSON export | T5 | **Missing** | IMP-tw-json ✗ (backup: 'must be a JSON object'; every JSON importer refuses) | No importer recognises a Taskwarrior export. |
| 169 | Import / export | Lossless round trip: UUIDs, annotations, depends, recur, wait, UDAs kept | T5 | **Missing** | IMP-tw-json ✗, IMP-tw-date ✗ (20261118T170000Z unreadable) | Even the CSV mapper can't read Taskwarrior's compact date format. |
| 170 | Import / export | Import updates existing tasks by UUID (re-import is idempotent) | T5 | **Partial** | io-extra.js:819 extIndex dedupes by ext.system/id | For supported sources only. |
| 171 | Import / export | Import from other tools (todo.txt, CSV, other apps) | T5 | **Present** | importers.js (Todoist, TickTick, CSV mapper, DGT, Mindwtr), io-extra.js:744 (Vikunja, Trello, WeKan, Planka, MS To Do, ICS, TaskPaper, Obsidian) |  |
| 172 | Import / export | Export for other tools (CSV, iCal) | T5 | **Present** | importers.js toCSVText; io-extra toTaskPaper/toHTML/toTodoistCSV; server calendar feed |  |
| 173 | Sync | TaskChampion sync server (self-hosted) | T11 | **Present** | server/src/server.js; server/README.md | Node, no deps, Docker + Caddy recipe. |
| 174 | Sync | Client-side encryption (server can't read data) | T11 | **Present** | encrypted.test.js 38/38 ✓ run; sync.js:40 |  |
| 175 | Sync | Per-property conflict resolution across replicas | T11 | **Present** | crdt.js per-field clocks, lib/hlc.js; merge.test.js ✓ |  |
| 176 | Sync | Offline work, sync later | T11 | **Present** | local-first storage; delta sync (CONTRACT) |  |
| 177 | Sync | Several replicas (add a replica, initial sync) | T11 | **Present** | server/README.md 'Connecting Trellis apps' |  |
| 178 | Sync | Cloud storage backends (GCP bucket, S3) and local / file sync | T11 | **Present** | sync.js:15 folder / WebDAV / Google Drive transports | Different backends, same goal. |
| 179 | Sync | Manual and automatic sync triggers | T11 | **Present** | main.js manualSync; live channel /v1/events |  |
| 180 | Sync | Legacy Taskserver (TLS certs, org/user/key) | T11 | **Different by design** | API tokens, scoped tokens (server/README.md:156) | Token auth replaces client certificates. |
| 181 | Data management | gc: remove deleted/completed from the working set, renumber ids | T1 | **Partial** | engine.js:409 lifecycle (auto-archive, purge) | Archiving and purge yes; no id renumbering (no working-set ids). |
| 182 | Data management | Data location / multiple task databases (TASKDATA) | T8 | **Present** | workspaces (isolated option), sandbox |  |
| 183 | Data management | Backups of the data | T8 | **Present** | W9D.buildZip, automatic backups (io-extra.js) |  |
| 184 | taskwarrior-tui | Keyboard navigation j / k (and arrows), open details | TUI | **Present** | KB-jk ✓; main.js:193 |  |
| 185 | taskwarrior-tui | a add, m modify, A annotate keys | TUI | **Present** | main.js:193 a/q; F2 edit; c comment (Todoist preset keys.js:80) |  |
| 186 | taskwarrior-tui | d done, x delete, s start/stop, u undo | TUI | **Present** | main.js:194 e done, # delete, z undo; ui-sp.js:582 Y track | Different letters; vim preset (x done, dd delete). |
| 187 | taskwarrior-tui | Live filter (/) with the full filter language | TUI | **Present** | main.js:193 '/' search; compileSearchQuery |  |
| 188 | taskwarrior-tui | Context switching from the keyboard | TUI | **Present** | Quick Open (Ctrl+O) workspaces / perspectives; 1–9 area filter |  |
| 189 | taskwarrior-tui | Multi-select (v / V) and bulk actions | TUI | **Present** | main.js:194 x pick; bulk bar |  |
| 190 | taskwarrior-tui | Report tabs / switch report from the keyboard | TUI | **Present** | g-chords main.js:187; Quick Open perspectives |  |
| 191 | taskwarrior-tui | Calendar view | TUI | **Present** | ui-calendar.js:352 |  |
| 192 | taskwarrior-tui | Task details pane beside the list | TUI | **Present** | drawer |  |
| 193 | taskwarrior-tui | Help overlay (?) | TUI | **Present** | main.js:193 helpModal |  |
| 194 | taskwarrior-tui | User shortcuts that run custom scripts (1–9) | TUI | **Partial** | plug-in trellis.command adds buttons; wave5-ui.js:245 command list | Plug-in commands appear in the palette; no key binding to an external script. |
| 195 | taskwarrior-tui | Vim-style bindings | TUI | **Present** | keys.js keyPreset vim / emacs |  |
| 196 | Timewarrior | start/stop on a task opens/closes a time interval (on-modify hook) | TW | **Present** | TT-start-stop ✓ | Built in, no hook needed. |
| 197 | Timewarrior | Task tags / project carried into the time record | TW | **Present** | worklog grouped by project (ui-sp.js:799) |  |
| 198 | Timewarrior | Day / week / month summaries | TW | **Present** | Worklog months/weeks; Summary report |  |
| 199 | Timewarrior | Edit or add time after the fact (track, modify, lengthen) | TW | **Present** | ui-sp.js spDurDialog (time per day) | Per-day totals, not intervals with start/end times. |
| 200 | Timewarrior | Intervals with exact start and end times | TW | **Partial** | CONTRACT task.tsd (seconds per day) |  |
| 201 | Timewarrior | Tracking without a task | TW | **Missing** | spStart needs a task id |  |
| 202 | Bugwarrior | Pull issues assigned to me from trackers into tasks | BW | **Present** | server/README.md:552 task sources; wave10-int.js:15 | GitHub, GitLab, Jira, OpenProject, Azure DevOps, Linear, Gitea, Redmine, MS 365/Planner, Trello. |
| 203 | Bugwarrior | Breadth of services (~25: Bugzilla, YouTrack, Phabricator, Pagure, Taiga, Trac, Todoist, ClickUp…) | BW | **Partial** | same | About ten services. |
| 204 | Bugwarrior | Closed upstream → completed locally; extra fields stored (URL, number) | BW | **Present** | sources sync counts completed/reopened (server/README.md) | Write-back optional. |
| 205 | Bugwarrior | Scheduled pulls (cron) | BW | **Present** | sourcesAuto minutes (server integrations) |  |

## Taskwarrior JSON import, in detail

`task export` produces a JSON **array** of task objects. Nothing in Trellis accepts it (IMP-tw-json):

| Path | Result |
|---|---|
| Settings → Data → Restore / import backup (`Importers.backup`) | Refused: "The backup must be a JSON object." |
| More importers, JSON auto-detect (`IOX.detectJSON`) | `null` (not recognised) |
| Trello / WeKan / Planka / Microsoft To Do / Vikunja readers | Each refuses with "This is not a … export" |
| DGT GTD reader | Refused |
| CSV column mapper (after converting the JSON to CSV by hand) | Titles, project names and tags could be mapped, but Taskwarrior's compact dates (`20261118T170000Z`) are not readable (IMP-tw-date: `null`; the extended form `2026-11-18T17:00:00Z` is), and `depends`, `annotations`, `recur`, `wait`, `uuid` and UDAs have no target columns. |

So the import is not lossy, it is impossible. What a lossless importer has to map (spec in gap 2):

| Taskwarrior field | Trellis target | Note |
|---|---|---|
| `uuid` | `ext = {system: "taskwarrior", id: uuid}` | Re-import updates instead of duplicating (the existing `extIndex` dedupe). |
| `description` | `title` | |
| `project` "Home.Garden" | project tree Home → Garden | Reuse projects by name and parent (`projectReuse`). |
| `tags` | `tags` | Lower-case. |
| `priority` H / M / L | 3 / 2 / 1 | |
| `due` | `due` (timed, converted from UTC to the chosen zone; date-only when 00:00 local) | |
| `scheduled` | `planned` | |
| `wait` | `start` (defer) | `wait` in 9999 (later / someday) → status `someday`. |
| `until` | no field today; keep as a property or a note line until expiry exists | |
| `start` (active) | `timeSpent` untouched; optional "was active" tag | |
| `entry`, `modified`, `end` | `createdAt`, `updatedAt`, `completedAt` | |
| `status` pending / completed / deleted / waiting | next (or inbox) / done / trash / next + start | `recurring` templates are not imported as tasks. |
| `depends` [uuid] | `relations` blocked / blocking with inverses | Resolve after all tasks are created. |
| `annotations` [{entry, description}] | `comments` [{at, text}] | |
| `recur`, `until`, `mask`, `parent`, `imask` | one live task per series with a Recurrence Rule (`recur` → freq/interval, template `until` → ends.on) | Import the pending child with the lowest `imask`; drop the template and completed children (or import those as done history). |
| UDAs (any other key) | a property in the target project (type guessed: number / date / text; `uda.*.values` unknown → select options from the values seen) | Keep unknown keys in `ext.raw` so an export back to Taskwarrior is lossless. |
| `urgency`, `id` | dropped (computed) | |

## Bugs found

1. **`NOT x` in the search box finds no tasks. Severity: medium.**
   - The wave-11 query language advertises `NOT x` (wave11-search.js header, CONTRACT "Query language"), and notes honour it. For tasks, `plan()` does not treat `NOT` as needing the advanced compiler, so the query goes to js/parse.js, where the Mindwtr dialect reads `NOT` as a word that must appear in the task.
   - Repro: load the examples, type `NOT #weekend` in the search box → 0 task rows; `-#weekend` → 29. `NOT project:TWHome` also returns nothing, with no error shown.
   - Evidence: BUG-NOT-search, F-not-word (run.js). Fix: treat a bare `NOT` token like `-` in `plan()` (or in `mwSplit`).
2. **Quick add `/done` makes a completed task without a completion time. Severity: low.**
   - Repro: Trellis or Mindwtr quick-add style, type `Mowed the lawn /done`, Enter → status `done`, `completedAt: null`.
   - Effects: auto-archive never takes it (`Engine.lifecycle` needs `completedAt`; still unarchived 30 days later), it sorts last in History's completed-date grouping, and it does not count on any day in completion stats.
   - Evidence: CMD-log, probe-log.js. Fix: set `completedAt` (and the day's log count) whenever a task is created with status done, in createTask.
3. **Numeric slash dates are always read day-first, even with Date format "11/19/2026". Severity: low–medium.**
   - parse.js:150 reads `d/m/yyyy` only. With Settings → Date format = `11/19/2026` (mdy) and an en-US browser, `12/1/2026` becomes 12 January 2026, and `11/19/2026` is not a date at all, so `Pay bill 11/19/2026` keeps the date in its title.
   - Evidence: D-iso (`12/1/2026` → `2026-01-12`, en-US page); node run of `QuickAdd.parseDate("11/19/2026", now, {dateFormat: "mdy"})` → `null`. Fix: when `dateFormat` is `mdy`, or it is unset and the locale is month-first (en-US), read `m/d/yyyy`; keep d/m otherwise.
4. **"Blocked by" does not block. Severity: low (behaviour gap with a misleading label).**
   - A task with an open "Blocked by" relation shows a lock "Blocked" label but stays available in Next, Focus and Today (`Engine.isAvailable` never calls `isBlocked`). Sequential projects and groups do gate, so the app has the concept; the relation just isn't wired to it.
   - Repro: relate task A "blocked" by open task B → A is listed in Next. Evidence: DEP-ready-excludes-blocked.

## Changed vs previous report

First audit for Taskwarrior; no previous statuses.

## Prioritised gap list (ranked by value), with clean-room specs

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week. Row numbers refer to the full table.

| Rank | Gap (rows) | Size | Clean-room spec |
|---|---|---|---|
| 1 | Dependencies gate availability; blocked / blocking filters and views (13, 56, 57, 63, 126, 129, 130; bug 4) | S | A task with an open "Blocked by" relation is not available: it leaves Next, Focus, Today's available groups and "first available", like a later-in-sequence task, and shows in Upcoming/Remaining with its lock label. Filter terms `blocked`, `unblocked`, `blocking` (word dialect) and `is:blocked` (field dialect). A built-in "Blocked" perspective lists blocked tasks with the blocking task under each. Completing a blocking task makes the blocked one available at once and toasts "Now available: …". |
| 2 | Taskwarrior JSON import, lossless (168, 169, 19) | M | Settings → Data → More importers → Taskwarrior: accepts a `task export` JSON array (or one object per line). Mapping as in the table above. Preview counts new / updated / series / dependencies / annotations / properties; undo like other imports. Re-importing updates by uuid. Unknown keys are kept in `ext.raw`. Dates: `YYYYMMDDTHHMMSSZ` and extended ISO, converted from UTC. |
| 3 | Urgency score (93–101) | M | Compute urgency per open task as a sum of weighted terms, defaults as Taskwarrior documents them: next/focus 15, due 12 × a 0.2–1.0 ramp from 14 days ahead to 7 days overdue, blocking 8, priority urgent/high/medium/low 6 / 3.9 / 1.8, planned (scheduled) 5, tracking (active) 4, age 2 × min(age/365, 1), comments 1, tags 1, project 1, deferred (waiting) −3, blocked −5. Settings → Urgency lists every coefficient with a number field, plus per-tag, per-project, per-word and per-property(-value) coefficients. A "Urgency" sort in every list toolbar, an optional row badge, a `urgency` column in table views, and `urgency > 8` in filters. Optional "inherit": a blocking task takes the highest urgency of what it blocks. |
| 4 | Taskwarrior date vocabulary (69–78; bug 3) | S | Quick add, the date picker field and filters accept: sow/soww/som/soq/soy, eow/eoww/eom/eoq/eoy, eod, sod, now, yesterday, `later` / `someday` (→ Someday status, or start = far future), durations `3d`, `2wks`, `9hrs`, `1mo` meaning from now, ISO-8601 with `T…Z` (converted from UTC), holiday words from the configured holiday calendar (easter, goodfriday, pentecost, …), and `+`/`-` arithmetic on any of these (`eom+2d`, `fri-1d`). |
| 5 | Global properties (UDAs) with defaults, colours and urgency (23, 26, 28, 31) | M | Properties can be defined at library level and then exist on every task in every project and saved filter (columns, sort, group, filters). Each property may have a default value applied on create, a short indicator shown in rows when set, and per-value colours used as row tints. Duration type with `1h30m` / ISO `PT1H30M` input. |
| 6 | Multi-level undo (115) | M | Keep a journal of the last 100 local operations (record before/after per op, grouped per user action, bulk counts as one). Ctrl+Z / z steps back repeatedly, Ctrl+Shift+Z redoes; Settings → Data → Undo history lists actions with "Undo to here". Operations already synced remain undoable by writing the old values again. |
| 7 | Synchronous hooks: plug-ins can change or reject tasks (161–165) | M | Plug-in API `trellis.on("beforeAdd" | "beforeModify", fn)`: fn gets the new task (and the old copy for modify) and returns a changed task, `{reject: "message"}`, or nothing; 500 ms budget per plug-in, after which the write goes on unchanged and the plug-in is flagged. Plus `afterAdd`, `afterModify`, `launch`, `exit` (pagehide) events. Server side, the same two before-hooks for REST/MCP/CalDAV writes call a configured URL and honour its JSON answer. |
| 8 | Comments (annotations) searchable and shown in lists (32, 55, 152) | S | Bare-word and phrase searches also match comment text; filter terms `has:comments` / `annotated`; a per-view option "Show comments under the title" renders the newest 1–3 comments with their dates in smaller text. |
| 9 | Contexts defined by a filter (121) | S | A workspace (or a new "Context") may be defined by a filter expression instead of explicit membership: every list is narrowed by it, and new tasks get the attribute values the filter implies (project, tags, context) unless the user sets them. Switch from Quick Open and with a keyboard chord; "None" clears it. |
| 10 | History and burndown over any filter, at any granularity (139–141) | M | Analytics → History: a table and a stacked bar chart of tasks added, completed and deleted per day / week / month / year, for the current list or saved filter. Burndown for any saved filter or project: pending, started (tracked) and done stacked per day, week or month. |
| 11 | Custom report options: multi-key sort, labels, column formats, limit (148–150, 53) | S | Saved-filter views get an ordered list of sort keys with direction; a heading per column (rename); per-column formats (date absolute/relative/age, tags count/list, project full/leaf, description with comment count); and a row limit with "show more". |
| 12 | Colour rules (156–158) | S | Settings → Colours: ordered rules "when <filter> then row colour/text colour", built-in toggles for due today, overdue, tracked, blocked, planned, repeating, done, and word rules (title contains). First matching rule wins, or blend when "merge" is on. |
| 13 | Recurrence word synonyms and instances ahead (85, 88) | S | Quick add reads biweekly, fortnight(ly), quarterly, every quarter, semiannual(ly), biannual(ly) and hourly. A per-series "create N occurrences ahead" option (default 0) materialises the next N instances as real tasks that can be completed early; completing one does not create another until fewer than N remain. |
| 14 | Expiry date (until) (8) | S | Optional "Expires" date on a task: after it passes, an open task moves to Trash (or Archived, by setting) with activity "expired" and an Undo toast; filter term `expires:` and a column. |
| 15 | Short working-set ids (17, 181) | S | Every open task in a view gets a short number (1, 2, 3…) shown in a narrow column when "Show ids" is on; the numbers stay stable for the session and are renumbered when completed/deleted tasks leave (on start-up). Quick Open and the filter accept `#12` / `12-15` / `12,14` to select or open them. |

Smaller gaps, not ranked: xor and `!( … )` with field conditions (rows 45–46), ID ranges (49), tracking several tasks or none (9, 201), Timewarrior-style intervals with start/end (200), more Bugwarrior services (203), stats averages (144), `log` completion time (113; bug 2), report labels and annotation lines.

## Sources (Source column keys)

| Key | Basis |
|---|---|
| T1 | task(1) commands and attributes; taskrc(5) data settings |
| T2 | task(1) "Filters", attribute modifiers, "Expressions and operators", virtual tags |
| T3 | task(1) "Specifying dates and frequencies" (dates) |
| T4 | task(1) report commands; taskrc(5) report.* defaults |
| T5 | taskrc(5) UDAs; task(1) import/export |
| T6 | task(1) frequencies; taskrc(5) recurrence, recurrence.limit |
| T7 | taskrc(5) urgency.* coefficients |
| T8 | taskrc(5) colours, dateformat, weekstart, confirmation, aliases, includes; task-color(5) |
| T9 | task(1) "Context"; taskrc(5) context.* |
| T10 | task(1) hooks references; Taskwarrior hook protocol (on-launch / on-add / on-modify / on-exit, JSON over stdin/stdout) from product knowledge |
| T11 | task-sync(5): sync server, encryption, GCP / AWS / local sync; legacy Taskserver from product knowledge |
| R5 | taskrc(5) priority |
| TUI | taskwarrior-tui keybindings and features (product knowledge) |
| TW | Timewarrior on-modify hook and timew commands (product knowledge) |
| BW | Bugwarrior services and behaviour (product knowledge) |

Files: runner `run.js`, results `results.json`, fixture `tw-export.json`, generator `gen.py`, extra probe `probe-log.js`, fetched man pages in `src/` — all in `scratchpad/fullbench/taskwarrior/`.

## Appendix: Round-1 fixes (added by the builders, wave A)

The report above is the auditor's round-1 text, unedited. These fixes landed afterwards on `feat/sync-and-native`
(wave A: import, dates, query, bugs; a parallel wave B covers urgency, global properties, undo, hooks, filter contexts,
history and burndown, custom report options and colour rules). Each bug fix has a regression test that failed before the
fix. Statuses below are the builders' claims; the next audit decides. Test ids: `TWA-xx` in `app/test/taskwarrior.test.js`,
`TWS-xx` in `app/test/taskwarrior.smoke.js`; probe ids are the audit's `run.js`.

### Bugs

| Bug | Fix | Tests |
|---|---|---|
| 1 `NOT x` finds no tasks | `Filter.compile` / `Filter.search` (search box, saved filters, smart views) turn a bare upper-case `NOT` before a term into the dialect's negation (`-` or `!`); Vikunja `not in` and quoted text are untouched. | TWA-01, TWA-02, TWS-02; probes BUG-NOT-search, F-not-word |
| 2 Quick add `/done` leaves `completedAt` null | `createTask` stamps `completedAt` (and the day's count) for every task created already done (quick add, log, imports), unless the caller passes `completedAt: null` on purpose. | TWS-01; probe CMD-log |
| 3 Numeric slash dates always day-first | Settings → Date format first (`mdy` month-first, `dmy` / `dmon` day-first), then the locale (US-style regions month-first). Ambiguity rule: the preferred order wins when both readings are dates; when only one is (11/19/2026), that one is used. | TWA-03, TWA-04 |
| 4 "Blocked by" does not block | `Engine.laterMap` carries `.blocked` (tasks with an open direct blocker); `isAvailable`, Focus, Later today and the Today view leave them out (a starred blocked task waits in Focus's queued list). A done, archived or trashed blocker unblocks. Cycles: only direct blockers count and nothing walks chains, so a cycle cannot loop; both tasks stay blocked until one is completed or unlinked. Filter words `blocked` / `unblocked` / `blocking`, a Blocked view (sidebar, More) listing each task with the tasks it waits on, and a "Now available: …" toast. | TWA-05, TWA-06, TWA-07, TWS-03; probes DEP-ready-excludes-blocked, DEP-filter-blocked |

### Rows

| # | Feature | Was | Now (claim) | Evidence |
|---|---|---|---|---|
| 8 | until: task expires | Missing | Present | Drawer "Expires" date (`task.expires`); the hourly sweep moves an expired open task to the Trash, or archives it (Settings → Data → Taskwarrior), with Undo; on a repeating task it ends the series. TWS-07 |
| 13 | Blocked tasks drop out of ready lists | Missing | Present | TWA-05, TWS-03 |
| 17 | Short working-set ids | Partial | Present | Settings → Data → Taskwarrior → Short task numbers: every list numbers its rows 1, 2, 3… when it opens; Quick Open `#12` opens, `12-15` selects for bulk actions; filters take `#12`, `12-15`, `#3,#7`. TWA-17, TWS-06 |
| 19 | Unknown attributes kept | Missing | Partial | Import keeps every Taskwarrior record (unknown keys included) in `ext.raw` and the export writes them back (TWA-15, TWS-05); the plug-in API still rejects unknown fields. |
| 32 | Bare words search annotations | Partial | Present | Word and phrase searches read comment text (all dialects and the wave-11 language). TWA-13, TWS-09; probe ANN-search |
| 42 | Modifiers on any attribute | Partial | Present | `attr.mod:value` for description, notes, project, tags, priority, status, uuid and the dates due, scheduled, wait, until, entry, modified, end, review; modifiers before/under/below, after/over/above, by, is/equals, not/isnt, has/contains, hasnt, startswith/left, endswith/right, word, noword, none, any. TWA-10, TWA-11 |
| 49 | ID and ID ranges as filters | Partial | Present | Short-id ranges and lists (`1-5`, `#1-5,#8`) beside `id:`. TWA-17, TWS-06 |
| 51 | Named dates in filters | Partial | Present | `due.before:eom`, `due:<=eow`, `dueDate < eom+2d`, `wait.after:now`. TWA-10 |
| 54 | +ACTIVE | Partial | Present | The time-tracked task. TWA-12 |
| 55 | +ANNOTATED | Missing | Present | Also the words `annotated`, `has:comments`. TWA-12 |
| 56 | +BLOCKED / +UNBLOCKED | Missing | Present | TWA-07 |
| 57 | +BLOCKING | Missing | Present | TWA-07 |
| 60 | +WEEK / +MONTH / +QUARTER / +YEAR | Partial | Present | Due in the current period (weeks follow weekStart). TWA-12 |
| 63 | +READY | Partial | Present | Next action, not blocked, start passed, no later planned day. TWA-05, TWA-12 |
| 64 | +SCHEDULED / +WAITING / +UNTIL | Partial | Present | Planned date / start (defer) still ahead / an expiry date. TWA-12 |
| 69 | ISO-8601 dates with Z or an offset | Partial | Present | Moved to local time; the compact export form `20261118T170000Z` too. TWA-08; probe D-iso |
| 70 | now / yesterday | Partial | Present | TWA-08; probe D-basic |
| 73 | Durations as offsets | Partial | Present | `3wks`, `1day`, `9hrs`, `2d`, `30min`, `1qtr`, `P1W`, `PT9H` in date fields and filters, and after due/by/on in quick add. TWA-08, TWA-09; probe D-relative |
| 74 | sow / soww / som / soq / soy | Missing | Present | TWA-08; probe D-sow-eoy |
| 75 | eow / eoww / eom / eoq / eoy / eod | Partial | Present | TWA-08 |
| 76 | later / someday | Different by design | Present | `later` / `someday` = 9999-12-30 in date fields and filters (the Someday status stays). TWA-08; probe D-later-someday |
| 77 | Named holidays | Missing | Present | easter, goodfriday, eastermonday, ascension, pentecost, midsommar, midsommarafton, juhannus (the next one). TWA-08; probe D-holidays |
| 78 | Date arithmetic in input | Partial | Present | `eom+2d`, `fri-1d`, `now+9hrs`, `due-3d` (with a base due) in quick add, date fields and filters. TWA-08, TWA-09, TWS-10 |
| 85 | Repeat word synonyms | Partial | Present | biweekly, fortnight(ly), quarterly, every quarter, semiannual(ly), annual, biannual / biyearly (every two years, as task(1) documents), hourly, weekdays, every N fortnights / quarters. TWA-16, TWA-18; probe R-tw-synonyms |
| 88 | recurrence.limit: instances ahead | Partial | Present | Drawer "Occurrences ahead" (0–10) on a repeating task keeps that many future occurrences as real tasks; completing one early tops the list up. Off by default, so the audit's probe R-limit-ahead (a default series) still reads 1. TWS-08 |
| 113 | log: add an already-completed task | Partial | Present | Bug 2. TWS-01; probe CMD-log |
| 129 | ready report | Partial | Present | Next excludes blocked tasks. TWA-05 |
| 130 | blocked / unblocked / blocking reports | Missing | Present | Blocked view; filter words and virtual tags for the others. TWS-03, TWA-07 |
| 152 | Annotations under the description | Missing | Present | Settings → Data → Taskwarrior → Show comments under task titles (newest three, with dates, in every list). TWS-09 |
| 168 | Import a Taskwarrior JSON export | Missing | Present | Settings → Data → More importers → Taskwarrior (also Settings → Data → Taskwarrior): a JSON array or one task per line; `IOX.detectJSON` returns `taskwarrior`; preview, apply, undo as for other importers. Mapping as in the spec above: nested projects, tags, priority, due / scheduled / wait / until, entry / modified / end, statuses (deleted → Trash, wait in 9999 → Someday), depends → Blocked by, annotations → comments with their times, one repeating task per series (the pending child with the lowest imask carries the template's rule; until ends the series), UDAs → typed project properties. TWA-14, TWA-15, TWS-04; probe IMP-tw-json (corrected, see below) |
| 169 | Lossless round trip | Missing | Present | Settings → Data → Taskwarrior → Export Taskwarrior JSON: importing the fixture and exporting it gives back every record with the same fields (urgency, id and modified excepted: computed / touched), including the template, the generated children, mask / imask / parent, the UDA and seconds. TWS-05; probe IMP-tw-date (corrected, see below; the CSV mapper reads compact dates, TWA-19) |
| 170 | Re-import updates by UUID | Partial | Present | A Taskwarrior re-import defaults to "Update them from the file". TWS-04 |
| 181 | gc: renumber ids | Partial | Present | Short ids renumber whenever a list opens. TWS-06 |

Rows 46 (xor), 45 (`!( … )` with field conditions), 65 (+TEMPLATE / +INSTANCE), 67 (+ORPHAN), the urgency group and the other wave-B
areas are unchanged. Probe re-run on a mirror of the wave-A tree: 45 / 64 before, 60 / 64 after. Still failing:
R-limit-ahead (occurrences ahead is off by default), F-not-paren, F-xor, UNDO-multi (wave B). Two probes were corrected in
the re-run copy because they could not pass as written: IMP-tw-json hard-codes a fail (it now checks `IOX.detectJSON` and
the plan) and IMP-tw-date reads a `.date` key that `Importers.parseDate` never returns (it now compares the compact and the
extended forms).
If every claim above is confirmed: Present 151, Partial 31, Missing 17, Different by design 3, N/A 3 → coverage 151 ÷ 202 =
74.8%, 82.4% including partial.
