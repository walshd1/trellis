Taskwarrior: Coverage 93.4% (incl. partial 94.7%), rows 227, Present 212, Partial 6, Missing 7, Different 2, N/A 0, Native 0; bugs 8

# Full benchmark: Trellis vs Taskwarrior 3 (round 10)

- **Tool:** Taskwarrior 3.x with taskwarrior-tui, Timewarrior (on-modify hook), the TaskChampion sync server and Bugwarrior. Behaviour only; no Taskwarrior code was read.
- **Source basis:** docs. The man pages `task.1.in`, `taskrc.5.in`, `task-color.5.in` and `task-sync.5.in` were fetched again from raw.githubusercontent.com (GothenburgBitFactory/taskwarrior, develop; saved in `src/`). taskwarrior-tui, Timewarrior and Bugwarrior from product knowledge (their sites were not fetched).
- **Date:** 2026-12-01. **Trellis commit:** `19884b22` (frozen copy `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench/r10/taskwarrior-zettel/trellis`, no .git).
- **Previous report:** docs/benchmarks/FULL-TASKWARRIOR.md, round 3 (0d7ee76): 96.6% / 97.8% on 205 rows, followed by the builders' round-3 fixes and round-4 claims (rows 19, 47, 106, 194, 203).
- **New since round 3:** a Taskwarrior-style command line and terminal UI (`trellis`, server/src/cli.js, docs/cli.md). I tested it with real runs: a real Trellis Sync server process from the copy, the real `node server/src/cli.js` as a subprocess (`$EDITOR` round trip, piped and pseudo-terminal input), and `trellis tui` driven through a real pseudo-terminal (python `pty`).
- **How the tests ran (single runner `./run-all.sh`):**
  - `cli-test.js` (+ `tui-drive.py`): 55 CLI / TUI checks against the server process.
  - `server-test.js`: 13 checks against a server process with local fake APIs (GitHub, Bugzilla, a hook receiver); encryption with the app's own `Keyring`.
  - `webdav-test.js`: the app's WebDAV sync transport against a local WebDAV server (two devices).
  - `sync-pwa-test.js`: two browser devices syncing through the server (offline edit, per-field merge), and the PWA build (`node scripts/build-web.js pwa` → dist/web-pwa) served on http://localhost.
  - `tw-browser.js`: Playwright Chromium on file://, en-US, 1280×860, clock pinned to Monday 2026-11-16 10:00, every outside request blocked, `ACT.examples()` loaded; real keyboard / mouse / file inputs where the row is about UI. A page error fails every check of that section (none occurred).
  - Lazy modules (reports, timers, statistics, shortcuts, importers) were reached by normal first use (navigating to the page); `Lazy.load("importers")` / `Lazy.load("taskwarrior")` were called only before tests that call those modules' API directly.
  - `gen.py` builds `results-taskwarrior.json` and the tables and stops if a Present row cites a test that did not run or failed (a failing test may only be cited when the gap note names it).
  - Totals across all suites: 417 checks, 396 pass. Every failing check is a gap or a bug below.
- **Mapping rules:** as in rounds 1–3 (a saved filter with views = custom report, a context = filter context, the drawer = `task edit`, plug-ins / REST / webhooks = scripting). A row is Present when the app **or** the CLI delivers it, and the gap note says which. Rows 122–123 (aliases, rc overrides) were N/A because there was no command line; there is one now, so they count.
- **Checklist:** the 205 rows of rounds 1–3 plus 22 CLI rows (206–227) for what a Taskwarrior user expects at a terminal. No rows removed.

## Score

