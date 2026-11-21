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

## Round-2 audit

# Full benchmark: Trellis vs Taskwarrior (round 2)

- **Tool:** Taskwarrior 3.x plus taskwarrior-tui, Timewarrior (on-modify hook), the TaskChampion sync server and Bugwarrior, as in round 1. Behaviour only; no Taskwarrior code was read or copied. Source basis unchanged: the fetched man pages in `../src/` (task.1.in, taskrc.5.in, task-color.5.in, task-sync.5.in). No external traffic.
- **Date:** 2026-11-21.
- **Trellis commit:** `e6da6cd` (branch feat/sync-and-native), after wave A (bugs 1–4, Taskwarrior JSON import/export, date words, filter modifiers, virtual tags, comment search, repeat synonyms, occurrences ahead, expiry, short ids) and wave B (urgency, global properties, multi-level undo, synchronous hooks and the server before-write hook, filter contexts, history and burndown, the Report view, colour rules).
- **Tested copy:** `scratchpad/tw-audit2/` (app/ and server/ copied with tar, because rsync is not installed; node_modules symlinked). Nothing in /home/user/trellis was changed.
- **Previous report:** `../FULL-TASKWARRIOR.md` (round 1, commit `8c20f36`, 58.9% / 71.3%).
- **How the tests ran:**
  - `run2.js` = round 1's 64 probes, unchanged except two that were defective in round 1 (see "Round-1 probe corrections"), followed by `run2-extra.js` with 118 new probes. Each new section opens its own Playwright page: Chromium, en-US, 1280×860, clock pinned to Monday 2026-11-16 10:00 (UTC). The DST probe uses America/New_York. One section runs in a dark colour scheme. Every section records its own page errors, and none occurred.
  - `server-probe.js` drives a real Trellis Sync server (the repo's `test/helpers.js` startApp) against a local hook receiver.
  - The builders' own tests were also run on the copy: `taskwarrior.smoke.js` (30 checks), `taskwarrior-b.smoke.js` (82 checks), `node --test` of `taskwarrior.test.js`, `twb.test.js`, `urgency.test.js` and the server's `before-hook.test.js` (7/7). All passed. Rows cite them (TWB-xx, TWS-xx) only as extra evidence; each Present row also cites one of my probes.
  - Totals: run2.js 183 probes, 167 pass / 16 fail. server-probe.js 4 probes, 3 pass / 1 fail. Every failure is a gap or a bug listed below. `python3 gen2.py` rebuilds `tables2.md` and stops if a row marks a test ✓ that failed or ✗ that passed.
  - Unchanged rows were re-checked by re-running their round-1 probes, all of which still pass except three (R-limit-ahead, F-not-paren, F-xor). For their file:line evidence, I checked that the cited functions still exist at e6da6cd (createTask, trashTask/purgeTask, OrgWs, spStart, tagColor, helpModal, keyPreset, THEMES, upcomingRepeats, detachOccurrence, buildZip, extIndex, manualSync, sourcesAuto, spDurDialog, confirmDelete, weekStartFor, sortNext and the rest). Line numbers in unchanged rows are round 1's (8c20f36) and some have shifted.
- **Mapping rules:** as in round 1. One change: row 68 ("adding a virtual tag is an error") was N/A because Trellis had no virtual tags. It now has them with the same `+NAME` syntax, so the row is counted, and it is Missing. This moves the denominator from 202 to 203.

## Score

| Status | Round 1 | Round 2 |
|---|---|---|
| Present | 119 | 182 |
| Partial | 50 | 16 |
| Missing | 29 | 3 |
| Different by design | 4 | 2 |
| N/A (command line only) | 3 | 2 |
| **Total rows** | **205** | **205** |
| Denominator (all − N/A) | 202 | 203 |
| **Coverage** = Present ÷ denominator | 119 ÷ 202 = **58.9%** | 182 ÷ 203 = **89.7%** |
| **Coverage incl. partial** | (119 + 25) ÷ 202 = **71.3%** | (182 + 8) ÷ 203 = **93.6%** |

Trellis now covers almost every Taskwarrior signature it lacked in round 1: urgency (all 10 rows), the date vocabulary, virtual tags, dependency-aware readiness, synchronous hooks, filter contexts, colour rules, custom report options, and a lossless Taskwarrior import/export. What is left is mostly the filter language's edges (UDA modifiers, xor, negation in the field dialect), time tracking beyond one task, and a handful of bugs in the new code, listed below.

## Group breakdown

| Group | Rows | R1 Present / Partial / Missing | R2 Present / Partial / Missing | R1 cov. | R2 cov. | R1 incl. partial | R2 incl. partial |
|---|---|---|---|---|---|---|---|
| Attributes | 19 | 13 / 2 / 3 | 17 / 1 / 0 | 68% | 89% | 74% | 92% |
| UDAs | 12 | 8 / 2 / 2 | 12 / 0 / 0 | 67% | 100% | 75% | 100% |
| Filters | 22 | 14 / 6 / 2 | 17 / 4 / 1 | 64% | 77% | 77% | 86% |
| Virtual tags | 15 | 5 / 6 / 3 | 12 / 2 / 1 | 36% | 80% | 57% | 87% |
| Dates | 14 | 5 / 6 / 2 | 14 / 0 / 0 | 36% | 100% | 57% | 100% |
| Recurrence | 10 | 8 / 2 / 0 | 10 / 0 / 0 | 80% | 100% | 90% | 100% |
| Urgency | 10 | 0 / 1 / 8 | 10 / 0 / 0 | 0% | 100% | 5% | 100% |
| Commands | 23 | 17 / 4 / 0 | 20 / 1 / 0 | 81% | 95% | 90% | 98% |
| Reports | 20 | 11 / 8 / 1 | 17 / 3 / 0 | 55% | 85% | 75% | 92% |
| Custom reports | 8 | 3 / 3 / 2 | 7 / 1 / 0 | 38% | 88% | 56% | 94% |
| Colours | 7 | 4 / 1 / 2 | 7 / 0 / 0 | 57% | 100% | 64% | 100% |
| Hooks | 6 | 1 / 4 / 1 | 6 / 0 / 0 | 17% | 100% | 50% | 100% |
| Import / export | 6 | 3 / 1 / 2 | 5 / 1 / 0 | 50% | 83% | 58% | 92% |
| Sync | 8 | 7 / 0 / 0 | 7 / 0 / 0 | 88% | 88% | 88% | 88% |
| Data management | 3 | 2 / 1 / 0 | 3 / 0 / 0 | 67% | 100% | 83% | 100% |
| taskwarrior-tui | 12 | 11 / 1 / 0 | 11 / 1 / 0 | 92% | 92% | 96% | 96% |
| Timewarrior | 6 | 4 / 1 / 1 | 4 / 1 / 1 | 67% | 67% | 75% | 75% |
| Bugwarrior | 4 | 3 / 1 / 0 | 3 / 1 / 0 | 75% | 75% | 88% | 88% |

## Full table

Evidence: a test id from run2.js / run2-extra.js / server-probe.js (✓ passed, ✗ failed), a builders' test id (TWB-xx, TWS-xx; run and passing), or a file:line from round 1. R1 is the round-1 status, R2 this round's; ↑ marks an improvement. Every Present row that cites a test cites a passing one (checked by gen2.py).

| # | Group | Feature (Taskwarrior behaviour) | Source | R1 | R2 | Evidence (round 2) | Gap note |
|---|---|---|---|---|---|---|---|
| 1 | Attributes | description: free-text title of a task | T1 | Present | **Present** | core.js:311 createTask (title) |  |
| 2 | Attributes | project with dotted hierarchy (Home.Garden); project:Home also matches sub-projects | T1 | Present | **Present** | F-project-hier ✓, F-mw-project ✓ | Projects have parentId; every project filter includes descendants. |
| 3 | Attributes | tags (+tag / -tag on add, modify and filter) | T1 | Present | **Present** | F-tag-exclude ✓, parse.js:1932 (+tag term) | Hierarchical tags too (a/b). |
| 4 | Attributes | priority H / M / L / none | T1,R5 | Present | **Present** | F-prio-cmp ✓, CONTRACT Task model (0..5) | Six levels; priority styles H/M/L-like (low/medium/high/urgent). |
| 5 | Attributes | due date and time | T1 | Present | **Present** | F-due-before ✓ |  |
| 6 | Attributes | scheduled: the date work can start; feeds +READY and urgency | T1 | Partial | **Present** ↑ | F2-vt-ready ✓ (+READY skips a later planned day), U2-scheduled ✓ (urgency term once planned passes) | Planned = scheduled: gates +READY and adds urgency 5. |
| 7 | Attributes | wait: task hidden from reports until the date; +WAITING | T1 | Present | **Present** | ATTR-wait ✓ (engine.js:152 isAvailable/startPassed) | Trellis start (defer) date hides the task from Next / Focus until then; Upcoming lists it. |
| 8 | Attributes | until: task expires and is deleted automatically at the date | T1 | Missing | **Present** ↑ | X2-expiry ✓ (expired → Trash, not-yet kept; +UNTIL), TWS-07 | Drawer Expires date; hourly sweep to Trash or Archive with Undo. |
| 9 | Attributes | start / stop: task becomes active (+ACTIVE), start time recorded | T1 | Present | **Present** | TT-start-stop ✓ (ui-sp.js:379 spStart / spStop) | Time tracking; one task tracked at a time (Taskwarrior allows several active tasks). |
| 10 | Attributes | end: completion timestamp | T1 | Present | **Present** | CONTRACT completedAt; core.js:361 |  |
| 11 | Attributes | entry / modified timestamps, filterable | T1 | Present | **Present** | F-created ✓; parse.js:1647 date fields created / updated |  |
| 12 | Attributes | depends: task depends on other tasks (by id/uuid) | T1 | Present | **Present** | DEP-blocked-label ✓ (engine.js:427 RELATIONS blocked/blocking, inverse kept) | Plus subtask, precedes/follows, related, duplicate. |
| 13 | Attributes | Blocked tasks drop out of ready lists until their dependencies are done | T1,T4 | Missing | **Present** ↑ | DEP-ready-excludes-blocked ✓, DEP2-chain ✓ (A←B←C: only C available; completing C frees B, not A), DEP2-cycle ✓ | Direct blockers only; a cycle keeps both blocked (no loop). |
| 14 | Attributes | recur / mask / imask / parent: recurrence template with child instances | T6 | Different by design | **Different by design** | recur.js; CONTRACT Recurrence Rule | Trellis keeps the rule on the live task and makes the next one on completion (no template record, no mask). Same user goal. |
| 15 | Attributes | annotations: timestamped notes added to a task | T1 | Present | **Present** | ANN-search (stamp ✓); ui-detail.js:232 comments | Task comments carry a timestamp; edit and delete exist. |
| 16 | Attributes | UUID per task, stable across replicas | T1 | Present | **Present** | ids.js (16-char random ids, never rewritten) | Not RFC-4122 UUIDs, but stable unique ids everywhere (API, sync, filter id:). |
| 17 | Attributes | short working-set ids (1, 2, 3) used in commands; renumbered by gc | T1 | Partial | **Present** ↑ | S2-shown ✓, S2-after-sort ✓ (numbers stay with their tasks after a re-sort, as Taskwarrior ids do), S2-renumber ✓ | Opt-in (Settings → Data → Taskwarrior). Numbers are per list and session. |
| 18 | Attributes | status values pending / completed / deleted / waiting / recurring | T1 | Present | **Present** | CONTRACT status + deletedAt | GTD statuses are richer; deleted = Trash. |
| 19 | Attributes | Arbitrary unknown attributes kept on import/modify (orphan UDAs) | T5 | Missing | **Partial** ↑ | I2-roundtrip ✓ (ext.raw keeps every key; export writes them back) | Kept on Taskwarrior import/export only; the plug-in API still rejects unknown fields. A UDA named constructor / toString crashes the importer (bug 6). |
| 20 | UDAs | Define a UDA of type string | T5 | Present | **Present** | appflowy-db.js PROP_TYPES text | Per-project properties (and a property library: js/objects.js). |
| 21 | UDAs | UDA of type numeric | T5 | Present | **Present** | appflowy-db.js number (formats) |  |
| 22 | UDAs | UDA of type date | T5 | Present | **Present** | appflowy-db.js date / daterange |  |
| 23 | UDAs | UDA of type duration | T5 | Partial | **Present** ↑ | P2-duration-input ✓ (1h30m and PT1H30M = 90 min, P1W) | Duration property type. |
| 24 | UDAs | UDA of type uuid (reference to another task) | T5 | Present | **Present** | appflowy-db.js relation | Relation property links tasks. |
| 25 | UDAs | uda.X.values: allowed value list (ordered, sorts by list order) | T5 | Present | **Present** | appflowy-db.js select / multi options |  |
| 26 | UDAs | uda.X.default: default value on add | T5 | Missing | **Present** ↑ | P2-default ✓ (new task gets estimate 30) |  |
| 27 | UDAs | uda.X.label: column heading | T5 | Present | **Present** | property name |  |
| 28 | UDAs | UDAs are global: usable on every task and in every report | T5 | Partial | **Present** ↑ | P2-global-every-project ✓, P2-sort ✓, P2-filters ✓ | Global library properties exist on every project and on loose tasks (task panel). |
| 29 | UDAs | Filter on a UDA with modifiers (estimate.any:, size:large) | T5 | Present | **Present** | M2-uda-plain ✓ (size:large, estimate > 1h), P2-filters ✓, M2-uda-modifiers ✗ | name:value, name: and comparisons work; Taskwarrior-style .is/.not/.over/.any on a property match nothing (bug 5). |
| 30 | UDAs | UDA columns and sort in reports | T5 | Present | **Present** | CONTRACT afd view cols cf:<id> | Project views (table) sort/group by a property. |
| 31 | UDAs | uda.X.indicator and colour rules per UDA value | T5,T8 | Missing | **Present** ↑ | P2-indicator ✓ (row mark in the value's colour), M2-uda-colour ✓ (colour rule by size:large) |  |
| 32 | Filters | Bare words search description and annotations (task foo list) | T2 | Partial | **Present** ↑ | ANN-search ✓, F2-vt-annotated ✓ (word search reads comments) |  |
| 33 | Filters | Quoted phrase | T2 | Present | **Present** | F-phrase ✓ |  |
| 34 | Filters | Regular expressions /fo+/ (rc.regex) | T2 | Present | **Present** | F-regex ✓ (wave11-search.js:589) | Title and notes. |
| 35 | Filters | attr.before / .after / .under / .over (also on dates and priority) | T2 | Present | **Present** | F-due-before ✓, F-prio-cmp ✓ | Vikunja dialect < > on dates, priority, percent, estimate. |
| 36 | Filters | attr.by (inclusive <=) | T2 | Present | **Present** | parse.js:1624 cmpNum <= |  |
| 37 | Filters | attr.none / attr.any | T2 | Present | **Present** | F-none ✓, F-any ✓ |  |
| 38 | Filters | attr.is / attr.isnt (exact) | T2 | Present | **Present** | F-project-not ✓, F-prio-in ✓ |  |
| 39 | Filters | attr.has / attr.hasnt (substring) | T2 | Present | **Present** | F-has ✓; F-tag-exclude ✓ (-word) | like %x% and -x. |
| 40 | Filters | attr.startswith / attr.endswith | T2 | Present | **Present** | F-startswith ✓, F-endswith ✓ | title/description/labels like x% / %x. |
| 41 | Filters | attr.word / attr.noword (whole word) | T2 | Present | **Present** | F-word-mod ✓ (/\bfoo\b/) | Through regex word boundaries; no dedicated modifier. |
| 42 | Filters | Modifiers on any attribute (project.not:, tags.has:, description.endswith:) | T2 | Partial | **Partial** | F2-mods-text ✓, F2-mods-project ✓, F2-mods-tags ✓, F2-mods-dates ✓, F2-mods-priority ✓, F2-mods-errors ✓, M2-uda-modifiers ✗ | Every built-in attribute takes the modifiers; properties (UDAs) do not, and size.is:large silently matches nothing (bug 5). |
| 43 | Filters | and / or with 'and' binding tighter | T2 | Present | **Present** | F-paren ✓, F-or ✓ |  |
| 44 | Filters | Negation ! / not on a term | T2 | Present | **Present** | F-trellis-not ✓, F-tag-exclude ✓, F2-not-basic ✗ (NOT +OVERDUE), M2-not-virtual-tag ✗ | Negation works on terms; NOT before a +VIRTUAL tag returns nothing (bug 4), -VIRTUAL works. |
| 45 | Filters | Negating a parenthesised group ! ( … ) | T2 | Partial | **Partial** | F2-not-group ✓ (NOT ( … OR … )), F-not-group-mw ✓, F-not-paren ✗, F2-not-paren-vk ✗, F2-not-vikunja ✗ | Group negation only in the word dialect; with field conditions (= && ||) neither ! nor NOT is accepted (an error is shown). |
| 46 | Filters | xor operator | T2 | Missing | **Missing** | F-xor ✗, F2-xor ✗ |  |
| 47 | Filters | Relational operators = (approx.) and == (exact), != and !== | T2 | Partial | **Partial** | parse.js:1605 ops | = / != exist; no approximate-vs-exact distinction. |
| 48 | Filters | Parentheses for precedence | T2 | Present | **Present** | F-paren ✓ |  |
| 49 | Filters | ID and ID ranges as filters (1-5,8), UUID / short-UUID filters | T2 | Partial | **Present** ↑ | S2-after-sort ✓ (filter #1-2), S2-quickopen-ranges ✓ (1,3 / #2), F-id ✓ |  |
| 50 | Filters | Report filter combined with the command-line filter (parenthesised) | T2 | Present | **Present** | REP-custom ✓ + search box narrows the view |  |
| 51 | Filters | Filters on dates with named dates (due.before:eom) | T2,T3 | Partial | **Present** ↑ | F2-mods-dates ✓ (due.before:eom, dueDate < eom, due:<=eow) |  |
| 52 | Filters | Filter by status (status:pending / completed / deleted) | T2 | Present | **Present** | parse.js:1786 status:, trash view |  |
| 53 | Filters | limit:N (rows shown) / limit:page | T2 | Missing | **Partial** ↑ | R2-report-view ✓ (limit 2 + Show more), Urgent view top 50 | A Report-view option only; no limit: filter term for other lists or saved filters. |
| 54 | Virtual tags | +ACTIVE (started tasks) | T2 | Partial | **Present** ↑ | F2-vt-active ✓ | One tracked task at a time. |
| 55 | Virtual tags | +ANNOTATED | T2 | Missing | **Present** ↑ | F2-vt-annotated ✓ (+ANNOTATED, has:comments) |  |
| 56 | Virtual tags | +BLOCKED / +UNBLOCKED | T2 | Missing | **Present** ↑ | F2-vt-deps ✓, DEP-filter-blocked ✓ |  |
| 57 | Virtual tags | +BLOCKING | T2 | Missing | **Present** ↑ | F2-vt-deps ✓ (+BLOCKING) |  |
| 58 | Virtual tags | +PENDING / +COMPLETED / +DELETED | T2 | Present | **Present** | parse.js:1786 status:, trash |  |
| 59 | Virtual tags | +DUE (due within rc.due days), +TODAY, +TOMORROW, +YESTERDAY | T2 | Present | **Present** | F-overdue ✓, parse.js:1918 today/tomorrow/N days, dueSoonDays setting | Yesterday via date math dueDate >= now-1d/d. |
| 60 | Virtual tags | +WEEK / +MONTH / +QUARTER / +YEAR | T2 | Partial | **Present** ↑ | F2-vt-periods ✓ |  |
| 61 | Virtual tags | +OVERDUE | T2 | Present | **Present** | F-overdue ✓ |  |
| 62 | Virtual tags | +PROJECT / +PRIORITY / +TAGGED (has attribute) | T2 | Present | **Present** | F-noproj ✓, F-notag ✓, todoistAtom no priority | Negated 'no project' etc. |
| 63 | Virtual tags | +READY (pending, not blocked, scheduled passed, not waiting) | T2,T4 | Partial | **Present** ↑ | F2-vt-ready ✓ |  |
| 64 | Virtual tags | +SCHEDULED / +WAITING / +UNTIL | T2 | Partial | **Present** ↑ | F2-vt-sched-wait-until ✓ |  |
| 65 | Virtual tags | +INSTANCE / +TEMPLATE / +PARENT / +CHILD | T2 | Partial | **Partial** | parse.js:1957 recurring; todoistAtom subtask | Recurring and subtask exist; no template records. |
| 66 | Virtual tags | +LATEST | T2 | Present | **Present** | F2-vt-has ✓ (+LATEST), ui-base.js sort created |  |
| 67 | Virtual tags | +UDA / +ORPHAN | T2 | Partial | **Partial** | F2-raw (+UDA) ✓; no +ORPHAN |  |
| 68 | Virtual tags | Adding or removing a virtual tag is an error | T2 | N/A | **Missing** (N/A→Missing) | QA2-virtual-tag-add ✗ (quick add 'Paint fence +OVERDUE' adds an ordinary tag 'overdue') | Was N/A (no virtual tags). Trellis now has +NAME virtual tags, so the row applies; nothing refuses or warns. |
| 69 | Dates | Exact dates in rc.dateformat and ISO-8601 (2013-03-14T22:30:00Z) | T3 | Partial | **Present** ↑ | D-iso ✓, D2-iso ✓ (2013-03-14T22:30:00Z, 20261118T170000Z → local), D2-slash-order ✓ |  |
| 70 | Dates | now / today / yesterday / tomorrow | T3 | Partial | **Present** ↑ | D-basic ✓, D2-durations ✓ (now) |  |
| 71 | Dates | Weekday names (fri, friday) = next occurrence | T3 | Present | **Present** | D-weekday ✓ (fri → 2026-11-20) |  |
| 72 | Dates | Ordinal day numbers (23rd) | T3 | Present | **Present** | D-ordinal ✓ |  |
| 73 | Dates | Durations as offsets (3wks, 1day, 9hrs) | T3 | Partial | **Present** ↑ | D-relative ✓, D2-durations ✓ (3wks, 1day, 9hrs, P1W, PT9H, 1qtr) |  |
| 74 | Dates | sow / soww / som / soq / soy | T3 | Missing | **Present** ↑ | D-sow-eoy ✓, D2-sow-eoy-values ✓ (som-1d, soq, soy, sow, soww) |  |
| 75 | Dates | eow / eoww / eom / eoq / eoy / eod | T3 | Partial | **Present** ↑ | D-sow-eoy ✓, D2-sow-eoy-values ✓ (eoq, eoy, eow, eoww) |  |
| 76 | Dates | later / someday (wait forever) | T3 | Different by design | **Present** ↑ | D-later-someday ✓, D2-later ✓ (9999-12-30) | Was Different by design (Someday status, still there). |
| 77 | Dates | Named holidays (easter, goodfriday, pentecost…) as dates | T3 | Missing | **Present** ↑ | D-holidays ✓, D2-holidays ✓ (easter 2027-03-28, goodfriday, pentecost) |  |
| 78 | Dates | Date arithmetic in input (due:eom+2d, task calc) | T3 | Partial | **Present** ↑ | D2-qa-arith ✓ (quick add 'due eom+2d', 'due fri-1d'), D2-month-end ✓, D2-dst ✓, D2-bad-arith ✓ | Month ends clamp (Jan 31 +1mo = Feb 28); +1d keeps the wall time across DST, +24h does not. |
| 79 | Dates | Times of day (monday 3pm) | T3 | Present | **Present** | D-timed ✓ (monday 3pm → 2026-11-23T15:00) |  |
| 80 | Dates | rc.dateformat / per-report date formats | T8 | Partial | **Present** ↑ | R2-report-view ✓ (per-column iso / relative / countdown), mindwtr-gaps.js Date format | Global date format plus per-column formats in Report views. |
| 81 | Dates | rc.weekstart, week numbers | T8 | Present | **Present** | i18n-extra.js:119 weekStartFor; settings.weekStart |  |
| 82 | Dates | Relative age display (Age column 2d, due in 3d) | T4 | Present | **Present** | ui-base.js:205 relative dates |  |
| 83 | Recurrence | daily / weekly / monthly / yearly and N-intervals (2wks, 3mo) | T6 | Present | **Present** | R-periods ✓ |  |
| 84 | Recurrence | weekdays | T6 | Present | **Present** | R-periods ✓ (every weekday → Mon–Fri) | Skips holidays too (recurrence.skipHolidays). |
| 85 | Recurrence | Word synonyms biweekly / fortnight / quarterly / semiannual / biannual | T6 | Partial | **Present** ↑ | R-tw-synonyms ✓, QA2-synonyms ✓ (only at the end: 'Read the quarterly report' stays a title) |  |
| 86 | Recurrence | Sub-day periods (hourly, 4h) | T6 | Present | **Present** | R-hourly ✓ (every 4 hours) | 'hourly' itself is not read. |
| 87 | Recurrence | until: end of the series | T6 | Present | **Present** | R-until ✓ | Also 'after N'. |
| 88 | Recurrence | recurrence.limit: N pending instances generated ahead | T6 | Partial | **Present** ↑ | X2-ahead ✓ (ahead 3: current + 3 real future tasks, topped up after an early completion), X2-ahead-month-end ✓, R-limit-ahead ✗ (off by default) | Per series, opt-in. |
| 89 | Recurrence | Child keeps wait / scheduled offsets relative to due | T6 | Present | **Present** | CONTRACT recurrence: every other date moves by the same delta |  |
| 90 | Recurrence | Modify or delete the whole series (template) vs one instance | T6 | Present | **Present** | engine.js detachOccurrence, Recur.skip, paused | Edit rule, skip, detach one, pause. |
| 91 | Recurrence | recurring report | T4 | Present | **Present** | ui-sp-vik.js:416 spv-recurring |  |
| 92 | Recurrence | Monthly on a fixed day / last day / nth weekday | T6 | Present | **Present** | R-periods (every 15th, every last friday) ✓ |  |
| 93 | Urgency | Computed urgency value per task, shown as a column | T7 | Missing | **Present** ↑ | U2-sort-column ✓ (tw:urgency table column, row badge), TWB-01 |  |
| 94 | Urgency | Reports sorted by urgency (next report) | T7 | Partial | **Present** ↑ | U2-sort-column ✓ (Urgent view and every Sort menu) |  |
| 95 | Urgency | Built-in coefficients (next 15, due 12, blocking 8, priority 6/3.9/1.8, scheduled 5, active 4, age 2, annotations/tags/project 1, waiting −3, blocked −5) | T7 | Missing | **Present** ↑ | U2-defaults ✓ | Priority mapping differs from the importer's (bug 2). |
| 96 | Urgency | Due coefficient scaled by distance to due (−7…+14 days) | T7 | Missing | **Present** ↑ | U2-due-curve ✓ (14 d ahead 0.2, now 0.733, 7 d over 1.0) |  |
| 97 | Urgency | Age coefficient with urgency.age.max | T7 | Missing | **Present** ↑ | U2-age ✓ |  |
| 98 | Urgency | Per-tag, per-project and per-keyword coefficients (urgency.user.*) | T7 | Missing | **Present** ↑ | U2-user-coefs ✓ (tag 2 + project 3 + keyword 4) |  |
| 99 | Urgency | Per-UDA and per-UDA-value coefficients | T7 | Missing | **Present** ↑ | U2-uda-coefs ✓ (size = large: +5) |  |
| 100 | Urgency | urgency.inherit (blocking task inherits urgency of what it blocks) | T7 | Missing | **Present** ↑ | U2-inherit-chain ✓ (D←E←F: E and F take D's 28.8), U2-cycle-terminates ✓ | Takes the highest score along the chain. |
| 101 | Urgency | Filter on urgency (urgency.over:10) | T7 | Missing | **Present** ↑ | U2-filter ✓, TWB-01 |  |
| 102 | Urgency | Special 'next' tag boosts a task to the top | T7 | Different by design | **Present** ↑ | U2-next-tag ✓ (+15 for the tag 'next' or the Focus star) | Was Different by design. |
| 103 | Commands | add with inline attributes (project:, +tag, due:, priority:) | T1 | Present | **Present** | parse.js:814 QuickAdd.parse (dialects incl. /due: /priority:) |  |
| 104 | Commands | modify one task | T1 | Present | **Present** | core.js:332 updateTask |  |
| 105 | Commands | modify many tasks matched by a filter | T1 | Present | **Present** | main.js:91 bulk bar (status, project, tags + BULK_EXTRA priority…) | Select rows (x / shift-click), not 'filter then modify'. |
| 106 | Commands | Bulk confirmation (rc.bulk, rc.confirmation) | T8 | Partial | **Partial** | fixes-data.js confirmDelete; J2-bulk-one-step ✓ (every bulk change is one undo step) | Still no confirmation for bulk modifications; every one is now undoable. |
| 107 | Commands | annotate / denotate | T1 | Present | **Present** | ui-detail.js:232 comments (add, edit, delete) |  |
| 108 | Commands | append / prepend to the description | T1 | Present | **Present** | drawer title edit | Single task; no bulk append. |
| 109 | Commands | done (with modifications) | T1 | Present | **Present** | core.js:361 completeTask |  |
| 110 | Commands | delete (to deleted status) and purge (remove for good) | T1 | Present | **Present** | core.js:393 trashTask, :414 purgeTask; engine.js lifecycle trashDays | Trash, restore, delete forever, auto-purge after 90 days. |
| 111 | Commands | start / stop | T1 | Present | **Present** | TT-start-stop ✓; Y key ui-sp.js:582 |  |
| 112 | Commands | duplicate | T1 | Present | **Present** | CMD-duplicate ✓ (core.js:423) |  |
| 113 | Commands | log: add an already-completed task | T1 | Partial | **Present** ↑ | CMD-log ✓ |  |
| 114 | Commands | edit: all fields at once in $EDITOR | T1 | Present | **Present** | ui-detail.js drawer | GUI form instead of a text file. |
| 115 | Commands | undo: multi-level journal of operations | T1 | Partial | **Present** ↑ | UNDO-multi ✓, J2-multi ✓, J2-keyboard ✓, J2-undo-after-remote ✓ (remote field kept, skip reported), J2-remote-not-journaled ✓, J2-bulk-one-step ✓ | Last 100 actions, this device; history with Undo to here. |
| 116 | Commands | information: all attributes plus full change history | T4 | Present | **Present** | INFO-activity ✓ (core.js:322 activity log) |  |
| 117 | Commands | count | T4 | Present | **Present** | sidebar counts |  |
| 118 | Commands | context define / list / show / none / delete | T9 | Present | **Present** | CTX-read-write ✓ (org-extra.js:381 OrgWs) | Workspaces act as contexts. |
| 119 | Commands | Context read filter applied to every report | T9 | Present | **Present** | CTX-read-write ✓ |  |
| 120 | Commands | Context write filter applied to new tasks (add/log) | T9 | Present | **Present** | CTX-read-write ✓ (new task gets the workspace) |  |
| 121 | Commands | Context defined by an arbitrary filter (context.work.read=+work or project:Job) | T9 | Partial | **Present** ↑ | C2-read-filter ✓, C2-write-defaults ✓, C2-implied-priority ✗ | Filter contexts with write defaults; priority:H write default disagrees with its read filter (bug 3). |
| 122 | Commands | Aliases for commands (alias.rm=delete) | T8 | N/A | **N/A** |  | No command line. |
| 123 | Commands | rc.<name>:<value> overrides and rc include files | T8 | N/A | **N/A** |  | No command line / rc file; settings sync instead. |
| 124 | Commands | config / show: change and list settings | T8 | Present | **Present** | Settings page; settings sync (SYNC_KEYS) |  |
| 125 | Commands | Scripting helpers (_get DOM, _unique, export to scripts) | T10 | Present | **Present** | server REST /v1/tasks, /v1/tasks/:id (server/README.md:156); MCP stdio |  |
| 126 | Reports | next: most urgent actionable tasks | T4 | Partial | **Present** ↑ | U2-sort-column ✓ (Urgent view, most urgent first) |  |
| 127 | Reports | list / ls / minimal / long variants | T4 | Present | **Present** | ltb details + density toggles (ui-base.js:563 listToolbarHTML) |  |
| 128 | Reports | all (including completed and deleted) | T4 | Present | **Present** | ui-todo-tt.js:93 tt-all; status filters |  |
| 129 | Reports | ready | T4 | Partial | **Present** ↑ | DEP2-chain ✓, F2-vt-ready ✓ |  |
| 130 | Reports | blocked / unblocked / blocking reports | T4 | Missing | **Present** ↑ | DEP2-cycle ✓ (Blocked view), F2-vt-deps ✓ |  |
| 131 | Reports | waiting report (hidden by wait) | T4 | Present | **Present** | Upcoming / Forecast list deferred tasks (engine.js:165 surfaceDate) |  |
| 132 | Reports | completed | T4 | Present | **Present** | ui-views.js:249 History |  |
| 133 | Reports | overdue | T4 | Present | **Present** | F-overdue ✓; Today Overdue group |  |
| 134 | Reports | active report | T4 | Partial | **Partial** | Worklog / header timer | One tracked task. |
| 135 | Reports | newest / oldest | T4 | Present | **Present** | ui-base.js:539 sort created |  |
| 136 | Reports | projects: list with task counts | T4 | Present | **Present** | ui-project.js:179 BODY.projects |  |
| 137 | Reports | tags: list with counts | T4 | Present | **Present** | ui-flows.js:1379 Contexts & Tags |  |
| 138 | Reports | summary: per-project remaining and % complete | T4 | Present | **Present** | projects page progress; ui-plane.js analytics progressInfo |  |
| 139 | Reports | burndown.daily / weekly / monthly (pending/started/done stacked) | T4 | Partial | **Present** ↑ | R2-history-burndown ✓, TWB-61 | Any filter / project, day / week / month / year. |
| 140 | Reports | history.* (added / completed / deleted per period table) | T4 | Partial | **Present** ↑ | R2-history-burndown ✓ (added / completed / deleted / net per period) |  |
| 141 | Reports | ghistory.* (graphical history) | T4 | Partial | **Present** ↑ | R2-history-burndown ✓ (two SVG charts) |  |
| 142 | Reports | calendar (months, due tasks, holidays, week numbers) | T4 | Present | **Present** | ui-calendar.js:352 |  |
| 143 | Reports | timesheet (completed and started per week) | T4 | Present | **Present** | ui-sp.js:799 Worklog; views-extra.js:560 Summary report |  |
| 144 | Reports | stats (counts, averages, data size, time to complete) | T4 | Partial | **Partial** | ui-views.js:308 Progress (totals, streak, 7 days) | No averages (age, time to complete) or per-status counts in one place. |
| 145 | Reports | udas report (defined UDAs and usage) | T4 | Partial | **Partial** | AFDB.openProperties per project |  |
| 146 | Custom reports | Named custom report with its own filter | T4 | Present | **Present** | REP-custom ✓ (saved filter route filter-<id>) |  |
| 147 | Custom reports | report.X.columns: choose columns | T4 | Present | **Present** | REP-custom (views list/table/kanban/gantt); CONTRACT view cols |  |
| 148 | Custom reports | report.X.sort: multi-key sort with direction (urgency-,due+) | T4 | Partial | **Present** ↑ | R2-report-view ✓ (priority desc, due asc), TWB-60 |  |
| 149 | Custom reports | report.X.labels: custom column headings | T4 | Missing | **Present** ↑ | R2-report-view ✓ (label 'Desc') |  |
| 150 | Custom reports | Column formats (due.relative, description.count, project.parent, tags.count) | T4 | Partial | **Present** ↑ | R2-report-view ✓ (due iso, tags count), TWB-60 (truncated, top project, countdown, comment count) |  |
| 151 | Custom reports | report.X.context: report obeys or ignores the context | T4,T9 | Partial | **Partial** | workspace scope applies to all | No per-report opt-out. |
| 152 | Custom reports | Annotations shown under the description in reports | T4 | Missing | **Present** ↑ | X2-comments-under-title ✓ (newest first, with dates) |  |
| 153 | Custom reports | Grouping (Taskwarrior has none; break lines by project in 'list') | T4 | Present | **Present** | ltb group by project/context/tag… |  |
| 154 | Colours | color.tag.X | T8 | Present | **Present** | core.js:160 tagColor |  |
| 155 | Colours | color.project.X | T8 | Present | **Present** | project colours |  |
| 156 | Colours | color.keyword.X (description contains word) | T8 | Missing | **Present** ↑ | K2-precedence ✓ (keyword rule) |  |
| 157 | Colours | State colours: due, due.today, overdue, active, blocked, scheduled, recurring, completed | T8 | Partial | **Present** ↑ | K2-precedence ✓ (state rule overdue), tw-colors.js STATES (overdue, due today, active, blocked, blocking, tagged, repeating, planned) | Readable in dark mode only after a re-render (bug 7). |
| 158 | Colours | rule.precedence.color and rule.color.merge | T8 | Missing | **Present** ↑ | K2-precedence ✓, K2-merge ✓ |  |
| 159 | Colours | Colour themes (dark, light, solarized…) | T8 | Present | **Present** | lookfeel.js:250 THEMES; dark mode |  |
| 160 | Colours | Calendar colours (today, due, holiday, weekend) | T8 | Present | **Present** | ui-calendar.js |  |
| 161 | Hooks | on-launch hook | T10 | Partial | **Present** ↑ | H2-launch-exit ✓ | launch event for page hooks and plug-ins. |
| 162 | Hooks | on-add hook can inspect, change or reject a new task | T10 | Partial | **Present** ↑ | H2-before-add-reject ✓, H2-before-add-change ✓, SRV-hook-reject-single ✓ | Page hooks run inside the write; sandboxed plug-ins answer just after it. |
| 163 | Hooks | on-modify hook gets old and new JSON, can change or reject | T10 | Partial | **Present** ↑ | H2-before-modify-reject ✓, SRV-hook-reject-modify ✓ | Gets old and new. |
| 164 | Hooks | on-exit hook | T10 | Missing | **Present** ↑ | H2-launch-exit ✓ (pagehide) |  |
| 165 | Hooks | Hooks in any language via JSON on stdin/stdout | T10 | Partial | **Present** ↑ | SRV-hook-reject-single ✓, before-hook.test.js 7/7 node-test ✓, SRV-hook-bulk-60 ✗ | Server before-write hook: JSON over HTTP, any language. Only the first 50 changes of a write are sent (bug 1). |
| 166 | Hooks | Extension scripts / third-party add-ons ecosystem | T10 | Present | **Present** | plug-in API (CONTRACT 'Plug-ins'), REST API, MCP |  |
| 167 | Import / export | task export: JSON array of tasks (filterable) | T5 | Present | **Present** | main.js:63 bulk-export; W9D.buildZip backup; GET /v1/tasks?query= | Trellis' own JSON shape. |
| 168 | Import / export | task import of a Taskwarrior JSON export | T5 | Missing | **Present** ↑ | IMP-tw-json ✓, I2-plan ✓, I2-mapping ✓, I2-malformed ✓ |  |
| 169 | Import / export | Lossless round trip: UUIDs, annotations, depends, recur, wait, UDAs kept | T5 | Missing | **Present** ↑ | I2-roundtrip ✓ (all 6 records equal except urgency / id / modified), IMP-tw-date ✓ |  |
| 170 | Import / export | Import updates existing tasks by UUID (re-import is idempotent) | T5 | Partial | **Partial** | I2-reimport-idempotent ✓, I2-reimport-deleted ✗, I2-reimport-trashed ✗ | Live tasks update by uuid; deleted / trashed ones are re-created on every import (bug 8). |
| 171 | Import / export | Import from other tools (todo.txt, CSV, other apps) | T5 | Present | **Present** | importers.js (Todoist, TickTick, CSV mapper, DGT, Mindwtr), io-extra.js:744 (Vikunja, Trello, WeKan, Planka, MS To Do, ICS, TaskPaper, Obsidian) |  |
| 172 | Import / export | Export for other tools (CSV, iCal) | T5 | Present | **Present** | importers.js toCSVText; io-extra toTaskPaper/toHTML/toTodoistCSV; server calendar feed |  |
| 173 | Sync | TaskChampion sync server (self-hosted) | T11 | Present | **Present** | server/src/server.js; server/README.md | Node, no deps, Docker + Caddy recipe. |
| 174 | Sync | Client-side encryption (server can't read data) | T11 | Present | **Present** | encrypted.test.js 38/38 ✓ run; sync.js:40 |  |
| 175 | Sync | Per-property conflict resolution across replicas | T11 | Present | **Present** | crdt.js per-field clocks, lib/hlc.js; merge.test.js ✓ |  |
| 176 | Sync | Offline work, sync later | T11 | Present | **Present** | local-first storage; delta sync (CONTRACT) |  |
| 177 | Sync | Several replicas (add a replica, initial sync) | T11 | Present | **Present** | server/README.md 'Connecting Trellis apps' |  |
| 178 | Sync | Cloud storage backends (GCP bucket, S3) and local / file sync | T11 | Present | **Present** | sync.js:15 folder / WebDAV / Google Drive transports | Different backends, same goal. |
| 179 | Sync | Manual and automatic sync triggers | T11 | Present | **Present** | main.js manualSync; live channel /v1/events |  |
| 180 | Sync | Legacy Taskserver (TLS certs, org/user/key) | T11 | Different by design | **Different by design** | API tokens, scoped tokens (server/README.md:156) | Token auth replaces client certificates. |
| 181 | Data management | gc: remove deleted/completed from the working set, renumber ids | T1 | Partial | **Present** ↑ | S2-renumber ✓ | Numbers restart from 1 when a list opens; archive and purge as before. |
| 182 | Data management | Data location / multiple task databases (TASKDATA) | T8 | Present | **Present** | workspaces (isolated option), sandbox |  |
| 183 | Data management | Backups of the data | T8 | Present | **Present** | W9D.buildZip, automatic backups (io-extra.js) |  |
| 184 | taskwarrior-tui | Keyboard navigation j / k (and arrows), open details | TUI | Present | **Present** | KB-jk ✓; main.js:193 |  |
| 185 | taskwarrior-tui | a add, m modify, A annotate keys | TUI | Present | **Present** | main.js:193 a/q; F2 edit; c comment (Todoist preset keys.js:80) |  |
| 186 | taskwarrior-tui | d done, x delete, s start/stop, u undo | TUI | Present | **Present** | main.js:194 e done, # delete, z undo; ui-sp.js:582 Y track | Different letters; vim preset (x done, dd delete). |
| 187 | taskwarrior-tui | Live filter (/) with the full filter language | TUI | Present | **Present** | main.js:193 '/' search; compileSearchQuery |  |
| 188 | taskwarrior-tui | Context switching from the keyboard | TUI | Present | **Present** | Quick Open (Ctrl+O) workspaces / perspectives; 1–9 area filter |  |
| 189 | taskwarrior-tui | Multi-select (v / V) and bulk actions | TUI | Present | **Present** | main.js:194 x pick; bulk bar |  |
| 190 | taskwarrior-tui | Report tabs / switch report from the keyboard | TUI | Present | **Present** | g-chords main.js:187; Quick Open perspectives |  |
| 191 | taskwarrior-tui | Calendar view | TUI | Present | **Present** | ui-calendar.js:352 |  |
| 192 | taskwarrior-tui | Task details pane beside the list | TUI | Present | **Present** | drawer |  |
| 193 | taskwarrior-tui | Help overlay (?) | TUI | Present | **Present** | main.js:193 helpModal |  |
| 194 | taskwarrior-tui | User shortcuts that run custom scripts (1–9) | TUI | Partial | **Partial** | plug-in trellis.command adds buttons; wave5-ui.js:245 command list | Plug-in commands appear in the palette; no key binding to an external script. |
| 195 | taskwarrior-tui | Vim-style bindings | TUI | Present | **Present** | keys.js keyPreset vim / emacs |  |
| 196 | Timewarrior | start/stop on a task opens/closes a time interval (on-modify hook) | TW | Present | **Present** | TT-start-stop ✓ | Built in, no hook needed. |
| 197 | Timewarrior | Task tags / project carried into the time record | TW | Present | **Present** | worklog grouped by project (ui-sp.js:799) |  |
| 198 | Timewarrior | Day / week / month summaries | TW | Present | **Present** | Worklog months/weeks; Summary report |  |
| 199 | Timewarrior | Edit or add time after the fact (track, modify, lengthen) | TW | Present | **Present** | ui-sp.js spDurDialog (time per day) | Per-day totals, not intervals with start/end times. |
| 200 | Timewarrior | Intervals with exact start and end times | TW | Partial | **Partial** | CONTRACT task.tsd (seconds per day) |  |
| 201 | Timewarrior | Tracking without a task | TW | Missing | **Missing** | spStart needs a task id |  |
| 202 | Bugwarrior | Pull issues assigned to me from trackers into tasks | BW | Present | **Present** | server/README.md:552 task sources; wave10-int.js:15 | GitHub, GitLab, Jira, OpenProject, Azure DevOps, Linear, Gitea, Redmine, MS 365/Planner, Trello. |
| 203 | Bugwarrior | Breadth of services (~25: Bugzilla, YouTrack, Phabricator, Pagure, Taiga, Trac, Todoist, ClickUp…) | BW | Partial | **Partial** | same | About ten services. |
| 204 | Bugwarrior | Closed upstream → completed locally; extra fields stored (URL, number) | BW | Present | **Present** | sources sync counts completed/reopened (server/README.md) | Write-back optional. |
| 205 | Bugwarrior | Scheduled pulls (cron) | BW | Present | **Present** | sourcesAuto minutes (server integrations) |  |

## Round-1 probe corrections

The builders' appendix says two round-1 probes could not pass as written. They are right, and this was my error in round 1:

- **IMP-tw-json** recorded a hard-coded fail. That was correct at 8c20f36, where no importer existed, but it could never pass. It now checks `IOX.detectJSON(export) === "taskwarrior"`. The full import is covered by I2-plan, I2-mapping and I2-roundtrip.
- **IMP-tw-date** read a `.date` key that `Importers.parseDate` never returns. It now checks that the compact form `20261118T170000Z` and the extended form `2026-11-18T17:00:00Z` give the same result.

The other round-1 probes are unchanged. R-limit-ahead still fails because occurrences ahead is off by default. Row 88 cites X2-ahead for the opt-in feature.

## Claims that did not hold

Statuses below are checked against the builders' appendix (wave A) and the wave-B commit messages and file headers, which name the rows they claim.

| Claim | What I found | Evidence | Effect on the table |
|---|---|---|---|
| Row 42 → Present: "`attr.mod:value` on any attribute" | True for every built-in attribute. On global properties (UDAs), `size.is:large`, `size.not:large`, `estimate.over:1h` and `size.any:` all match **nothing** and show no error. `size:large` and `estimate > 1h` work. | M2-uda-modifiers ✗ | Row 42 stays Partial (bug 5) |
| Row 170 → Present: "re-import updates by UUID" | True for live tasks. A record with `status: deleted` is created again on every import (3 copies after 3 imports). A task trashed in Trellis comes back as a new live copy. | I2-reimport-deleted ✗, I2-reimport-trashed ✗ | Row 170 Partial (bug 8) |
| Bug 1 fixed: "`NOT x` negates the term" | True for tags, projects, words and groups (`NOT (#a OR #b)`). `NOT +OVERDUE`, `NOT +BLOCKED` and `NOT +UDA` match nothing, silently. In the field dialect, `priority >= 3 && NOT project = X` is refused with "Unknown field 'NOT'". | F2-not-basic ✗, M2-not-virtual-tag ✗, F2-not-vikunja ✗ | Row 44 stays Present with a bug (bug 4); row 45 stays Partial |
| Wave B #7: "every server-side write sends its new and changed tasks to the hook" | Only the first 50 changes are sent. Changes 51 and later are stored without the hook seeing them, so a hook used as a guard can be bypassed by one large write (a task-source pull with more than 50 issues does this). | SRV-hook-bulk-60 ✗ | Row 165 Present with bug 1 |
| Wave B #12: colour rules "readable in light and dark themes" | Readable once the list re-renders (8.9:1 in dark). Switching the theme (Settings, or the OS in system mode) does not recompute the tints: the tinted row measured **1.05:1** until the next render. | K2-theme-switch-stale ✗, K2-dark-readable ✓ | Row 157 Present with bug 7 |
| Wave B #9: "new tasks get … priority … the filter implies" | For `priority:H`, the write default is 4 (Urgent), but the same context's read filter reads H as 3. A task quick-added in that context is created and then hidden. | C2-implied-priority ✗ | Row 121 Present with bug 3 |
| Wave B #3: urgency "defaults = Taskwarrior's", with H = Urgent | The coefficients are right, but Trellis now reads Taskwarrior's H in two ways. The importer, exporter and filters use H = 3 (High); urgency and contexts use H = 4. An imported `priority:H` task gets 3.9 instead of 6, and `priority:L` gets 0 instead of 1.8. | U2-priority-map (records the mapping), code: taskwarrior-a.js PRIO, tw-urgency.js PRI, lib/twb.js PRIO, parse.js TW_PRIO | Rows 95 / 121 keep their status, bug 2 |
| Appendix prediction: "if every claim holds, 74.8% / 82.4%" (wave A only) | Wave A's row claims hold except 42 and 170 (above). With wave B, the table is at 89.7% / 93.6%. | | |

Claims that held, verified by my probes rather than by the builders' tests: rows 6, 8, 13, 17, 23, 26, 28, 31, 32, 49, 51, 54–57, 60, 63, 64, 69, 70, 73–78, 85, 88, 93–102, 113, 115, 121 (apart from bug 3), 126, 129, 130, 139–141, 148–150, 152, 156–158, 161–165 (apart from bug 1), 168, 169 and 181. Bugs 2, 3 and 4 from round 1 are fixed. Bug 1 is fixed except for NOT before a virtual tag.

## Bugs found (round 2)

1. **The server before-write hook sees only the first 50 changes of a write; the rest are stored unchecked. Severity: medium.**
   - `server/src/w10-int.js` `beforeWrite.run`: `changes.slice(0, 50)`. The hook can refuse the whole write, but only on what it was shown.
   - Repro (`server-probe.js`, SRV-hook-bulk-60):
     1. `PUT /v1/hooks/before {url}` with a hook that answers `{reject}` when any change has the tag `locked`.
     2. One `service.mutate` creates 60 tasks, and only the 60th is tagged `locked`. This is the same path a task-source pull with more than 50 new issues takes (`integrations.js` sync).
     3. Result: the hook got 50 changes, the write was accepted, and the locked task was stored. A single `POST /v1/tasks` with the tag is refused with 409 (SRV-hook-reject-single ✓).
   - Fix: send every change, in pages of 50 within one call or several calls under the lock, or refuse a write whose changes exceed the cap. Never let the tail through silently.
2. **Taskwarrior priority H means two different levels. Severity: low–medium.**
   - The importer, exporter and filters use `H→3 / M→2 / L→1` (`taskwarrior-a.js` PRIO, `parse.js` TW_PRIO).
   - Urgency and context defaults use `H = 4+, M = 3, L = 2` (`tw-urgency.js` PRI, `lib/twb.js` PRIO).
   - Repro: import a record with `"priority":"H"` → Trellis priority 3, urgency term 3.9, where Taskwarrior gives 6.0. `"L"` → 1, urgency term 0, where Taskwarrior gives 1.8. U2-priority-map records Trellis 5..1 → [6, 6, 3.9, 1.8, 0].
   - Fix: one shared table, used by all four modules.
3. **A context `priority:H` hides the tasks it creates. Severity: medium.**
   - Repro (C2-implied-priority): define the context `Hot` = `priority:H` and activate it, then quick add "Urgent call".
   - The task gets priority 4 (the write default) but does not match its own context, whose filter reads `priority:H` as 3. It disappears from every list as soon as it is created.
   - Root cause: the same as bug 2. As a safety net, the write defaults could be checked against the read filter, with a warning when a new task would not match.
4. **`NOT` before a virtual tag matches nothing. Severity: low–medium.**
   - Repro (F2-not-basic, M2-not-virtual-tag): in the search box or a saved filter, type `NOT +OVERDUE`, `NOT +BLOCKED` or `NOT +UDA` → 0 tasks, no error. `-OVERDUE` and `-BLOCKED` work.
   - `normalizeNot` rewrites `NOT +X` to `-+X`, which no dialect reads as negation.
   - Fix: map `NOT +NAME` to `-NAME` for names in `TW_VT`, or let the `-` prefix take a `+` term.
5. **Taskwarrior modifiers on global properties silently match nothing. Severity: low–medium.**
   - Repro (M2-uda-modifiers): define a global select `size` and a duration `estimate`, and give task A `size = large`, `estimate = 1h30m`.
   - `size.is:large`, `size.not:large`, `estimate.over:1h` and `size.any:` all return no tasks and no error, while `size:large` and `estimate > 1h` work.
   - `parse.js` `twAttrAtom` returns null for names outside `TW_ATTR`, and the term then falls through to a plain text search.
   - Fix: resolve `name.mod:` against global and project properties (the `TWP` registry), and show an error for an unknown attribute.
6. **The Taskwarrior importer throws on keys named after Object.prototype members. Severity: low.**
   - Repro (I2-proto-keys): import a record with a UDA called `constructor`, `toString` or `__proto__` → `TypeError` from `TWA.toPlan` (`uda[k].values.push …`).
   - From the Import button, the exception is uncaught: no preview and no message.
   - Fix: use `Object.create(null)` or a `Map` for the `uda` table, and skip `__proto__`.
7. **Colour-rule tints are not recomputed when the theme changes. Severity: low–medium (readability).**
   - Repro (K2-theme-switch-stale):
     1. Add a colour rule with a background, for example priority ≥ 4 → blue, then open Next.
     2. Switch to dark (Settings → Appearance, `ACT["set-theme"]`).
     3. The row keeps the light tint `rgb(212,228,247)` under dark-theme text `rgb(228,233,229)`: **1.05:1** contrast until something re-renders.
   - The same happens when the OS switches to dark in "system" mode, since there is no `matchMedia` listener. After a render the colours are correct (8.9:1).
   - Fix: re-run `TWK.apply()` from `set-theme` and from a `prefers-color-scheme` change listener, or draw the tint with CSS `color-mix` so it follows the theme.
8. **Re-importing re-creates deleted and trashed tasks. Severity: medium (data duplication).**
   - `io-extra.js` `extIndex` skips tasks with `deletedAt`, so `existingFor` finds no match for them.
   - Repro (I2-reimport-deleted, I2-reimport-trashed):
     - Import a file with one `status: deleted` record three times → 3 trashed copies.
     - Import the round-1 fixture, trash "Write report" in Trellis, then import again → the trashed one plus a new live "Write report".
   - Taskwarrior's import updates by uuid whatever the status.
   - Fix: index trashed tasks too, and on update keep the local deletion unless the file's record is newer.
9. **Impossible dates roll over instead of being refused. Severity: low.**
   - Repro (I2-bad-values): import `"due":"2026-99-99"` → due 2034-06-07. `TWA.parseDate` builds `new Date(2026, 98, 99)` without checking the result.
   - Fix: check that the built date has the same year, month and day as the input, and otherwise drop the value with a warning.
10. **Quick add turns a virtual-tag name into an ordinary tag. Severity: low.** This is row 68.
    - `Paint fence +OVERDUE` creates the tag `overdue`. Taskwarrior refuses to add a virtual tag.
    - Fix: refuse or warn for the `TW_VT` names in quick add and the tag editor.
11. **Large imports block the page. Severity: low (performance).** 5,000 Taskwarrior records (dependencies, annotations, a UDA, 20 projects): the plan takes about 40 ms, the apply **15–33 s** on the main thread across three runs, and a re-import 8–9 s. The result is correct (5,000 tasks, no duplicates). The whole import becomes one undo-journal entry of 5,033 operations. It is too large to persist, so the journal's size cap drops it from storage (it stays in memory). Consider chunking the apply with progress, and journalling an import as one "import" action.

Checked and found sound (no bug):
- Blocked chains: only direct blockers count, and completing the end of a chain frees one step.
- Cycles: both tasks stay blocked, shown in the Blocked view, with no loop.
- Urgency inheritance terminates on a cycle.
- Undo after a remote edit: the remote field is kept and the skip is reported. Remote edits are never journalled, and a remotely deleted task stays deleted.
- A bulk change is one undo step. Ctrl+Z and Shift+Ctrl+Z work.
- Contexts plus quick add apply tag and project write defaults. A blocker outside the context still blocks (in Next, +BLOCKED and urgency).
- Dates at month ends: Jan 31 + 1mo = Feb 28, Feb 29 + 1y = Feb 28, and month-end series with occurrences ahead.
- DST: `now+1d` keeps the wall time and `now+24h` crosses the change, as Taskwarrior does. A daily timed repeat keeps 09:00 across the change.
- Short ids after sorting: numbers stay with their tasks, like Taskwarrior ids, and filters and Quick Open use the same numbers. They renumber from 1 when the list is opened again.
- Malformed exports (truncated JSON, empty file, non-Taskwarrior JSON, numbers, `[null]`, a BOM) all give a readable error or import correctly. A string `tags`/`depends`, non-array annotations and an unknown priority do not crash.

## Changed vs previous report

- Moves: Partial → Present 36, Missing → Present 25, Different by design → Present 2 (rows 76, 102), Missing → Partial 2 (rows 19, 170), N/A → Missing 1 (row 68). Nothing went down.
- Score: 58.9% → **89.7%** full, 71.3% → **93.6%** including partial.
- Groups now at 100%: UDAs, dates, recurrence, urgency, colours, hooks, data management.

## Remaining gaps, ranked by value, with clean-room build notes

Sizes: S ≤ 1 day, M ≤ 1 week, L > 1 week.

| Rank | Gap (rows / bugs) | Size | Clean-room build notes |
|---|---|---|---|
| 1 | Re-import idempotence for deleted and trashed tasks (170; bug 8) | S | Index every task with `ext.system/id`, trashed ones included. When the file's record is `deleted`, update the trashed task in place. When the local task is trashed and the file's `modified` is not newer than the local `deletedAt`, keep it trashed and count it in the preview as "kept deleted". Also merge duplicate uuids within one file (the last one wins). |
| 2 | One priority table (bugs 2, 3) | S | One shared mapping: Taskwarrior H ↔ Trellis 4 (Urgent), M ↔ 3 (High), L ↔ 2 (Medium), and Trellis 1 (Low) exports as no priority with `priority_trellis: 1` in `ext.raw` so the round trip stays lossless. Or keep H = 3 everywhere; either way, use it in the importer, exporter, filter `priority:H`, urgency and context write defaults. Add a test that a context's write defaults satisfy its own read filter. |
| 3 | Server hook cap (165; bug 1) | S | Send every change (pages of 50 in one request body array, or several requests in the lock, within the 1.5 s total budget). If the budget runs out before every page is answered, apply the configured failure mode (allow / refuse) to the whole write, never to part of it. |
| 4 | Filter language completeness (42, 44–47; bugs 4, 5) | S–M | (a) `name.mod:value` on global and project properties, using each property's type (select order for before/after, duration and number comparisons, `.any`/`.none`). (b) `NOT +NAME` → negated virtual tag. (c) `!( … )` and `NOT` in the field dialect, compiled as a negated sub-expression. (d) `xor` as a binary operator, binding like `or`. (e) `=` (prefix / case-insensitive, as Taskwarrior's approximate match) vs `==` (exact). Report an error for unknown attributes instead of falling back to text search. |
| 5 | Colour rules follow the theme (157; bug 7) | S | Call `TWK.apply()` from `set-theme` and from a `matchMedia("(prefers-color-scheme: dark)")` change listener, or emit `--twk-bg` as `color-mix(in srgb, <bg> 20%, var(--surface))` and pick the text colour per theme with two variables. |
| 6 | Virtual-tag names are reserved (68; bug 10) | S | Quick add, the tag editor and imports refuse the names in `Filter.virtualTags` (case-insensitive) with "+OVERDUE is a virtual tag; it is computed, not set". |
| 7 | Several active tasks, tracking without a task, intervals (9, 134, 200, 201) | M | `tracking` becomes a list of `{taskId?, since, tags}`. Starting a second task offers "switch" or "track both". A task-less timer records an interval with tags and a note. Each stop writes an interval `{start, end}` into `task.intervals` (or a time log for task-less ones). The per-day totals (`tsd`) are derived from the intervals. The Worklog edits intervals (lengthen, split, move). +ACTIVE and the active report list every running task. |
| 8 | `limit:N` as a filter term (53) | S | `limit:N` / `limit:page` anywhere a filter is accepted (search, saved filters, Report view): a cap after sorting, with "Show more". |
| 9 | +TEMPLATE / +INSTANCE / +ORPHAN (65, 67) | S | +INSTANCE = a task generated by a repeating series (the carrier or one ahead), +TEMPLATE = the carrier that holds the rule, +ORPHAN = a task with `cf` values for properties no longer defined. |
| 10 | stats and udas reports (144, 145) | S | Stats page: counts per status, average age of open tasks, average time to complete, tasks added and completed per week, data size. Global properties page: the number of tasks with a value for each property, plus "orphan values" (rank 9). |
| 11 | Per-report context opt-out (151) | S | A Report view / saved filter option "Ignore the active context" that runs its query with the twc view filter lifted (`Store.withView`). |
| 12 | Bulk confirmation (106) | S | Setting "Ask before changing more than N tasks at once" (default 3, as `rc.bulk`) for bulk status, project, tag and priority changes. Undo stays. |
| 13 | Import performance (bug 11) | M | Apply in chunks of about 200 tasks per frame with a progress bar. Batch the store writes (one `Store.batch` per chunk). Journal an import as a single "Imported N tasks" action whose undo is `undoImport`. |
| 14 | Script shortcuts (194) | S | Let the user bind keys 1–9 (or a chord) to a plug-in command in Settings → Keyboard. |
| 15 | Bugwarrior breadth (203) | L | More task sources (Bugzilla, YouTrack, Taiga, Pagure, Phabricator, Trac, ClickUp, Todoist) on the existing `integrations.js` `SOURCES` shape: fetch assigned and open items, map them to tasks with an `ext` id, and close them locally when they close upstream. |

Unchanged by design: row 14 (recurrence templates; one live task per series, now with optional occurrences ahead) and row 180 (Taskserver certificates; tokens instead). Command-line-only rows 122 and 123 stay N/A.

## Sources

As in round 1 (keys T1–T11, R5, TUI, TW, BW). Man pages in `../src/`.

## Files

All in `scratchpad/fullbench/taskwarrior/r2/`:
- `run2.js`: round-1 probes plus the two corrections, then `run2-extra.js`.
- `run2-extra.js`: the 118 round-2 probes.
- `server-probe.js` and `server-results.json`: the before-write hook probes.
- `results.json` and `run2.log`: the browser probe results.
- `gen2.py` and `tables2.md`: the table generator, which runs the ✓/✗ check, and its output.

Run with `NODE_PATH=/opt/node22/lib/node_modules node run2.js && node server-probe.js && python3 gen2.py`. The app copy is `scratchpad/tw-audit2/`.

## Round-2 fixes

Built against the round-2 audit above (commit `e6da6cd`). Clean-room from task(1), taskrc(5) and Timewarrior's documented
behaviour. Tests: `app/test/taskwarrior-r2.test.js` (TW2-01…16, Node) and `app/test/taskwarrior-r2.smoke.js` (TW2S-01…10,
browser). Contract: app/CONTRACT.md "Taskwarrior round-2 follow-up", which also holds the shared priority table.

### Bugs

| Bug | Fix | Tests |
|---|---|---|
| 2. Priority H read two ways | One table, `lib/tw-prio.js`, read by the importer, the exporter, the filter `priority:H`, urgency and context write defaults: H ↔ 3 High (Urgent 4 and Do now 5 export as H and score H's 6.0; the filter `priority:H` is exactly High, `priority.over:M` takes 3–5), M ↔ 2, L ↔ 1. An imported H now scores 6.0, L 1.8. | TW2-01, TW2-02, TW2S-01 |
| 3. A `priority:H` context hides its new tasks | Follows from bug 2 (the write default is 3, which the read filter matches). Space-separated Taskwarrior terms (`+work priority:H`) are now AND, so multi-term contexts match their own tasks too. Safety net: defining or editing a context whose write defaults would not satisfy its read filter shows a warning (`TWC.selfCheck`). Every implied default is round-tripped through its filter in the tests. | TW2-03, TW2-09, TW2S-01 |
| 4. `NOT +VIRTUAL` matches nothing | `NOT +OVERDUE` → `-OVERDUE`, `NOT +tag` → `-#tag`. In the field dialect `NOT` / `!` negate the next condition or group, so `priority >= 3 && NOT project = X` works. | TW2-04, TW2-05, TW2S-02 |
| 5. Modifiers on properties match nothing | `name.mod:value` on global and project properties with the built-in meaning (is, not, before / under / below, after / over / above, by, any, none, has, hasnt, startswith, endswith, word, noword; select values in option order, durations and numbers compared as such; `name.is:` = none, `name.not:` = any). An unknown modifier, or a modifier on an unknown attribute, is an error instead of a text search. | TW2-08, TW2S-03 |
| 7. Colour tints stale after a theme switch | A MutationObserver on html[data-theme] and a prefers-color-scheme listener re-run `TWK.apply()` at once; contrast stays ≥ 4.5:1 right after the switch, in app and system mode. | TW2S-04 |
| 10. Virtual-tag names become tags | Quick add leaves `+OVERDUE` (any upper-case virtual-tag name) out and shows "+OVERDUE is a virtual tag; it is computed, not set."; the drawer, Tags page and task-panel tag editors refuse it with that message. Lower-case words stay ordinary tags, as Taskwarrior's tags are case-sensitive. | TW2-13, TW2S-05 |
| 11. Large imports block the page | Not done: chunking the apply step means changing the import apply / matching code in js/io-extra.js, which another builder owns in this wave. | — |

Bugs 1, 6, 8 and 9 (server hook cap, prototype keys, re-import of deleted tasks, impossible dates) belong to the parallel red-team wave.

### Rows

| # | Feature | Round 2 | Now | How | Tests |
|---|---|---|---|---|---|
| 9 | start / stop, several active tasks | Present | Present | Any number of extra timers next to the main one ("Track alongside" in the task panel). | TW2S-06 |
| 29 | Filter on a UDA with modifiers | Present (bug 5) | Present | Bug 5. | TW2-08, TW2S-03 |
| 42 | Modifiers on any attribute | Partial | Present | Bug 5: properties take the modifiers too. | TW2-08, TW2S-03 |
| 44 | Negation ! / not on a term | Present (bug 4) | Present | Bug 4. | TW2-04, TW2S-02 |
| 45 | Negating a parenthesised group | Partial | Present | `!( … )` and `NOT ( … )` in the field dialect. | TW2-05, TW2S-02 |
| 46 | xor | Missing | Present | `xor` in every dialect, at the level of `or`, left to right. | TW2-06, TW2S-02 |
| 47 | = (approximate) vs == (exact), != and !== | Partial | Present | `=` is case-insensitive and takes sub-projects; `==` is case-sensitive and the project alone; `!==` negates `==`. | TW2-07, TW2S-02 |
| 53 | limit:N / limit:page | Partial | Present | A filter term in search and saved filters: a cap after sorting, with Show more; `limit:page` fits the window. `Filter.limitOf`. | TW2-10, TW2S-07 |
| 54 | +ACTIVE | Present | Present | Every running timer counts (also for urgency and the "being timed" colour rule). | TW2-12, TW2S-06 |
| 65 | +INSTANCE / +TEMPLATE / +PARENT / +CHILD | Partial | Present | On the recurrence model: +TEMPLATE = the task holding the repeat rule, +INSTANCE = that task or an occurrence made ahead. | TW2-11, TW2S-07 |
| 67 | +UDA / +ORPHAN | Partial | Present | +ORPHAN = a property value no global or project property owns. | TW2-11, TW2S-07 |
| 68 | Adding a virtual tag is an error | Missing | Present | Bug 10. | TW2-13, TW2S-05 |
| 95, 121 | Urgency priority coefficients, filter contexts | Present (bugs 2, 3) | Present | Bugs 2 and 3. | TW2-01…03, TW2S-01 |
| 106 | Bulk confirmation (rc.bulk) | Partial | Present | Settings → Bulk changes: "Ask before changing more than N tasks at once" (off by default; 3 when switched on, as rc.bulk). Bulk status, project, tag, context, date, priority and other bulk-bar changes and Done ask first; Undo stays. | TW2S-10 |
| 134 | active report | Partial | Present | Active timers page: every running timer, Stop, today's intervals. | TW2S-06 |
| 144 | stats | Partial | Present | Statistics page: per status, open / done / Trash, average age of open tasks, average time to complete, added and completed per week (last 4 weeks), tagged, with comments, with a due date, blocked, repeating, tracked time, intervals, data size. | TW2-15, TW2S-08 |
| 145 | udas report | Partial | Present | Properties report: each global and project property with type, where it is defined, tasks with a value and distinct values; orphan values per stored key. | TW2-16, TW2S-08 |
| 151 | Report obeys or ignores the context | Partial | Present | "Ignore context" on a saved filter (also covers the Report views inside it): the filter context is lifted while that filter is open. | TW2S-09 |
| 157 | State colours | Present (bug 7) | Present | Bug 7. | TW2S-04 |
| 200 | Intervals with exact start and end | Partial | Present | `task.intervals` {start, end} for every main-timer start/stop and every extra timer; listed in the task panel and on the Active timers page. | TW2-14, TW2S-06 |
| 201 | Tracking without a task | Missing | Present | A timer with a note and tags; stopped ones go to a time log listed with today's intervals. | TW2S-06 |

Probe re-run (run2.js + run2-extra.js on a mirror of this tree): 167 / 183 before, 176 / 183 after. Still failing:
- R-limit-ahead: occurrences ahead is off by default (row 88 cites X2-ahead).
- I2-reimport-deleted, I2-reimport-trashed, I2-proto-keys, I2-bad-values: bugs 6, 8 and 9 (the parallel wave).
- U2-priority-map: the probe hard-codes the old mapping `[6,6,3.9,1.8,0]` as its pass value; it now records `[6,6,6,3.9,1.8]`, the fixed table (High = H).
- F2-not-paren-vk: expects `!(project = TWHome)` to keep the Garden sub-project task, while F-not-paren (same data, same query) expects it left out. `project = X` takes sub-projects (row 2), so the negation leaves Garden out; F-not-paren passes.

If every claim above is confirmed: Present 197, Partial 4 (rows 19, 170, 194, 203), Missing 0, Different by design 2,
N/A 2 → coverage 197 ÷ 203 = 97.0%, 98.0% including partial.

## Round-2 bug 11: large imports

The audit's file: 5,000 Taskwarrior records, each depending on the one before, one annotation each, a UDA (`size`) and
20 projects. Measured in headless Chromium on the same 4-core container, before (commit 0d7ee76) and after.

| | Before | After |
|---|---|---|
| Import through the dialog, click to result | 18.4 s, one 16.6 s block | 2.5–3.0 s, about 55 slices, longest block 64–91 ms |
| `IOXUI.applyPlan` (synchronous API, audit probe I2-huge) | 16.1–17.2 s | 1.9–2.2 s (one coalescing batch) |
| Re-import of the same file (probe `reapply`) | 8.6 s | 2.3 s; through the dialog 4.3–4.9 s in slices, longest block about 200 ms |
| Undo of the import | the tab ran out of memory in the probe harness (over 10 s) | 0.2 s of work; 0.5–0.8 s in slices, longest block 64 ms |
| Undo-journal entry | 5,033 full records, too big to store (dropped by the size cap) | one action "Imported 5000 tasks from Taskwarrior", 5,021 compact steps, 366 KB, stored |

Where the time went, from a CPU profile of the old apply: every write ran the whole listener chain on its own
(per-field CRDT clocks and digests, the sync op log diff, the undo journal's clone and diff, storage), and each task
was written about six times (created, its project's task counter, both sides of each dependency, its UDA project, the
import stamp). Parsing (`TWA.toPlan`) took 40–80 ms and matching (`extIndex` / `matchFor`) was already indexed.

What changed:
- `Store.batch(fn, {coalesce: true})` (js/store.js, ST-23): the puts of one record inside the batch are delivered as one
  op (the record at the end, the first put's `prev`, every changed field), and a purge drops the record's queued put.
  Interceptors still see every put, so roleGuard, before-hooks and the colour / URL sanitiser are unchanged.
- js/io-extra.js: the apply is a generator (an error in it rolls back what was applied). `applyPlan` runs it in one coalescing batch; the dialog runs
  `applyPlanAsync`, which sizes each slice to about 40 ms (listeners included), yields between slices, shows a progress
  bar and has a Cancel button. Cancel undoes what was applied, slice by slice, and says "Import cancelled".
- The undo journal is quiet during the apply (`TWJ.quiet`), and the import is recorded as one action (`TWJ.action`)
  whose undo in this session is `undoImport`; after a reload its compact steps trash the added tasks. Undoing a large
  import (Ctrl+Z, the toast or the dialog button) runs in slices and leaves nothing to redo.
- js/taskwarrior-a.js: a task's dependencies and UDA values are linked in the same slice as the task when the tasks
  it depends on exist (the rest at the end), so it is written once; the project is saved only when it gains a property
  or an option.
- Redraws are held while the slices run (`holdRender`, js/ui-base.js) and the page draws once at the end.
- A large import (2,000 tasks or more) into a library still kept as one localStorage blob moves it to IndexedDB first,
  while it is small; before, outgrowing the blob copied the whole library in one 0.5 s task.
- js/storage.js: a queued IndexedDB write copies its record when it is queued (not all at once after a transaction),
  and the tombstones of one task's purges are written to the device meta once (8 s for 5,000 before).
- js/mindwtr-gaps.js: the "Before import" recovery snapshot of a library too big for localStorage stays in memory
  without retrying the write (250–410 ms → 140–170 ms on 5,000 tasks).

Unchanged by design: matching is limited to the open workspace, a space record goes through roleGuard, a task trashed in
Trellis stays trashed, lookups are prototype-safe and impossible dates are refused (r11.smoke 39/39, TWBIG-03).

Tests: test/taskwarrior-big.smoke.js TWBIG-01…04 (TWBIG-04: an error half-way is rolled back; longest block under 1 s and total under 20 s as CI limits, set by
`BIG_MAX_BLOCK_MS` / `BIG_MAX_TOTAL_MS`; the old code fails TWBIG-01 with a 16.6 s block), test/store.test.js ST-23.
Probe re-run (run2.js on mirrors of both trees): 179 / 183 before and after. I2-huge passes on both (its limit is 60 s).
J2-journal-persists-after-big-import fails on both: it reads the device-wide journal key `trellis-twb-undo-v1`, which
red team R11-05 replaced with one key per workspace (`trellis-twb-undo-v2:<workspace>`); TWBIG-01 checks that key.

Left: the "Before import" snapshot is still one block of about 150 ms on a 5,000-task library (a JSON copy of all of it),
and re-importing 5,000 tasks takes 4–5 s (a slower update path through the same slices).