| Status | Count |
|---|---|
| Present | 212 |
| Partial | 6 |
| Missing | 7 |
| Different by design | 2 |
| N/A (web) | 0 |
| Native — not testable here | 0 |
| **Total rows** | **227** |
| **Coverage** = Present ÷ (all − N/A − Native) | 212 ÷ 227 = **93.4%** |
| **Coverage incl. partial** | (212 + 0.5 × 6) ÷ 227 = **94.7%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Attributes | 19 | 17 | 1 | 0 | 1 | 0 | 0 | 89% | 92% |
| UDAs | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Filters | 22 | 20 | 2 | 0 | 0 | 0 | 0 | 91% | 95% |
| Virtual tags | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Dates | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Recurrence | 10 | 9 | 1 | 0 | 0 | 0 | 0 | 90% | 95% |
| Urgency | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Commands | 23 | 21 | 0 | 2 | 0 | 0 | 0 | 91% | 91% |
| Reports | 20 | 20 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Custom reports | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Colours | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Hooks | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Import / export | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Sync | 8 | 7 | 0 | 0 | 1 | 0 | 0 | 88% | 88% |
| Data management | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| taskwarrior-tui | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Timewarrior | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Bugwarrior | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| CLI (added) | 22 | 15 | 2 | 5 | 0 | 0 | 0 | 68% | 73% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test ✓/✗) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Attributes | A task has a free-text description | T1 | **Present** | TW-001 ✓, C-add ✓ |  |
| 2 | Attributes | Projects nest (Home.Garden) and project:Home also matches sub-projects | T1 | **Present** | TW-002 ✓, C-filters ✓ | CLI `add … project:Home.Garden` makes a top-level 'Garden' instead (bug). |
| 3 | Attributes | Tags with +tag / -tag on add, modify and in filters | T1 | **Partial** | TW-003b ✓, C-add ✓, C-modify ✓, C-filters ✓, TW-003 ✗ | CLI: all three work. App search box and saved filters: +tag is a tag but -tag is read as 'title does not contain', so `+outdoor -weekend` silently keeps weekend tasks (TW-003 fails); `-#tag` works. |
| 4 | Attributes | Priority H / M / L / none | T1,R5 | **Present** | TW-004 ✓, C-add ✓ | Six Trellis levels; H = High and above. |
| 5 | Attributes | Due date and time | T1 | **Present** | TW-005 ✓, C-add ✓ |  |
| 6 | Attributes | scheduled: date work can start; feeds +READY and urgency | T1 | **Present** | TW-006 ✓ | Mapped to the planned date. |
| 7 | Attributes | wait: hidden from reports until the date; +WAITING | T1 | **Present** | TW-007 ✓, TW-064 ✓, C-reports ✓ | Start (defer) date. |
| 8 | Attributes | until: the task expires at the date | T1 | **Present** | TW-008 ✓ | Expired → Trash (or archive), with Undo. |
| 9 | Attributes | start / stop make a task active; several can be active | T1 | **Present** | TW-009 ✓, C-start-stop ✓ | CLI: `+ACTIVE` lists only the first started task (bug). |
| 10 | Attributes | end: completion time stamp | T1 | **Present** | TW-010 ✓, C-done-completed ✓ |  |
| 11 | Attributes | entry / modified time stamps, filterable | T1 | **Present** | TW-011 ✓, C-info ✓ |  |
| 12 | Attributes | depends: a task depends on others (inverse kept) | T1 | **Present** | TW-012 ✓ |  |
| 13 | Attributes | Blocked tasks leave ready lists until their blockers are done | T1,T4 | **Present** | TW-013 ✓ |  |
| 14 | Attributes | recur / mask / imask / parent: a template with child instances | T6 | **Different by design** | TW-089 ✗, TW-088 ✓ | One live task carries the rule; the next one is made on completion (or N ahead). Same goal, no template record. |
| 15 | Attributes | Annotations: time-stamped notes on a task | T1 | **Present** | TW-015 ✓, C-annotate ✓ |  |
| 16 | Attributes | A UUID per task, stable across replicas | T1 | **Present** | TW-016 ✓, C-export ✓ | 16-character ids; export gives RFC-4122 uuids. |
| 17 | Attributes | Short working-set ids (1, 2, 3) used in commands | T1 | **Present** | TW-017 ✓, C-ids-stable ✓ | App: opt-in row numbers. CLI: Taskwarrior-style working set. |
| 18 | Attributes | Status values pending / completed / deleted / waiting / recurring | T1 | **Present** | TW-018 ✓, C-done-completed ✓ |  |
| 19 | Attributes | Unknown attributes survive import, modify and export | T5 | **Present** | TW-019 ✓, TW-169 ✓ | Plug-in `uda` namespace not re-probed this round (builders' UDA tests only). |
| 20 | UDAs | UDA of type string | T5 | **Present** | TW-020 ✓ | Global properties. |
| 21 | UDAs | UDA of type numeric | T5 | **Present** | TW-021 ✓ |  |
| 22 | UDAs | UDA of type date | T5 | **Present** | TW-022 ✓ |  |
| 23 | UDAs | UDA of type duration (1h30m, PT1H30M) | T5 | **Present** | TW-023 ✓ |  |
| 24 | UDAs | UDA of type uuid (reference to another task) | T5 | **Present** | TW-024 ✓ | Relation property type. |
| 25 | UDAs | uda.X.values: allowed values, sorted in list order | T5 | **Present** | TW-025 ✓ |  |
| 26 | UDAs | uda.X.default applied on add | T5 | **Present** | TW-026 ✓ |  |
| 27 | UDAs | uda.X.label: column heading | T5 | **Present** | TW-027 ✓ |  |
| 28 | UDAs | UDAs are global: on every task and report | T5 | **Present** | TW-028 ✓ |  |
| 29 | UDAs | Filter on a UDA with modifiers (size.is:large, points.over:5, client.any:) | T5 | **Present** | TW-029 ✓ |  |
| 30 | UDAs | UDA columns and sort in reports | T5 | **Present** | TW-030 ✓ |  |
| 31 | UDAs | uda.X.indicator and colours per UDA value | T5,T8 | **Present** | TW-031 ✓ |  |
| 32 | Filters | Bare words search description and annotations | T2 | **Present** | TW-032 ✓, C-search-annotation ✓ |  |
| 33 | Filters | Quoted phrase | T2 | **Present** | TW-033 ✓ |  |
| 34 | Filters | Regular expressions /fo+/ | T2 | **Present** | TW-034 ✓ |  |
| 35 | Filters | attr.before / after / under / over on dates and priority | T2 | **Present** | TW-035 ✓, C-filters ✓ |  |
| 36 | Filters | attr.by (inclusive) | T2 | **Present** | TW-036 ✓ |  |
| 37 | Filters | attr.none / attr.any | T2 | **Present** | TW-037 ✓ |  |
| 38 | Filters | attr.is / attr.isnt (exact) | T2 | **Present** | TW-038 ✓ | project.is: is the project alone, as in Taskwarrior. |
| 39 | Filters | attr.has / attr.hasnt (substring) | T2 | **Present** | TW-039 ✓ |  |
| 40 | Filters | attr.startswith / attr.endswith | T2 | **Present** | TW-040 ✓ |  |
| 41 | Filters | attr.word / attr.noword | T2 | **Present** | TW-041 ✓ |  |
| 42 | Filters | Modifiers on any attribute | T2 | **Present** | TW-042 ✓ |  |
| 43 | Filters | and / or, with and binding tighter | T2 | **Present** | TW-043 ✓, C-filters ✓ |  |
| 44 | Filters | Negation (! / not) of a term, also of +VIRTUAL | T2 | **Present** | TW-044 ✓ |  |
| 45 | Filters | Negating a parenthesised group !( … ) | T2 | **Present** | TW-045 ✓ |  |
| 46 | Filters | xor | T2 | **Present** | TW-046 ✓ |  |
| 47 | Filters | = approximate vs == exact, != / !== | T2 | **Present** | TW-047 ✓ |  |
| 48 | Filters | Parentheses for precedence | T2 | **Partial** | TW-048b ✓, C-filters ✓, TW-048 ✗ | Works in the CLI and the field dialect. In the app's search box `( +work or +errand )`, `(paint or report)` and `( +work or +errand ) and priority:M` match nothing, silently (bug); the same group in a saved filter works, while `(#work OR #errand)` works in the box and fails as a saved filter. |
| 49 | Filters | ID ranges and lists (1-5,8), UUID and short-UUID filters | T2 | **Present** | TW-049b ✓, TW-049c ✓, TW-181 ✓, C-ranges ✓ | App `id:` needs the whole id (no prefix, TW-049 fails); the CLI takes `uuid:<prefix>`. |
| 50 | Filters | A report's filter combined with the command-line filter | T2 | **Present** | TW-050 ✓ |  |
| 51 | Filters | Named dates in filters (due.before:eom) | T2,T3 | **Present** | TW-051 ✓ |  |
| 52 | Filters | status:pending / completed / deleted | T2 | **Partial** | TW-058 ✓, C-done-completed ✓, TW-052 ✗ | CLI takes Taskwarrior status words. The app refuses `status:pending` ('Unknown status') and only knows its own statuses; +PENDING / +COMPLETED work. |
| 53 | Filters | limit:N / limit:page | T2 | **Present** | TW-053 ✓, TW-053b ✓, C-limit ✓ |  |
| 54 | Virtual tags | +ACTIVE | T2 | **Present** | TW-054 ✓, C-start-stop ✓ | CLI lists only the first of several started tasks (bug). |
| 55 | Virtual tags | +ANNOTATED | T2 | **Present** | TW-055 ✓ |  |
| 56 | Virtual tags | +BLOCKED / +UNBLOCKED | T2 | **Present** | TW-056 ✓ |  |
| 57 | Virtual tags | +BLOCKING | T2 | **Present** | TW-057 ✓ |  |
| 58 | Virtual tags | +PENDING / +COMPLETED / +DELETED | T2 | **Present** | TW-058 ✓, C-virtual-tags ✗ | CLI: `trellis all +COMPLETED` / `+DELETED` find nothing (bug, C-virtual-tags fails); `status:completed` works. |
| 59 | Virtual tags | +DUE, +TODAY, +TOMORROW, +YESTERDAY | T2 | **Present** | TW-059 ✓ |  |
| 60 | Virtual tags | +WEEK / +MONTH / +QUARTER / +YEAR | T2 | **Present** | TW-060 ✓ |  |
| 61 | Virtual tags | +OVERDUE | T2 | **Present** | TW-061 ✓, C-filters ✓ |  |
| 62 | Virtual tags | +PROJECT / +PRIORITY / +TAGGED | T2 | **Present** | TW-062 ✓ |  |
| 63 | Virtual tags | +READY | T2,T4 | **Present** | TW-063 ✓ |  |
| 64 | Virtual tags | +SCHEDULED / +WAITING / +UNTIL | T2 | **Present** | TW-064 ✓, TW-008 ✓ |  |
| 65 | Virtual tags | +INSTANCE / +TEMPLATE / +PARENT / +CHILD | T2 | **Present** | TW-065 ✓ |  |
| 66 | Virtual tags | +LATEST | T2 | **Present** | TW-066 ✓ |  |
| 67 | Virtual tags | +UDA / +ORPHAN | T2 | **Present** | TW-067 ✓, TW-067b ✓ |  |
| 68 | Virtual tags | Adding a virtual tag as a tag is refused | T2 | **Present** | TW-068 ✓ |  |
| 69 | Dates | Exact dates and ISO-8601 (with Z, compact form) | T3 | **Present** | TW-069 ✓, TW-080 ✓ |  |
| 70 | Dates | now / today / yesterday / tomorrow | T3 | **Present** | TW-070 ✓ |  |
| 71 | Dates | Weekday names = next occurrence | T3 | **Present** | TW-071 ✓ |  |
| 72 | Dates | Ordinal day numbers (23rd) | T3 | **Present** | TW-072 ✓ |  |
| 73 | Dates | Durations as offsets (3wks, 1day, 9hrs, P1W) | T3 | **Present** | TW-073 ✓ |  |
| 74 | Dates | sow / soww / som / soq / soy (start of the current period) | T3 | **Present** | TW-074 ✓ |  |
| 75 | Dates | eow / eoww / eom / eoq / eoy / eod | T3 | **Present** | TW-075 ✓ |  |
| 76 | Dates | later / someday = 9999-12-30 | T3 | **Present** | TW-076 ✓ |  |
| 77 | Dates | Holiday names (easter, goodfriday, pentecost …) | T3 | **Present** | TW-077 ✓ |  |
| 78 | Dates | Date arithmetic in input (eom+2d) | T3 | **Present** | TW-078 ✓, C-modify ✓ |  |
| 79 | Dates | Times of day (monday 3pm) | T3 | **Present** | TW-079 ✓ |  |
| 80 | Dates | dateformat and per-report date formats | T8 | **Present** | TW-080 ✓, TW-150 ✓ |  |
| 81 | Dates | weekstart and week numbers | T8 | **Present** | TW-081 ✓ |  |
| 82 | Dates | Relative dates and age in reports | T4 | **Present** | TW-082 ✓, C-next-table ✓ |  |
| 83 | Recurrence | daily / weekly / monthly / yearly and N-intervals | T6 | **Present** | TW-083 ✓ |  |
| 84 | Recurrence | weekdays | T6 | **Present** | TW-084 ✓ |  |
| 85 | Recurrence | Synonyms biweekly / fortnight / quarterly / semiannual / biannual | T6 | **Present** | TW-085 ✓ |  |
| 86 | Recurrence | Sub-day periods (hourly, 4h) | T6 | **Present** | TW-086 ✓ |  |
| 87 | Recurrence | until: end of the series | T6 | **Present** | TW-087 ✓ |  |
| 88 | Recurrence | recurrence.limit: N instances made ahead | T6 | **Present** | TW-088 ✓ | Per series, opt-in. |
| 89 | Recurrence | The next instance keeps wait / scheduled offsets from due | T6 | **Partial** | TW-089 ✗ | Wait (start) moves with due; scheduled (planned) stays on the old date (2026-11-14 for a 2026-12-16 occurrence). Bug. |
| 90 | Recurrence | Change the series vs one instance (skip, edit rule) | T6 | **Present** | TW-090 ✓ |  |
| 91 | Recurrence | recurring report | T4 | **Present** | TW-091 ✓ |  |
| 92 | Recurrence | Monthly on a day / last weekday | T6 | **Present** | TW-092 ✓ |  |
| 93 | Urgency | Urgency per task, shown as a column | T7 | **Present** | TW-093 ✓, TW-093b ✓, C-next ✓ |  |
| 94 | Urgency | Reports sorted by urgency | T7 | **Present** | TW-094 ✓, C-next ✓ |  |
| 95 | Urgency | Built-in coefficients (priority 6/3.9/1.8, tags 0.8 for one, blocking 8, blocked -5, waiting -3 …) | T7 | **Present** | TW-095 ✓, C-urgency-coefs ✓ |  |
| 96 | Urgency | Due term scaled from 14 days ahead to 7 overdue | T7 | **Present** | TW-096 ✓ |  |
| 97 | Urgency | Age term with a maximum | T7 | **Present** | TW-097 ✓ |  |
| 98 | Urgency | Per-tag / project / keyword coefficients | T7 | **Present** | TW-098 ✓ |  |
| 99 | Urgency | Per-UDA-value coefficients | T7 | **Present** | TW-099 ✓ |  |
| 100 | Urgency | urgency.inherit | T7 | **Present** | TW-100 ✓ |  |
| 101 | Urgency | Filter on urgency | T7 | **Present** | TW-101 ✓ |  |
| 102 | Urgency | The 'next' tag boosts urgency by 15 | T7 | **Present** | TW-102 ✓ |  |
| 103 | Commands | add with inline attributes (project:, +tag, due:, priority:) | T1 | **Present** | C-add ✓, TW-103 ✗ | Exact Taskwarrior syntax in the CLI. The app's quick add has its own syntax and keeps `project:Home due:friday priority:H` in the title in every mode (TW-103 fails). |
| 104 | Commands | modify one task | T1 | **Present** | TW-104 ✓, C-modify ✓, C-modify-title ✓ |  |
| 105 | Commands | modify many tasks matched by a filter | T1 | **Present** | TW-105 ✓, C-ids-modify ✓, C-filter-modify ✗ | App: select then bulk bar. CLI: id lists only; `trellis +bulk modify …` is refused ('needs task ids'), C-filter-modify fails. |
| 106 | Commands | Bulk confirmation | T8 | **Present** | TW-106 ✓, C-bulk-confirm ✓ |  |
| 107 | Commands | annotate / denotate | T1 | **Present** | TW-107 ✓, C-annotate ✓, C-tui-annotate ✓ | CLI: after a denotate, `undo` fails with 'comment not found' and stays stuck (bug 5). |
| 108 | Commands | append / prepend to the description | T1 | **Present** | TW-108 ✓ | App title edit only; no CLI append / prepend (C-append fails). |
| 109 | Commands | done | T1 | **Present** | TW-109 ✓, C-ids-stable ✓, C-recurring-done ✓ |  |
| 110 | Commands | delete and purge | T1 | **Present** | TW-110 ✓, C-delete ✓ | CLI has no purge. |
| 111 | Commands | start / stop | T1 | **Present** | TW-111 ✓, C-start-stop ✓, C-tui-start ✓ |  |
| 112 | Commands | duplicate | T1 | **Present** | TW-112 ✓ | App only; no CLI command (C-duplicate fails). |
| 113 | Commands | log: add a finished task | T1 | **Present** | TW-113 ✓, C-log ✓ |  |
| 114 | Commands | edit all fields at once in $EDITOR | T1 | **Present** | C-edit ✓, TW-114 ✓ | Real $EDITOR round trip in the CLI; the drawer in the app. |
| 115 | Commands | undo: multi-level | T1 | **Present** | TW-115 ✓, C-undo ✓, C-undo-multi ✓, C-tui-undo ✓ |  |
| 116 | Commands | information: all attributes plus history | T4 | **Present** | TW-116 ✓, C-info ✓ |  |
| 117 | Commands | count | T4 | **Present** | TW-117 ✓ | Sidebar counts; no `trellis count` (C-count fails). |
| 118 | Commands | context define / list / none | T9 | **Present** | TW-118 ✓ | App only; no `trellis context` (C-context fails). |
| 119 | Commands | Context read filter on every report | T9 | **Present** | TW-119 ✓ |  |
| 120 | Commands | Context write filter on new tasks | T9 | **Present** | TW-120 ✓ |  |
| 121 | Commands | Context defined by any filter | T9 | **Present** | TW-121 ✓ |  |
| 122 | Commands | User-defined command aliases (alias.rm=delete) | T8 | **Missing** | C-user-alias ✗ | Was N/A (no command line). The CLI has fixed aliases (ls, rm, mod …) but no way to define one. |
| 123 | Commands | rc.<name>:<value> overrides and rc include files | T8 | **Missing** | C-rc-override ✗ | Was N/A. `trellis rc.defaultwidth:40 list` reads rc.… as a filter word: 'No matches'. Only --width and env vars. |
| 124 | Commands | config / show settings | T8 | **Present** | TW-124 ✓ | `trellis config` shows only the server and key state. |
| 125 | Commands | Scripting helpers and JSON for scripts | T10 | **Present** | S-173 ✓, C-next ✓, C-export ✓ | REST API, `--json` on every CLI read, export. |
| 126 | Reports | next: most urgent actionable tasks | T4 | **Present** | TW-126 ✓, C-next ✓ |  |
| 127 | Reports | list / minimal / long variants | T4 | **Present** | TW-127 ✓, C-reports ✓ |  |
| 128 | Reports | all, including completed and deleted | T4 | **Present** | C-delete ✓, TW-128 ✗ | CLI `all` includes deleted tasks; the app's All view leaves them in the Trash (TW-128 fails). |
| 129 | Reports | ready | T4 | **Present** | TW-129 ✓, TW-063 ✓ |  |
| 130 | Reports | blocked / unblocked / blocking | T4 | **Present** | TW-130 ✓, TW-056 ✓ |  |
| 131 | Reports | waiting report | T4 | **Present** | TW-131 ✓, C-reports ✓ | App Upcoming shows the near ones; CLI `waiting` lists all. |
| 132 | Reports | completed | T4 | **Present** | TW-132 ✓, C-done-completed ✓ |  |
| 133 | Reports | overdue | T4 | **Present** | TW-133 ✓, C-filters ✓ |  |
| 134 | Reports | active | T4 | **Present** | TW-134 ✓ |  |
| 135 | Reports | newest / oldest | T4 | **Present** | TW-135 ✓ |  |
| 136 | Reports | projects with counts | T4 | **Present** | TW-136 ✓, C-projects-tags ✓ |  |
| 137 | Reports | tags with counts | T4 | **Present** | TW-137 ✓, C-projects-tags ✓ |  |
| 138 | Reports | summary: per-project % complete | T4 | **Present** | TW-138 ✓ | App only (C-calendar: no CLI summary). |
| 139 | Reports | burndown daily / weekly / monthly | T4 | **Present** | TW-139 ✓ | App only. |
| 140 | Reports | history (added / completed / deleted per period) | T4 | **Present** | TW-140 ✓ | App only. |
| 141 | Reports | ghistory (graphical) | T4 | **Present** | TW-141 ✓ | App only. |
| 142 | Reports | calendar | T4 | **Present** | TW-142 ✓ | App only. |
| 143 | Reports | timesheet | T4 | **Present** | TW-143 ✓ |  |
| 144 | Reports | stats | T4 | **Present** | TW-144 ✓ | App only. |
| 145 | Reports | udas report | T4 | **Present** | TW-145 ✓ |  |
| 146 | Custom reports | Named report with its own filter | T4 | **Present** | TW-146 ✓ |  |
| 147 | Custom reports | Choose columns | T4 | **Present** | TW-147 ✓ |  |
| 148 | Custom reports | Multi-key sort with direction | T4 | **Present** | TW-148 ✓ |  |
| 149 | Custom reports | Custom column labels | T4 | **Present** | TW-149 ✓ |  |
| 150 | Custom reports | Column formats (count, relative …) | T4 | **Present** | TW-150 ✓ |  |
| 151 | Custom reports | A report can ignore the context | T4,T9 | **Present** | TW-151 ✓ |  |
| 152 | Custom reports | Annotations under the description | T4 | **Present** | TW-152 ✓ |  |
| 153 | Custom reports | Grouping / break lines | T4 | **Present** | TW-153 ✓ |  |
| 154 | Colours | color.tag.X | T8 | **Present** | TW-154 ✓ |  |
| 155 | Colours | color.project.X | T8 | **Present** | TW-155 ✓ |  |
| 156 | Colours | color.keyword.X | T8 | **Present** | TW-156 ✓ |  |
| 157 | Colours | State colours (due, overdue, active, blocked …) | T8 | **Present** | TW-157 ✓ | CLI too: overdue red, due today yellow, started green. |
| 158 | Colours | Rule precedence and merge | T8 | **Present** | TW-158 ✓ |  |
| 159 | Colours | Colour themes | T8 | **Present** | TW-159 ✓ |  |
| 160 | Colours | Calendar colours | T8 | **Present** | TW-160 ✓ |  |
| 161 | Hooks | on-launch | T10 | **Present** | TW-161 ✓ |  |
| 162 | Hooks | on-add can inspect, change or reject | T10 | **Present** | TW-162 ✓, S-162 ✓ |  |
| 163 | Hooks | on-modify gets old and new, can change or reject | T10 | **Present** | TW-163 ✓, S-163 ✓ |  |
| 164 | Hooks | on-exit | T10 | **Present** | TW-164 ✓ |  |
| 165 | Hooks | Hooks in any language via JSON | T10 | **Present** | S-165 ✓ | JSON over HTTP to any URL. |
| 166 | Hooks | Extension ecosystem | T10 | **Present** | TW-166 ✓ |  |
| 167 | Import / export | task export: JSON array | T5 | **Present** | TW-167 ✓, C-export ✓ |  |
| 168 | Import / export | Import a Taskwarrior export | T5 | **Present** | TW-168 ✓ | App only (no `trellis import`, C-import fails). |
| 169 | Import / export | Lossless round trip | T5 | **Present** | TW-169 ✓ |  |
| 170 | Import / export | Re-import updates by UUID | T5 | **Present** | TW-170 ✓ |  |
| 171 | Import / export | Import from other tools | T5 | **Present** | TW-171 ✓ |  |
| 172 | Import / export | Export for other tools (CSV, iCal) | T5 | **Present** | TW-172 ✓ |  |
| 173 | Sync | Self-hosted sync server | T11 | **Present** | S-173 ✓ |  |
| 174 | Sync | Client-side encryption | T11 | **Present** | S-174 ✓ | Server stores no plaintext; CLI decrypts with the passphrase. |
| 175 | Sync | Per-property conflict resolution | T11 | **Present** | S-175 ✓, S-175b ✓, SYNC-TW-175 ✓ |  |
| 176 | Sync | Offline work, sync later | T11 | **Present** | SYNC-TW-176 ✓ |  |
| 177 | Sync | Several replicas | T11 | **Present** | S-177 ✓, SYNC-TW-177 ✓ |  |
| 178 | Sync | Other backends (folder, WebDAV, cloud drive) | T11 | **Present** | WEBDAV-178 ✓, TW-178 ✓ | WebDAV (app / PWA builds) exchanged a task between two devices through a local WebDAV server; Drive and native folder transports not run. |
| 179 | Sync | Manual and automatic sync | T11 | **Present** | TW-179 ✓, SYNC-TW-177 ✓ |  |
| 180 | Sync | Legacy Taskserver certificates | T11 | **Different by design** | S-173 ✓ | Token auth instead of client certificates. |
| 181 | Data management | gc: renumber the working set | T1 | **Present** | TW-181 ✓, C-ids-stable ✓ |  |
| 182 | Data management | Several task databases | T8 | **Present** | TW-182 ✓ |  |
| 183 | Data management | Backups | T8 | **Present** | TW-183 ✓ |  |
| 184 | taskwarrior-tui | j / k navigation and a details view | TUI | **Present** | C-tui-jk ✓, C-tui-detail ✓, TW-184 ✓ | Real terminal UI (`trellis tui`) and the app. |
| 185 | taskwarrior-tui | a add, m modify, A annotate | TUI | **Present** | C-tui-add ✓, C-tui-modify ✓, C-tui-annotate ✓, TW-185 ✓ |  |
| 186 | taskwarrior-tui | d done, x delete, s start/stop, u undo | TUI | **Present** | C-tui-done ✓, C-tui-delete ✓, C-tui-start ✓, C-tui-undo ✓, TW-186 ✓ | trellis tui: U is undo, u refresh. |
| 187 | taskwarrior-tui | Live filter with / and the filter language | TUI | **Present** | C-tui-filter ✓, TW-187 ✓ |  |
| 188 | taskwarrior-tui | Switch context from the keyboard | TUI | **Present** | TW-188 ✓ | App only; trellis tui has no contexts. |
| 189 | taskwarrior-tui | Multi-select and bulk actions | TUI | **Present** | TW-189 ✓ | App only. |
| 190 | taskwarrior-tui | Switch report from the keyboard | TUI | **Present** | C-tui-reports ✓, TW-190 ✓ |  |
| 191 | taskwarrior-tui | Calendar view | TUI | **Present** | TW-191 ✓ | App only. |
| 192 | taskwarrior-tui | Details pane beside the list | TUI | **Present** | C-tui-detail ✓, TW-192 ✓ |  |
| 193 | taskwarrior-tui | Help overlay (?) | TUI | **Present** | C-tui-help ✓, TW-193 ✓ |  |
| 194 | taskwarrior-tui | User shortcuts 1–9 that run scripts | TUI | **Present** | TW-194 ✓ | App only. |
| 195 | taskwarrior-tui | Vim-style bindings | TUI | **Present** | TW-195 ✓, C-tui-jk ✓ |  |
| 196 | Timewarrior | start/stop records a time interval | TW | **Present** | TW-196 ✓ |  |
| 197 | Timewarrior | Tags / project carried into time records | TW | **Present** | TW-197 ✓ |  |
| 198 | Timewarrior | Day / week / month summaries | TW | **Present** | TW-198 ✓ |  |
| 199 | Timewarrior | Add or edit time afterwards | TW | **Present** | TW-199 ✓ |  |
| 200 | Timewarrior | Intervals with exact start and end | TW | **Present** | TW-200 ✓ |  |
| 201 | Timewarrior | Tracking without a task | TW | **Present** | TW-201 ✓ |  |
| 202 | Bugwarrior | Pull my issues from trackers into tasks | BW | **Present** | S-202 ✓ | Local fake GitHub. |
| 203 | Bugwarrior | Breadth of services (~25) | BW | **Present** | S-203 ✓, S-203b ✓ | 23 types; Bugzilla probed with a local fake. |
| 204 | Bugwarrior | Closed upstream → completed; URL and number kept | BW | **Present** | S-204 ✓ |  |
| 205 | Bugwarrior | Scheduled pulls | BW | **Present** | S-205 ✓ |  |
| 206 | CLI (added) | Log in without the token on the command line; config 0600 | CLI | **Present** | C-login ✓ |  |
| 207 | CLI (added) | `task` with no command shows next, most urgent first, as a table | T4 | **Present** | C-next ✓, C-next-table ✓ |  |
| 208 | CLI (added) | Built-in reports list / waiting / someday / completed / all / projects / tags | T4 | **Present** | C-reports ✓, C-projects-tags ✓, C-done-completed ✓, C-delete ✓ |  |
| 209 | CLI (added) | Filter terms before the command (project:, +tag, -tag, due.before:, priority:, words, +VIRTUAL, ( or ), limit:) | T2 | **Present** | C-filters ✓, C-limit ✓, C-search-annotation ✓ |  |
| 210 | CLI (added) | Working-set ids stay stable until the next report; ranges and lists | T1 | **Present** | C-ids-stable ✓, C-ranges ✓ |  |
| 211 | CLI (added) | add / log with Taskwarrior modifications, project:A.B nesting | T1 | **Partial** | C-add ✓, C-log ✓, C-add-dotted-project ✗ | project:Home.Garden creates a top-level project 'Garden' (hierarchy lost, C-add-dotted-project fails). |
| 212 | CLI (added) | <ids> done / delete / modify / annotate / denotate | T1 | **Present** | C-ids-stable ✓, C-delete ✓, C-modify ✓, C-annotate ✓ |  |
| 213 | CLI (added) | <filter> modify (no ids: every task the filter matches) | T1 | **Missing** | C-filter-modify ✗ | 'modify needs task ids'. |
| 214 | CLI (added) | start / stop add tracked time; several started tasks | T1 | **Partial** | C-start-stop ✓, C-several-active ✗ | Both tasks are started (urgency counts both) but `+ACTIVE` lists only the first. |
| 215 | CLI (added) | <id> edit in $EDITOR | T1 | **Present** | C-edit ✓ |  |
| 216 | CLI (added) | undo, several steps | T1 | **Present** | C-undo ✓, C-undo-multi ✓ |  |
| 217 | CLI (added) | export in Taskwarrior's JSON format | T5 | **Present** | C-export ✓ |  |
| 218 | CLI (added) | <id> info with urgency terms and annotations | T4 | **Present** | C-info ✓, C-urgency-coefs ✓ |  |
| 219 | CLI (added) | Confirmation before changing more than 3 tasks | T8 | **Present** | C-bulk-confirm ✓ |  |
| 220 | CLI (added) | --json output for scripts | T10 | **Present** | C-next ✓, C-reports ✓ |  |
| 221 | CLI (added) | Encrypted sync data read and written by the CLI | T11 | **Present** | S-174 ✓ |  |
| 222 | CLI (added) | Task text cannot send terminal escape codes | CLI | **Present** | C-escape ✓ |  |
| 223 | CLI (added) | Full-screen TUI starts in the alternate screen and restores the terminal on quit | TUI | **Present** | C-tui-start ✓, C-tui-quit-restores ✓ |  |
| 224 | CLI (added) | count / append / prepend / duplicate / purge commands | T1,T4 | **Missing** | C-count ✗, C-append ✗, C-duplicate ✗ | None of them exist in the CLI ('No matches'). |
| 225 | CLI (added) | context commands in the CLI | T9 | **Missing** | C-context ✗ |  |
| 226 | CLI (added) | calendar / summary / burndown / history / stats in the CLI | T4 | **Missing** | C-calendar ✗ |  |
| 227 | CLI (added) | import in the CLI | T5 | **Missing** | C-import ✗ |  |

## Changed vs previous report (round 3 + builder claims)

| # | Feature | Round 3 | Round 10 | Why |
|---|---|---|---|---|
| 3 | +tag / -tag | Present | **Partial** | The app's search box and saved filters read `-tag` as "title does not contain"; `+outdoor -weekend` keeps weekend tasks (TW-003). CLI fine. |
| 48 | Parentheses | Present | **Partial** | `( +work or +errand )`, `(paint or report)` match nothing in the search box, silently (TW-048). Works in the CLI and the field dialect. |
| 52 | status:pending / completed / deleted | Present | **Partial** | The app refuses Taskwarrior status words ("Unknown status 'pending'", TW-052); the CLI takes them. |
| 89 | Recurrence keeps offsets | Present | **Partial** | The next occurrence keeps the old planned (scheduled) date, so next month's task shows in Today at once (TW-089, bug 1). |
| 19, 47, 106, 194, 203 | Orphan UDAs, = vs ==, bulk confirmation, user shortcuts, Bugwarrior breadth | Partial | **Present** | Builder claims verified: TW-019/169, TW-047, TW-106, TW-194 (Alt+1 runs a script on the selection), S-203/S-203b (23 source types, Bugzilla against a fake). |
| 122, 123 | Aliases, rc overrides | N/A | **Missing** | There is now a CLI, and it has neither user aliases nor rc overrides (C-user-alias, C-rc-override). |
| 206–227 | CLI rows | — | added | 15 Present, 2 Partial, 5 Missing (see the table). |

Probe corrections against earlier rounds: `sow / som / soq / soy` mean the start of the **current** week / month / quarter / year in task(1) ("Start of current week … month, quarter and year"), which is what Trellis does; `project.is:X` excludes sub-projects, as in Taskwarrior.

## Bugs

| # | Severity | Where | Steps | Expected | Actual |
|---|---|---|---|---|---|
| 1 | **High** | App, recurrence (js/core/engine.js complete) | A monthly task due 2026-11-16, planned 2026-11-14; complete it | Next occurrence due 2026-12-16, planned 2026-12-14 | Planned stays 2026-11-14, so the new occurrence is in Today (and +SCHEDULED) immediately, every month (TW-089; probe in `probe.js`) |
| 2 | Medium | App search box | Search `( +work or +errand )`, `(paint or report)` or `( +work or +errand ) and priority:M` | The tasks of either group | Nothing, no error. The same text as a saved filter works; `(#work OR #errand)` works in the box but returns nothing as a saved filter (TW-048) |
| 3 | Medium | App search box / saved filters | Search `+outdoor -weekend` | Outdoor tasks not tagged weekend | `-weekend` is read as a word, so weekend-tagged tasks stay (TW-003); `-#weekend` works |
| 4 | Medium | CLI | `trellis add Prune roses project:Home.Garden` (no such project yet) | Project Garden under Home (Taskwarrior's dotted hierarchy) | A top-level project "Garden" (C-add-dotted-project) |
| 5 | Medium | CLI undo journal | `trellis 3 modify priority:L`, `trellis 3 annotate keep this note`, `trellis 3 denotate keep`, `trellis undo` | The note comes back (or the denotate is skipped and the annotate / modify are undone) | "comment not found", and every later `trellis undo` fails the same way: the journal is stuck on the annotate entry, so the modify can no longer be undone (`cli-active-probe.sh`) |
| 6 | Low | CLI | Start two tasks, `trellis list +ACTIVE` | Both | Only the first (`activeId` = first key), although urgency counts both (C-several-active, `cli-active-probe.sh`) |
| 7 | Low | CLI | `trellis all +COMPLETED` / `+DELETED` | Done / deleted tasks | "No matches": the report tests an "open-looking" copy, so these virtual tags never match (C-virtual-tags); `status:completed` works |
| 8 | Low | App filters | `status:pending` / `status:completed` in the search box | Taskwarrior status words | "Unknown status 'pending'" (TW-052) |

Checked and sound: the CLI refuses `--token`, writes its config 0600, sanitises escape codes in task text (C-escape), asks before changing more than 3 tasks on a terminal (C-bulk-confirm), opens encrypted sync data only with the right passphrase (S-174); the server hook rejects / changes adds and modifies with the old copy (S-165); a scheduled source pull runs on its own (S-205).

## Prioritised gap list

| Rank | Gap (rows) | Size | Build hint |
|---|---|---|---|
| 1 | Repeat keeps the planned offset (89, bug 1) | S | In Engine.complete move `planned` by the same delta as `due`, like `start`. |
| 2 | Parentheses in the search box (48, bug 2) | S | Route `(`…`)` with `+tag` / words through the same compiler the saved filters use; one code path for box, saved filter and context. |
| 3 | `-tag` as a tag in filter queries (3, bug 3) | S | When a query holds a filter term, read `-word` like `+word` (tag negation), as `plusTerm` does for `+`. |
| 4 | CLI dotted projects (2, 211, bug 4) | S | In `projectId()` walk `A.B.C`, reusing or creating each level with `parentId`. |
| 5 | Filter-then-command in the CLI (105, 213) | S | When no ids are given, run the filter and use its tasks (with the >3 confirmation). |
| 6 | Taskwarrior status words in the app (52, bug 8) | S | Map pending/completed/deleted/waiting/recurring in `status:` as the CLI's STATUS_WORDS do. |
| 7 | CLI virtual-tag bugs (54, 58, 214; bugs 6–7) | S | Pass all started ids; test +COMPLETED / +DELETED on the real record. |
| 8 | Taskwarrior attribute syntax in quick add (103) | S–M | Accept `project:`, `due:`, `priority:`, `+tag` in every quick-add mode (the CLI's parseMods). |
| 9 | Missing CLI commands (224–227, 108, 110, 112, 117, 118, 168) | M | count, append, prepend, duplicate, purge, context, import (reuse the app importer in Node). |
| 10 | Text reports in the CLI (226, 138–144) | M | calendar, summary, burndown, history, stats from the data the CLI already loads. |
| 11 | User aliases and rc overrides (122, 123) | S | `alias.x=y` and `rc.key:value` / `rc.key=value` in a `~/.config/trellis/trellisrc`, plus command-line overrides. |
| 12 | Short-id prefixes in the app filter (49) | S | `id:` / `uuid:` with a unique prefix of 6+ characters. |
| 13 | Stuck CLI undo after denotate (bug 5) | S | Journal denotate (restore the comment on undo) and let undo skip an entry whose comment is already gone. |

## PWA column

No row is N/A or Native in this report. The PWA build was still checked (PWA-build ✓): it registers a service worker on http://localhost, reloads offline with its data, and declares a share target (GET, text only), a `web+trellis` protocol handler, window-controls-overlay and shortcuts; it declares no `file_handlers` and no `launch_handler`, although Chromium exposes `launchQueue`.

## Files

All in `/tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench/r10/taskwarrior-zettel/`: `run-all.sh` (single runner), `cli-test.js`, `tui-drive.py`, `server-test.js`, `webdav-test.js`, `sync-pwa-test.js`, `tw-browser.js`, `gen.py`, `rows_tw.py`, `probe.js`, `cli-active-probe.sh`, `results-taskwarrior.json` (row → status, tests → pass/fail + message), `tables-taskwarrior.md`, `out/*.json` and `out/*.log`, `src/` (man pages).
