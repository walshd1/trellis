Taskwarrior: Coverage 97.0% (incl. partial 97.4%), rows 230, Present 223, Partial 2, Missing 3, Different 2, N/A 0, Native 0; new bugs 6

# Full benchmark: Trellis vs Taskwarrior 3 (Round 11)

- **Tool:** Taskwarrior 3.x with taskwarrior-tui, Timewarrior, the TaskChampion sync server and Bugwarrior. Behaviour only; no Taskwarrior code was read.
- **Source basis:** docs and knowledge. The checklist, sources (T1–T11 = task(1), taskrc(5), task-color(5), task-sync(5) sections; TUI / TW / BW = taskwarrior-tui, Timewarrior, Bugwarrior docs) and round-10 statuses come from docs/benchmarks/FULL-TASKWARRIOR.md (round 10); the network is blocked this round, so nothing was fetched again.
- **Date:** 2026-12-03. **Round 11.** **Trellis commit:** `e00e7ca3` (branch feat/sync-and-native), frozen copy `scratchpad/fullbench11/a11-b/tree` (git archive + app/vendor).
- **Previous report:** round 10 (`19884b22`, 2026-12-01): 93.4% / 94.7% on 227 rows, 8 bugs. Every row was re-tested with new scripts (the round-10 scripts are not in the repository); round-10 Partial / Missing rows first.
- **Auditor:** a11-b. Existing reports and builder notes were treated as claims.
- **How the tests ran (single runner `./run-all.sh`, results in `results-all.json`, `out/cli-results.json`, `out/server-results.json`; `gen.py` builds the row files and stops if a Present row cites a test that did not run or failed):**
  - Browser suites (`run.js` + `tests/*.js`): Playwright Chromium, one browser at a time, the frozen copy's `app/index.html` on file://, en-US, 1280×860, clock pinned to Monday 2026-11-16 10:00, real keyboard / mouse / file inputs where the row is about UI. A page error fails every check of its group. Sync, encryption and the PWA run against a real Trellis Sync server process from the copy (the PWA build `tree/dist/web-pwa` is served over http so its service worker runs).
  - `cli-test.js` (+ `tui-drive.py`, a pseudo-terminal driver): the real `node server/src/cli.js` against a server process.
  - `server-test.js`: before-write hook receiver, fake GitHub API, iCal feed, scheduled source pull (waits for the 5-minute minimum) and an encrypted space written by a browser device and read / written by the CLI.
  - Totals across all suites: 484 checks, 457 pass. Every failing check is a probe named in a gap note or a bug below.
- **Mapping rules:** as in round 10: a saved filter with a Report view = custom report, a context = filter context, the drawer = `task edit`, plug-ins / REST / webhooks / the before-write hook = scripting and hooks. A row is **Present when the app or the `trellis` CLI delivers it**, and the gap note says which.
- **Checklist:** the 227 round-10 rows plus 3 added rows a Taskwarrior user expects and round 10 missed: 228 shell completion, 229 `calc`, 230 Bugwarrior per-service templates. No duplicates found; none removed.

## Score

| Status | Count |
|---|---|
| Present | 223 |
| Partial | 2 |
| Missing | 3 |
| Different by design | 2 |
| N/A (web) | 0 |
| Native — not testable here | 0 |
| **Total rows** | **230** |
| **Coverage** = Present ÷ (all − N/A − Native) | 223 ÷ 230 = **97.0%** |
| **Coverage incl. partial** | (223 + 0.5 × 2) ÷ 230 = **97.4%** |

## Group breakdown

| Group | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial |
|---|---|---|---|---|---|---|---|---|---|
| Attributes | 19 | 18 | 0 | 0 | 1 | 0 | 0 | 95% | 95% |
| UDAs | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Filters | 22 | 21 | 1 | 0 | 0 | 0 | 0 | 95% | 98% |
| Virtual tags | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Dates | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Recurrence | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Urgency | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Commands | 24 | 23 | 0 | 1 | 0 | 0 | 0 | 96% | 96% |
| Reports | 20 | 20 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Custom reports | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Colours | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Hooks | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Import / export | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Sync | 8 | 7 | 0 | 0 | 1 | 0 | 0 | 88% | 88% |
| Data management | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| taskwarrior-tui | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| Timewarrior | 6 | 5 | 1 | 0 | 0 | 0 | 0 | 83% | 92% |
| Bugwarrior | 5 | 4 | 0 | 1 | 0 | 0 | 0 | 80% | 80% |
| CLI (added) | 23 | 22 | 0 | 1 | 0 | 0 | 0 | 96% | 96% |

## Full table

| # | Group | Feature (reference behaviour) | Source | Status | Evidence (test id ✓/✗ (file:function)) | Gap note |
|---|---|---|---|---|---|---|
| 1 | Attributes | A task has a free-text description | T1 | **Present** | TW-001 ✓ (tests/60-tw-a.js:TW-A), C-add ✓ (cli-test.js:safe("C-add")) |  |
| 2 | Attributes | Projects nest (Home.Garden) and project:Home also matches sub-projects | T1 | **Present** | TW-002 ✓ (tests/60-tw-a.js:TW-A), C-add-dotted-project ✓ (cli-test.js:safe("C-add-dotted-project")), C-dotted-filter ✓ (cli-test.js:safe("C-dotted-filter")), C-filters ✓ (cli-test.js:safe("C-filters")) | Fixed since round 10: the CLI now makes Home → Garden (C-add-dotted-project) and filters by the dotted path (C-dotted-filter). The app's filter box does not take the dotted path `project:Home.Garden` (matches nothing, probe TW-002x; new bug 5); `project:Garden` / `project:Home` work. |
| 3 | Attributes | Tags with +tag / -tag on add, modify and in filters | T1 | **Present** | TW-003 ✓ (tests/60-tw-a.js:TW-A), C-add ✓ (cli-test.js:safe("C-add")), C-modify ✓ (cli-test.js:safe("C-modify")), C-filters ✓ (cli-test.js:safe("C-filters")) | Fixed since round 10: `+outdoor -weekend` in the search box and saved filters now means tag / not tag (TW-003). |
| 4 | Attributes | Priority H / M / L / none | T1,R5 | **Present** | TW-004 ✓ (tests/60-tw-a.js:TW-A), C-add ✓ (cli-test.js:safe("C-add")) |  |
| 5 | Attributes | Due date and time | T1 | **Present** | TW-005 ✓ (tests/60-tw-a.js:TW-A), C-add ✓ (cli-test.js:safe("C-add")) |  |
| 6 | Attributes | scheduled: date work can start; feeds +READY and urgency | T1 | **Present** | TW-006 ✓ (tests/60-tw-a.js:TW-A) |  |
| 7 | Attributes | wait: hidden from reports until the date; +WAITING | T1 | **Present** | TW-007 ✓ (tests/60-tw-a.js:TW-A), C-reports ✓ (cli-test.js:safe("C-reports")) |  |
| 8 | Attributes | until: the task expires at the date | T1 | **Present** | TW-008 ✓ (tests/60-tw-a.js:TW-A) |  |
| 9 | Attributes | start / stop make a task active; several can be active | T1 | **Present** | TW-009 ✓ (tests/60-tw-a.js:TW-A), C-start-stop ✓ (cli-test.js:safe("C-start-stop")) |  |
| 10 | Attributes | end: completion time stamp | T1 | **Present** | TW-010 ✓ (tests/60-tw-a.js:TW-A), C-done-completed ✓ (cli-test.js:safe("C-done-completed")) |  |
| 11 | Attributes | entry / modified time stamps, filterable | T1 | **Present** | TW-011 ✓ (tests/60-tw-a.js:TW-A), C-info ✓ (cli-test.js:safe("C-info")) |  |
| 12 | Attributes | depends: a task depends on others (inverse kept) | T1 | **Present** | TW-012 ✓ (tests/60-tw-a.js:TW-A) |  |
| 13 | Attributes | Blocked tasks leave ready lists until their blockers are done | T1,T4 | **Present** | TW-013 ✓ (tests/60-tw-a.js:TW-A) |  |
| 14 | Attributes | recur / mask / imask / parent: a template with child instances | T6 | Different by design | TW-014 ✓ (tests/61-tw-b.js:TW-E), TW-088 ✓ (tests/61-tw-b.js:TW-E) | One live task carries the rule; the next one is made on completion (or N ahead, TW-088). Same goal, no template record. |
| 15 | Attributes | Annotations: time-stamped notes on a task | T1 | **Present** | TW-015 ✓ (tests/60-tw-a.js:TW-A), C-annotate ✓ (cli-test.js:safe("C-annotate")) |  |
| 16 | Attributes | A UUID per task, stable across replicas | T1 | **Present** | TW-016 ✓ (tests/60-tw-a.js:TW-A), C-export ✓ (cli-test.js:safe("C-export")) |  |
| 17 | Attributes | Short working-set ids (1, 2, 3) used in commands | T1 | **Present** | TW-017 ✓ (tests/60-tw-a.js:TW-A), C-ids-stable ✓ (cli-test.js:safe("C-ids-stable")) |  |
| 18 | Attributes | Status values pending / completed / deleted / waiting / recurring | T1 | **Present** | TW-018 ✓ (tests/60-tw-a.js:TW-A), C-done-completed ✓ (cli-test.js:safe("C-done-completed")), C-virtual-tags ✓ (cli-test.js:safe("C-virtual-tags")) | App: `status:pending / completed / recurring` work (TW-018); `status:deleted` is refused and `+DELETED` / `status:waiting` (deferred) match nothing in the app (probe TW-018x, new bug 1). CLI takes every Taskwarrior status word. |
| 19 | Attributes | Unknown attributes survive import, modify and export | T5 | **Present** | TW-019 ✓ (tests/60-tw-a.js:TW-A) |  |
| 20 | UDAs | UDA of type string | T5 | **Present** | TW-020 ✓ (tests/60-tw-a.js:TW-B) |  |
| 21 | UDAs | UDA of type numeric | T5 | **Present** | TW-021 ✓ (tests/60-tw-a.js:TW-B) |  |
| 22 | UDAs | UDA of type date | T5 | **Present** | TW-022 ✓ (tests/60-tw-a.js:TW-B) |  |
| 23 | UDAs | UDA of type duration (1h30m, PT1H30M) | T5 | **Present** | TW-023 ✓ (tests/60-tw-a.js:TW-B) |  |
| 24 | UDAs | UDA of type uuid (reference to another task) | T5 | **Present** | TW-024 ✓ (tests/60-tw-a.js:TW-B) |  |
| 25 | UDAs | uda.X.values: allowed values, sorted in list order | T5 | **Present** | TW-025 ✓ (tests/60-tw-a.js:TW-B) |  |
| 26 | UDAs | uda.X.default applied on add | T5 | **Present** | TW-026 ✓ (tests/60-tw-a.js:TW-B) |  |
| 27 | UDAs | uda.X.label: column heading | T5 | **Present** | TW-027 ✓ (tests/60-tw-a.js:TW-B) |  |
| 28 | UDAs | UDAs are global: on every task and report | T5 | **Present** | TW-028 ✓ (tests/60-tw-a.js:TW-B) |  |
| 29 | UDAs | Filter on a UDA with modifiers (size.is:large, points.over:5, client.any:) | T5 | **Present** | TW-029 ✓ (tests/60-tw-a.js:TW-B) | The listed forms work (size.is:large, points.over:5, client.any:). Date properties with `.before:` / `.after:` match nothing (`<` / `>` work; probe TW-029x, new bug 3). |
| 30 | UDAs | UDA columns and sort in reports | T5 | **Present** | TW-030 ✓ (tests/60-tw-a.js:TW-B) |  |
| 31 | UDAs | uda.X.indicator and colours per UDA value | T5,T8 | **Present** | TW-031 ✓ (tests/60-tw-a.js:TW-B) |  |
| 32 | Filters | Bare words search description and annotations | T2 | **Present** | TW-032 ✓ (tests/60-tw-a.js:TW-C), C-search-annotation ✓ (cli-test.js:safe("C-search-annotation")) |  |
| 33 | Filters | Quoted phrase | T2 | **Present** | TW-033 ✓ (tests/60-tw-a.js:TW-C) |  |
| 34 | Filters | Regular expressions /fo+/ | T2 | **Present** | TW-034 ✓ (tests/60-tw-a.js:TW-C) |  |
| 35 | Filters | attr.before / after / under / over on dates and priority | T2 | **Present** | TW-035 ✓ (tests/60-tw-a.js:TW-C), C-filters ✓ (cli-test.js:safe("C-filters")) |  |
| 36 | Filters | attr.by (inclusive) | T2 | **Present** | TW-036 ✓ (tests/60-tw-a.js:TW-C) |  |
| 37 | Filters | attr.none / attr.any | T2 | **Present** | TW-037 ✓ (tests/60-tw-a.js:TW-C) |  |
| 38 | Filters | attr.is / attr.isnt (exact) | T2 | **Partial** | TW-038 ✗ (tests/60-tw-a.js:TW-C) | `project.is:TWHome` is the project alone, but `project.isnt:TWHome` also drops its sub-project (TW-038 ✗): .isnt is not the negation of .is (new bug 2). |
| 39 | Filters | attr.has / attr.hasnt (substring) | T2 | **Present** | TW-039 ✓ (tests/60-tw-a.js:TW-C) |  |
| 40 | Filters | attr.startswith / attr.endswith | T2 | **Present** | TW-040 ✓ (tests/60-tw-a.js:TW-C) |  |
| 41 | Filters | attr.word / attr.noword | T2 | **Present** | TW-041 ✓ (tests/60-tw-a.js:TW-C) |  |
| 42 | Filters | Modifiers on any attribute | T2 | **Present** | TW-042 ✓ (tests/60-tw-a.js:TW-C) |  |
| 43 | Filters | and / or, with and binding tighter | T2 | **Present** | TW-043 ✓ (tests/60-tw-a.js:TW-C), C-filters ✓ (cli-test.js:safe("C-filters")) |  |
| 44 | Filters | Negation (! / not) of a term, also of +VIRTUAL | T2 | **Present** | TW-044 ✓ (tests/60-tw-a.js:TW-C) |  |
| 45 | Filters | Negating a parenthesised group !( … ) | T2 | **Present** | TW-045 ✓ (tests/60-tw-a.js:TW-C) |  |
| 46 | Filters | xor | T2 | **Present** | TW-046 ✓ (tests/60-tw-a.js:TW-C) |  |
| 47 | Filters | = approximate vs == exact, != / !== | T2 | **Present** | TW-047 ✓ (tests/60-tw-a.js:TW-C) |  |
| 48 | Filters | Parentheses for precedence | T2 | **Present** | TW-048 ✓ (tests/60-tw-a.js:TW-C), C-filters ✓ (cli-test.js:safe("C-filters")) | Fixed since round 10: parentheses work in the search box (TW-048). |
| 49 | Filters | ID ranges and lists (1-5,8), UUID and short-UUID filters | T2 | **Present** | TW-049 ✓ (tests/60-tw-a.js:TW-C), C-ranges ✓ (cli-test.js:safe("C-ranges")), C-uuid-id ✓ (cli-test.js:safe("C-uuid-id")), TW-181 ✓ (tests/63-tw-d.js:TW-J) | CLI: ranges / lists, `uuid:<prefix>` of the Trellis id and the full Taskwarrior uuid as an id (C-uuid-id). The Taskwarrior uuid's prefix is not accepted as a filter in the CLI (probe C-uuid-filter) and the app's `id:` needs the whole id (probe TW-049x). Built after round 11 (WS2, docs/GAP-REAUDIT-2026-12.md G5): an 8+ hex-digit prefix of the Taskwarrior uuid as an id word and in `uuid:`, in the CLI and the app. |
| 50 | Filters | A report's filter combined with the command-line filter | T2 | **Present** | TW-050 ✓ (tests/60-tw-a.js:TW-C) |  |
| 51 | Filters | Named dates in filters (due.before:eom) | T2,T3 | **Present** | TW-051 ✓ (tests/60-tw-a.js:TW-C) |  |
| 52 | Filters | status:pending / completed / deleted | T2 | **Present** | TW-052 ✓ (tests/60-tw-a.js:TW-A), TW-058 ✓ (tests/60-tw-a.js:TW-A), C-done-completed ✓ (cli-test.js:safe("C-done-completed")), C-virtual-tags ✓ (cli-test.js:safe("C-virtual-tags")) | Fixed for `status:pending / completed` in the app (TW-052; round-10 bug 8). `status:deleted` still refused in the app (new bug 1); the CLI takes all three. |
| 53 | Filters | limit:N / limit:page | T2 | **Present** | TW-053 ✓ (tests/60-tw-a.js:TW-C), C-limit ✓ (cli-test.js:safe("C-limit")) |  |
| 54 | Virtual tags | +ACTIVE | T2 | **Present** | TW-054 ✓ (tests/60-tw-a.js:TW-C), C-start-stop ✓ (cli-test.js:safe("C-start-stop")), C-several-active ✓ (cli-test.js:safe("C-several-active")) | Fixed in the CLI since round 10: `+ACTIVE` lists every started task (C-several-active). |
| 55 | Virtual tags | +ANNOTATED | T2 | **Present** | TW-055 ✓ (tests/60-tw-a.js:TW-C) |  |
| 56 | Virtual tags | +BLOCKED / +UNBLOCKED | T2 | **Present** | TW-056 ✓ (tests/60-tw-a.js:TW-C) |  |
| 57 | Virtual tags | +BLOCKING | T2 | **Present** | TW-057 ✓ (tests/60-tw-a.js:TW-C) |  |
| 58 | Virtual tags | +PENDING / +COMPLETED / +DELETED | T2 | **Present** | TW-058 ✓ (tests/60-tw-a.js:TW-A), C-virtual-tags ✓ (cli-test.js:safe("C-virtual-tags")) | Fixed in the CLI since round 10 (`+COMPLETED`, `+DELETED`, C-virtual-tags). App: `+PENDING` / `+COMPLETED` work; `+DELETED` matches nothing (TW-018x). |
| 59 | Virtual tags | +DUE, +TODAY, +TOMORROW, +YESTERDAY | T2 | **Present** | TW-059 ✓ (tests/60-tw-a.js:TW-C) |  |
| 60 | Virtual tags | +WEEK / +MONTH / +QUARTER / +YEAR | T2 | **Present** | TW-060 ✓ (tests/60-tw-a.js:TW-C) |  |
| 61 | Virtual tags | +OVERDUE | T2 | **Present** | TW-061 ✓ (tests/60-tw-a.js:TW-C), C-filters ✓ (cli-test.js:safe("C-filters")) |  |
| 62 | Virtual tags | +PROJECT / +PRIORITY / +TAGGED | T2 | **Present** | TW-062 ✓ (tests/60-tw-a.js:TW-C) |  |
| 63 | Virtual tags | +READY | T2,T4 | **Present** | TW-063 ✓ (tests/60-tw-a.js:TW-C) |  |
| 64 | Virtual tags | +SCHEDULED / +WAITING / +UNTIL | T2 | **Present** | TW-064 ✓ (tests/60-tw-a.js:TW-C) |  |
| 65 | Virtual tags | +INSTANCE / +TEMPLATE / +PARENT / +CHILD | T2 | **Present** | TW-065 ✓ (tests/60-tw-a.js:TW-C) |  |
| 66 | Virtual tags | +LATEST | T2 | **Present** | TW-066 ✓ (tests/60-tw-a.js:TW-C) |  |
| 67 | Virtual tags | +UDA / +ORPHAN | T2 | **Present** | TW-067 ✓ (tests/60-tw-a.js:TW-C) |  |
| 68 | Virtual tags | Adding a virtual tag as a tag is refused | T2 | **Present** | TW-068 ✓ (tests/60-tw-a.js:TW-C) |  |
| 69 | Dates | Exact dates and ISO-8601 (with Z, compact form) | T3 | **Present** | TW-069 ✓ (tests/61-tw-b.js:TW-D), TW-069b ✓ (tests/61-tw-b.js:TW-D), TW-080 ✓ (tests/61-tw-b.js:TW-D) |  |
| 70 | Dates | now / today / yesterday / tomorrow | T3 | **Present** | TW-070 ✓ (tests/61-tw-b.js:TW-D) |  |
| 71 | Dates | Weekday names = next occurrence | T3 | **Present** | TW-071 ✓ (tests/61-tw-b.js:TW-D) |  |
| 72 | Dates | Ordinal day numbers (23rd) | T3 | **Present** | TW-072 ✓ (tests/61-tw-b.js:TW-D) |  |
| 73 | Dates | Durations as offsets (3wks, 1day, 9hrs, P1W) | T3 | **Present** | TW-073 ✓ (tests/61-tw-b.js:TW-D) |  |
| 74 | Dates | sow / soww / som / soq / soy (start of the current period) | T3 | **Present** | TW-074 ✓ (tests/61-tw-b.js:TW-D) |  |
| 75 | Dates | eow / eoww / eom / eoq / eoy / eod | T3 | **Present** | TW-075 ✓ (tests/61-tw-b.js:TW-D) |  |
| 76 | Dates | later / someday = 9999-12-30 | T3 | **Present** | TW-076 ✓ (tests/61-tw-b.js:TW-D) |  |
| 77 | Dates | Holiday names (easter, goodfriday, pentecost …) | T3 | **Present** | TW-077 ✓ (tests/61-tw-b.js:TW-D) |  |
| 78 | Dates | Date arithmetic in input (eom+2d) | T3 | **Present** | TW-078 ✓ (tests/61-tw-b.js:TW-D), C-modify ✓ (cli-test.js:safe("C-modify")) |  |
| 79 | Dates | Times of day (monday 3pm) | T3 | **Present** | TW-079 ✓ (tests/61-tw-b.js:TW-D) |  |
| 80 | Dates | dateformat and per-report date formats | T8 | **Present** | TW-080 ✓ (tests/61-tw-b.js:TW-D) |  |
| 81 | Dates | weekstart and week numbers | T8 | **Present** | TW-081 ✓ (tests/61-tw-b.js:TW-D) |  |
| 82 | Dates | Relative dates and age in reports | T4 | **Present** | TW-082 ✓ (tests/61-tw-b.js:TW-D), C-next-table ✓ (cli-test.js:safe("C-next-table")) |  |
| 83 | Recurrence | daily / weekly / monthly / yearly and N-intervals | T6 | **Present** | TW-083 ✓ (tests/61-tw-b.js:TW-E) | Natural words in quick add; the Taskwarrior `recur:weekly` attribute is not read by the app's quick add (probe TW-083x); the CLI reads `every day` through the server's quick add (C-recurring-done). |
| 84 | Recurrence | weekdays | T6 | **Present** | TW-084 ✓ (tests/61-tw-b.js:TW-E) |  |
| 85 | Recurrence | Synonyms biweekly / fortnight / quarterly / semiannual / biannual | T6 | **Present** | TW-085 ✓ (tests/61-tw-b.js:TW-E) |  |
| 86 | Recurrence | Sub-day periods (hourly, 4h) | T6 | **Present** | TW-086 ✓ (tests/61-tw-b.js:TW-E) |  |
| 87 | Recurrence | until: end of the series | T6 | **Present** | TW-087 ✓ (tests/61-tw-b.js:TW-E) |  |
| 88 | Recurrence | recurrence.limit: N instances made ahead | T6 | **Present** | TW-088 ✓ (tests/61-tw-b.js:TW-E) |  |
| 89 | Recurrence | The next instance keeps wait / scheduled offsets from due | T6 | **Present** | TW-089 ✓ (tests/61-tw-b.js:TW-E), BUG10-1 ✓ (tests/61-tw-b.js:TW-E) | Fixed since round 10 (bug 1): the next occurrence moves due, planned and start by the same step (TW-089). |
| 90 | Recurrence | Change the series vs one instance (skip, edit rule) | T6 | **Present** | TW-090 ✓ (tests/61-tw-b.js:TW-E), BUG10-1 ✓ (tests/61-tw-b.js:TW-E) | Round-10 High bug "Repeat mode menu throws" is gone (BUG10-1). |
| 91 | Recurrence | recurring report | T4 | **Present** | TW-091 ✓ (tests/61-tw-b.js:TW-E) |  |
| 92 | Recurrence | Monthly on a day / last weekday | T6 | **Present** | TW-092 ✓ (tests/61-tw-b.js:TW-E) |  |
| 93 | Urgency | Urgency per task, shown as a column | T7 | **Present** | TW-093 ✓ (tests/61-tw-b.js:TW-F), C-next ✓ (cli-test.js:safe("C-next")) |  |
| 94 | Urgency | Reports sorted by urgency | T7 | **Present** | TW-094 ✓ (tests/61-tw-b.js:TW-F), C-next ✓ (cli-test.js:safe("C-next")) |  |
| 95 | Urgency | Built-in coefficients (priority 6/3.9/1.8, tags 0.8 for one, blocking 8, blocked -5, waiting -3 …) | T7 | **Present** | TW-095 ✓ (tests/61-tw-b.js:TW-F), C-urgency-coefs ✓ (cli-test.js:safe("C-urgency-coefs")) |  |
| 96 | Urgency | Due term scaled from 14 days ahead to 7 overdue | T7 | **Present** | TW-096 ✓ (tests/61-tw-b.js:TW-F) |  |
| 97 | Urgency | Age term with a maximum | T7 | **Present** | TW-097 ✓ (tests/61-tw-b.js:TW-F) |  |
| 98 | Urgency | Per-tag / project / keyword coefficients | T7 | **Present** | TW-098 ✓ (tests/61-tw-b.js:TW-F) |  |
| 99 | Urgency | Per-UDA-value coefficients | T7 | **Present** | TW-099 ✓ (tests/61-tw-b.js:TW-F) |  |
| 100 | Urgency | urgency.inherit | T7 | **Present** | TW-100 ✓ (tests/61-tw-b.js:TW-F) |  |
| 101 | Urgency | Filter on urgency | T7 | **Present** | TW-101 ✓ (tests/61-tw-b.js:TW-F) | `urgency > 8` / `urgency < 1` work; the modifier form `urgency.over:8` / `urgency.below:1` is refused with "Unknown attribute 'urgency'" (probe TW-101x, new bug 4). |
| 102 | Urgency | The 'next' tag boosts urgency by 15 | T7 | **Present** | TW-102 ✓ (tests/61-tw-b.js:TW-F) |  |
| 103 | Commands | add with inline attributes (project:, +tag, due:, priority:) | T1 | **Present** | TW-103 ✓ (tests/62-tw-c.js:TW-G), C-add ✓ (cli-test.js:safe("C-add")) | Fixed since round 10: the app's quick add takes `project:Home.Garden due:tomorrow priority:H +garden` in the default mode (TW-103); exact syntax in the CLI too. |
| 104 | Commands | modify one task | T1 | **Present** | TW-104 ✓ (tests/62-tw-c.js:TW-G), C-modify ✓ (cli-test.js:safe("C-modify")), C-modify-title ✓ (cli-test.js:safe("C-modify-title")) |  |
| 105 | Commands | modify many tasks matched by a filter | T1 | **Present** | TW-105 ✓ (tests/62-tw-c.js:TW-G), C-ids-modify ✓ (cli-test.js:safe("C-ids-modify")), C-filter-modify ✓ (cli-test.js:safe("C-filter-modify")) | App: select then bulk bar. CLI: `trellis <filter> modify …` now works (C-filter-modify). |
| 106 | Commands | Bulk confirmation | T8 | **Present** | TW-106 ✓ (tests/62-tw-c.js:TW-G), C-bulk-confirm ✓ (cli-test.js:safe("C-bulk-confirm")) |  |
| 107 | Commands | annotate / denotate | T1 | **Present** | TW-107 ✓ (tests/62-tw-c.js:TW-G), C-annotate ✓ (cli-test.js:safe("C-annotate")), C-tui-annotate ✓ (cli-test.js:safe("C-tui-annotate")), C-denotate-undo ✓ (cli-test.js:safe("C-denotate-undo")) | CLI undo after a denotate fixed (C-denotate-undo, round-10 bug 5). |
| 108 | Commands | append / prepend to the description | T1 | **Present** | TW-108 ✓ (tests/62-tw-c.js:TW-G), C-append ✓ (cli-test.js:safe("C-append")) | App title edit; CLI `append` / `prepend` added since round 10 (C-append). |
| 109 | Commands | done | T1 | **Present** | TW-109 ✓ (tests/62-tw-c.js:TW-G), C-ids-stable ✓ (cli-test.js:safe("C-ids-stable")), C-recurring-done ✓ (cli-test.js:safe("C-recurring-done")) |  |
| 110 | Commands | delete and purge | T1 | **Present** | TW-110 ✓ (tests/62-tw-c.js:TW-G), C-delete ✓ (cli-test.js:safe("C-delete")), C-purge ✓ (cli-test.js:safe("C-purge")) | App Trash + delete forever; CLI `purge` (with --yes when piped) added since round 10 (C-purge). |
| 111 | Commands | start / stop | T1 | **Present** | TW-111 ✓ (tests/62-tw-c.js:TW-G), C-start-stop ✓ (cli-test.js:safe("C-start-stop")), C-tui-start ✓ (cli-test.js:safe("C-tui-start")) |  |
| 112 | Commands | duplicate | T1 | **Present** | TW-112 ✓ (tests/62-tw-c.js:TW-G), C-duplicate ✓ (cli-test.js:safe("C-duplicate")) | App and CLI (`duplicate`, C-duplicate) since round 10. |
| 113 | Commands | log: add a finished task | T1 | **Present** | TW-113 ✓ (tests/62-tw-c.js:TW-G), C-log ✓ (cli-test.js:safe("C-log")) |  |
| 114 | Commands | edit all fields at once in $EDITOR | T1 | **Present** | TW-114 ✓ (tests/62-tw-c.js:TW-G), C-edit ✓ (cli-test.js:safe("C-edit")) |  |
| 115 | Commands | undo: multi-level | T1 | **Present** | TW-115 ✓ (tests/62-tw-c.js:TW-G), C-undo ✓ (cli-test.js:safe("C-undo")), C-undo-multi ✓ (cli-test.js:safe("C-undo-multi")), C-tui-undo ✓ (cli-test.js:safe("C-tui-undo")) |  |
| 116 | Commands | information: all attributes plus history | T4 | **Present** | TW-116 ✓ (tests/62-tw-c.js:TW-G), C-info ✓ (cli-test.js:safe("C-info")) |  |
| 117 | Commands | count | T4 | **Present** | TW-117 ✓ (tests/62-tw-c.js:TW-G), C-count ✓ (cli-test.js:safe("C-count")) | Sidebar counts; CLI `count` since round 10 (C-count). |
| 118 | Commands | context define / list / none | T9 | **Present** | TW-118 ✓ (tests/62-tw-c.js:TW-G), C-context ✓ (cli-test.js:safe("C-context")) | App page and CLI `context define / list / <name> / none / delete` (C-context, since round 10). |
| 119 | Commands | Context read filter on every report | T9 | **Present** | TW-119 ✓ (tests/62-tw-c.js:TW-G) |  |
| 120 | Commands | Context write filter on new tasks | T9 | **Present** | TW-120 ✓ (tests/62-tw-c.js:TW-G) | Write defaults come from a filter that implies values (`+work`); a filter with `or` implies none, as in Taskwarrior. |
| 121 | Commands | Context defined by any filter | T9 | **Present** | TW-121 ✓ (tests/62-tw-c.js:TW-G) |  |
| 122 | Commands | User-defined command aliases (alias.rm=delete) | T8 | **Present** | C-user-alias ✓ (cli-test.js:safe("C-user-alias")), C-aliases-builtin ✓ (cli-test.js:safe("C-aliases-builtin")) | Was Missing: `trellis config alias.od "list +OVERDUE"` and `rc.alias.x=…` work; built-in names cannot be redefined (C-user-alias). |
| 123 | Commands | rc.<name>:<value> overrides and rc include files | T8 | **Present** | C-rc-override ✓ (cli-test.js:safe("C-rc-override")) | Was Missing: `rc.defaultwidth:40`, `rc.defaultwidth=60` and a TRELLISRC file with `include` work (C-rc-override). |
| 124 | Commands | config / show settings | T8 | **Present** | TW-124 ✓ (tests/62-tw-c.js:TW-G), C-rc-override ✓ (cli-test.js:safe("C-rc-override")) | Settings page; `trellis config` lists the rc settings. |
| 125 | Commands | Scripting helpers and JSON for scripts | T10 | **Present** | S-173 ✓ (server-test.js:main), C-next ✓ (cli-test.js:safe("C-next")), C-export ✓ (cli-test.js:safe("C-export")) |  |
| 126 | Reports | next: most urgent actionable tasks | T4 | **Present** | TW-126 ✓ (tests/62-tw-c.js:TW-H), C-next ✓ (cli-test.js:safe("C-next")) | Blocked tasks are ranked last, deferred ones hidden, as Taskwarrior's next. |
| 127 | Reports | list / minimal / long variants | T4 | **Present** | TW-127 ✓ (tests/62-tw-c.js:TW-H), C-reports ✓ (cli-test.js:safe("C-reports")) | List toolbar density condensed / compact / comfortable / spacious; CLI list / minimal / long. |
| 128 | Reports | all, including completed and deleted | T4 | **Present** | TW-128 ✓ (tests/62-tw-c.js:TW-H), C-delete ✓ (cli-test.js:safe("C-delete")) | CLI `all` includes completed and deleted; the app's All view leaves deleted ones in the Trash. |
| 129 | Reports | ready | T4 | **Present** | TW-129 ✓ (tests/62-tw-c.js:TW-H), TW-063 ✓ (tests/60-tw-a.js:TW-C) |  |
| 130 | Reports | blocked / unblocked / blocking | T4 | **Present** | TW-130 ✓ (tests/62-tw-c.js:TW-H), TW-056 ✓ (tests/60-tw-a.js:TW-C) |  |
| 131 | Reports | waiting report | T4 | **Present** | TW-131 ✓ (tests/62-tw-c.js:TW-H), C-reports ✓ (cli-test.js:safe("C-reports")) | App: a saved filter `+WAITING` (no built-in page; Upcoming shows dated tasks); CLI `waiting`. |
| 132 | Reports | completed | T4 | **Present** | TW-132 ✓ (tests/62-tw-c.js:TW-H), C-done-completed ✓ (cli-test.js:safe("C-done-completed")) |  |
| 133 | Reports | overdue | T4 | **Present** | TW-133 ✓ (tests/62-tw-c.js:TW-H), C-filters ✓ (cli-test.js:safe("C-filters")) |  |
| 134 | Reports | active | T4 | **Present** | TW-134 ✓ (tests/62-tw-c.js:TW-H) |  |
| 135 | Reports | newest / oldest | T4 | **Present** | TW-135 ✓ (tests/62-tw-c.js:TW-H), TW-148 ✓ (tests/62-tw-c.js:TW-H) | List sort Created = newest first; oldest first through a report view's sort direction (TW-148); the list toolbar has no reverse button. |
| 136 | Reports | projects with counts | T4 | **Present** | TW-136 ✓ (tests/62-tw-c.js:TW-H), C-projects-tags ✓ (cli-test.js:safe("C-projects-tags")) |  |
| 137 | Reports | tags with counts | T4 | **Present** | TW-137 ✓ (tests/62-tw-c.js:TW-H), C-projects-tags ✓ (cli-test.js:safe("C-projects-tags")) |  |
| 138 | Reports | summary: per-project % complete | T4 | **Present** | TW-138 ✓ (tests/62-tw-c.js:TW-H), C-summary ✓ (cli-test.js:safe("C-summary")) | App: done / total per project on Projects (no percentage); CLI `summary` prints per-project % (C-summary, since round 10). |
| 139 | Reports | burndown daily / weekly / monthly | T4 | **Present** | TW-139 ✓ (tests/62-tw-c.js:TW-H), C-burndown ✓ (cli-test.js:safe("C-burndown")) | App page and CLI `burndown.daily / weekly / monthly` (since round 10). |
| 140 | Reports | history (added / completed / deleted per period) | T4 | **Present** | TW-140 ✓ (tests/62-tw-c.js:TW-H), C-history ✓ (cli-test.js:safe("C-history")) | App page and CLI `history` (since round 10). |
| 141 | Reports | ghistory (graphical) | T4 | **Present** | TW-141 ✓ (tests/62-tw-c.js:TW-H) |  |
| 142 | Reports | calendar | T4 | **Present** | TW-142 ✓ (tests/62-tw-c.js:TW-H), C-calendar ✓ (cli-test.js:safe("C-calendar")) | App and CLI `calendar` (since round 10). |
| 143 | Reports | timesheet | T4 | **Present** | TW-143 ✓ (tests/62-tw-c.js:TW-H) | Worklog: tracked time per year / month / week / day with the tasks. |
| 144 | Reports | stats | T4 | **Present** | TW-144 ✓ (tests/62-tw-c.js:TW-H), C-stats ✓ (cli-test.js:safe("C-stats")) | App page and CLI `stats` (since round 10). |
| 145 | Reports | udas report | T4 | **Present** | TW-145 ✓ (tests/62-tw-c.js:TW-H) |  |
| 146 | Custom reports | Named report with its own filter | T4 | **Present** | TW-146 ✓ (tests/62-tw-c.js:TW-H) |  |
| 147 | Custom reports | Choose columns | T4 | **Present** | TW-147 ✓ (tests/62-tw-c.js:TW-H) |  |
| 148 | Custom reports | Multi-key sort with direction | T4 | **Present** | TW-148 ✓ (tests/62-tw-c.js:TW-H) |  |
| 149 | Custom reports | Custom column labels | T4 | **Present** | TW-149 ✓ (tests/62-tw-c.js:TW-H) |  |
| 150 | Custom reports | Column formats (count, relative …) | T4 | **Present** | TW-150 ✓ (tests/62-tw-c.js:TW-H) |  |
| 151 | Custom reports | A report can ignore the context | T4,T9 | **Present** | TW-151 ✓ (tests/62-tw-c.js:TW-H) |  |
| 152 | Custom reports | Annotations under the description | T4 | **Present** | TW-152 ✓ (tests/62-tw-c.js:TW-H) |  |
| 153 | Custom reports | Grouping / break lines | T4 | **Present** | TW-153 ✓ (tests/62-tw-c.js:TW-H) |  |
| 154 | Colours | color.tag.X | T8 | **Present** | TW-154 ✓ (tests/63-tw-d.js:TW-I) |  |
| 155 | Colours | color.project.X | T8 | **Present** | TW-155 ✓ (tests/63-tw-d.js:TW-I) |  |
| 156 | Colours | color.keyword.X | T8 | **Present** | TW-156 ✓ (tests/63-tw-d.js:TW-I) |  |
| 157 | Colours | State colours (due, overdue, active, blocked …) | T8 | **Present** | TW-157 ✓ (tests/63-tw-d.js:TW-I) |  |
| 158 | Colours | Rule precedence and merge | T8 | **Present** | TW-158 ✓ (tests/63-tw-d.js:TW-I) |  |
| 159 | Colours | Colour themes | T8 | **Present** | TW-159 ✓ (tests/63-tw-d.js:TW-I) |  |
| 160 | Colours | Calendar colours | T8 | **Present** | TW-160 ✓ (tests/63-tw-d.js:TW-I) |  |
| 161 | Hooks | on-launch | T10 | **Present** | TW-161 ✓ (tests/63-tw-d.js:TW-I) |  |
| 162 | Hooks | on-add can inspect, change or reject | T10 | **Present** | TW-162 ✓ (tests/63-tw-d.js:TW-I), S-162 ✓ (server-test.js:main), S-hook-cli ✓ (server-test.js:main) | In-page hooks (TWH) and the server before-write hook for REST / CLI writes (S-hook-cli: a CLI add is refused by the hook). |
| 163 | Hooks | on-modify gets old and new, can change or reject | T10 | **Present** | TW-163 ✓ (tests/63-tw-d.js:TW-I), S-163 ✓ (server-test.js:main) |  |
| 164 | Hooks | on-exit | T10 | **Present** | TW-164 ✓ (tests/63-tw-d.js:TW-I) |  |
| 165 | Hooks | Hooks in any language via JSON | T10 | **Present** | S-165 ✓ (server-test.js:main) | JSON over HTTP to any URL (a Node receiver here). |
| 166 | Hooks | Extension ecosystem | T10 | **Present** | TW-166 ✓ (tests/63-tw-d.js:TW-I) |  |
| 167 | Import / export | task export: JSON array | T5 | **Present** | TW-167 ✓ (tests/63-tw-d.js:TW-J), C-export ✓ (cli-test.js:safe("C-export")) |  |
| 168 | Import / export | Import a Taskwarrior export | T5 | **Present** | TW-168 ✓ (tests/63-tw-d.js:TW-J), C-import ✓ (cli-test.js:safe("C-import")) | App Settings → Data and CLI `import` (since round 10). |
| 169 | Import / export | Lossless round trip | T5 | **Present** | TW-169 ✓ (tests/63-tw-d.js:TW-J) |  |
| 170 | Import / export | Re-import updates by UUID | T5 | **Present** | TW-170 ✓ (tests/63-tw-d.js:TW-J), C-import ✓ (cli-test.js:safe("C-import")) |  |
| 171 | Import / export | Import from other tools | T5 | **Present** | TW-171 ✓ (tests/63-tw-d.js:TW-J) |  |
| 172 | Import / export | Export for other tools (CSV, iCal) | T5 | **Present** | TW-172 ✓ (tests/63-tw-d.js:TW-J), S-ics ✓ (server-test.js:main) | CSV (Todoist format) download and the server's iCal feed (S-ics). |
| 173 | Sync | Self-hosted sync server | T11 | **Present** | S-173 ✓ (server-test.js:main), X-sync ✓ (tests/30-server.js:F-sync) | Real server process; REST and app sync. |
| 174 | Sync | Client-side encryption | T11 | **Present** | S-174 ✓ (server-test.js:main), X-e2e ✓ (tests/30-server.js:F-e2e) | Browser encrypts and syncs; the server copy holds no plaintext; the CLI reads and writes with TRELLIS_PASSPHRASE and refuses without it. |
| 175 | Sync | Per-property conflict resolution | T11 | **Present** | SYNC-175 ✓ (tests/65-sync.js:SYNC-merge) | Two browser replicas edit different fields of one task before syncing; both changes survive on both. |
| 176 | Sync | Offline work, sync later | T11 | **Present** | SYNC-176 ✓ (tests/65-sync.js:SYNC-merge), X-sync ✓ (tests/30-server.js:F-sync) |  |
| 177 | Sync | Several replicas | T11 | **Present** | SYNC-177 ✓ (tests/65-sync.js:SYNC-merge), X-sync ✓ (tests/30-server.js:F-sync) |  |
| 178 | Sync | Other backends (folder, WebDAV, cloud drive) | T11 | **Present** | SYNC-178 ✓ (tests/65-sync.js:SYNC-webdav) | WebDAV transport between two app devices through a local fake WebDAV server; Drive / Dropbox / OneDrive / native folder not run. |
| 179 | Sync | Manual and automatic sync | T11 | **Present** | SYNC-179 ✓ (tests/65-sync.js:SYNC-merge), X-sync ✓ (tests/30-server.js:F-sync) |  |
| 180 | Sync | Legacy Taskserver certificates | T11 | Different by design | S-173 ✓ (server-test.js:main) | Token auth instead of client certificates. |
| 181 | Data management | gc: renumber the working set | T1 | **Present** | TW-181 ✓ (tests/63-tw-d.js:TW-J), C-ids-stable ✓ (cli-test.js:safe("C-ids-stable")) | App short numbers renumber after a change; CLI working set. |
| 182 | Data management | Several task databases | T8 | **Present** | TW-182 ✓ (tests/63-tw-d.js:TW-J) | Workspaces; a task made in the second one is not visible in the first. |
| 183 | Data management | Backups | T8 | **Present** | TW-183 ✓ (tests/63-tw-d.js:TW-J) |  |
| 184 | taskwarrior-tui | j / k navigation and a details view | TUI | **Present** | C-tui-jk ✓ (cli-test.js:safe("C-tui-jk")), C-tui-detail ✓ (cli-test.js:safe("C-tui-detail")), TW-184 ✓ (tests/63-tw-d.js:TW-K) | Real terminal UI (`trellis tui`) and the app (j / k, Enter). |
| 185 | taskwarrior-tui | a add, m modify, A annotate | TUI | **Present** | C-tui-add ✓ (cli-test.js:safe("C-tui-add")), C-tui-modify ✓ (cli-test.js:safe("C-tui-modify")), C-tui-annotate ✓ (cli-test.js:safe("C-tui-annotate")) |  |
| 186 | taskwarrior-tui | d done, x delete, s start/stop, u undo | TUI | **Present** | C-tui-done ✓ (cli-test.js:safe("C-tui-done")), C-tui-delete ✓ (cli-test.js:safe("C-tui-delete")), C-tui-start ✓ (cli-test.js:safe("C-tui-start")), C-tui-undo ✓ (cli-test.js:safe("C-tui-undo")) | trellis tui: U is undo, u refresh. |
| 187 | taskwarrior-tui | Live filter with / and the filter language | TUI | **Present** | C-tui-filter ✓ (cli-test.js:safe("C-tui-filter")), TW-048 ✓ (tests/60-tw-a.js:TW-C) |  |
| 188 | taskwarrior-tui | Switch context from the keyboard | TUI | **Present** | TW-188 ✓ (tests/63-tw-d.js:TW-K) | App: Ctrl+K "Switch context: Work"; the terminal UI has no contexts. |
| 189 | taskwarrior-tui | Multi-select and bulk actions | TUI | **Present** | TW-189 ✓ (tests/63-tw-d.js:TW-K) |  |
| 190 | taskwarrior-tui | Switch report from the keyboard | TUI | **Present** | C-tui-reports ✓ (cli-test.js:safe("C-tui-reports")), TW-190 ✓ (tests/63-tw-d.js:TW-K) | Terminal UI report keys; app `g i` and the Ctrl+K palette. |
| 191 | taskwarrior-tui | Calendar view | TUI | **Present** | TW-191 ✓ (tests/63-tw-d.js:TW-K) |  |
| 192 | taskwarrior-tui | Details pane beside the list | TUI | **Present** | C-tui-detail ✓ (cli-test.js:safe("C-tui-detail")), TW-192a ✗ (tests/63-tw-d.js:TW-K) | The terminal UI has a details pane (C-tui-detail). In the app the details drawer is an overlay with a scrim, so the list cannot be used while it is open (TW-192a ✗). |
| 193 | taskwarrior-tui | Help overlay (?) | TUI | **Present** | C-tui-help ✓ (cli-test.js:safe("C-tui-help")), TW-193 ✓ (tests/63-tw-d.js:TW-K) |  |
| 194 | taskwarrior-tui | User shortcuts 1–9 that run scripts | TUI | **Present** | TW-194 ✓ (tests/63-tw-d.js:TW-K) | Alt+1 (the key the slot form assigns) runs a script on the selected task. |
| 195 | taskwarrior-tui | Vim-style bindings | TUI | **Present** | TW-195 ✓ (tests/63-tw-d.js:TW-K), C-tui-jk ✓ (cli-test.js:safe("C-tui-jk")) | Vim key preset: j then x completes. |
| 196 | Timewarrior | start/stop records a time interval | TW | **Present** | TW-196 ✓ (tests/63-tw-d.js:TW-L) |  |
| 197 | Timewarrior | Tags / project carried into time records | TW | **Present** | TW-197 ✓ (tests/63-tw-d.js:TW-L) | Worklog time per tag and per task. |
| 198 | Timewarrior | Day / week / month summaries | TW | **Present** | TW-198 ✓ (tests/63-tw-d.js:TW-L) | Worklog totals per year, month, week and day. |
| 199 | Timewarrior | Add or edit time afterwards | TW | **Present** | TW-199 ✓ (tests/63-tw-d.js:TW-L) | Time dialog: add a duration on another day and change today's. |
| 200 | Timewarrior | Intervals with exact start and end | TW | **Partial** | TW-200 ✓ (tests/63-tw-d.js:TW-L), TW-196 ✓ (tests/63-tw-d.js:TW-L) | Intervals are recorded with exact start and end and listed (drawer, Active timers, Worklog "10:00–10:30"), but an interval cannot be entered or corrected by clock times afterwards (only per-day durations, TW-199): no `timew track 9:00 - 10:00` / `modify start`. |
| 201 | Timewarrior | Tracking without a task | TW | **Present** | TW-201 ✓ (tests/63-tw-d.js:TW-L) | Active timers page: a timer with a note and tags, logged on stop. |
| 202 | Bugwarrior | Pull my issues from trackers into tasks | BW | **Present** | S-202 ✓ (server-test.js:main) |  |
| 203 | Bugwarrior | Breadth of services (~25) | BW | **Present** | S-203 ✓ (server-test.js:main) |  |
| 204 | Bugwarrior | Closed upstream → completed; URL and number kept | BW | **Present** | S-204 ✓ (server-test.js:main), S-204b ✓ (server-test.js:main) | Closed upstream → done; completing in Trellis closes upstream (S-204b). |
| 205 | Bugwarrior | Scheduled pulls | BW | **Present** | S-205 ✓ (server-test.js:main) | sourcesAuto (minutes, at least 5; 1 is raised to 5) pulled on its own after 5 minutes. |
| 206 | CLI (added) | Log in without the token on the command line; config 0600 | CLI | **Present** | C-login ✓ (cli-test.js:safe("C-login")) |  |
| 207 | CLI (added) | `task` with no command shows next, most urgent first, as a table | T4 | **Present** | C-next ✓ (cli-test.js:safe("C-next")), C-next-table ✓ (cli-test.js:safe("C-next-table")) |  |
| 208 | CLI (added) | Built-in reports list / waiting / someday / completed / all / projects / tags | T4 | **Present** | C-reports ✓ (cli-test.js:safe("C-reports")), C-projects-tags ✓ (cli-test.js:safe("C-projects-tags")), C-done-completed ✓ (cli-test.js:safe("C-done-completed")), C-delete ✓ (cli-test.js:safe("C-delete")) |  |
| 209 | CLI (added) | Filter terms before the command (project:, +tag, -tag, due.before:, priority:, words, +VIRTUAL, ( or ), limit:) | T2 | **Present** | C-filters ✓ (cli-test.js:safe("C-filters")), C-limit ✓ (cli-test.js:safe("C-limit")), C-search-annotation ✓ (cli-test.js:safe("C-search-annotation")) |  |
| 210 | CLI (added) | Working-set ids stay stable until the next report; ranges and lists | T1 | **Present** | C-ids-stable ✓ (cli-test.js:safe("C-ids-stable")), C-ranges ✓ (cli-test.js:safe("C-ranges")) |  |
| 211 | CLI (added) | add / log with Taskwarrior modifications, project:A.B nesting | T1 | **Present** | C-add ✓ (cli-test.js:safe("C-add")), C-log ✓ (cli-test.js:safe("C-log")), C-add-dotted-project ✓ (cli-test.js:safe("C-add-dotted-project")) | Fixed since round 10: project:A.B nesting (C-add-dotted-project). |
| 212 | CLI (added) | <ids> done / delete / modify / annotate / denotate | T1 | **Present** | C-ids-stable ✓ (cli-test.js:safe("C-ids-stable")), C-delete ✓ (cli-test.js:safe("C-delete")), C-modify ✓ (cli-test.js:safe("C-modify")), C-annotate ✓ (cli-test.js:safe("C-annotate")) |  |
| 213 | CLI (added) | <filter> modify (no ids: every task the filter matches) | T1 | **Present** | C-filter-modify ✓ (cli-test.js:safe("C-filter-modify")) | Was Missing: filter-then-command works (C-filter-modify). |
| 214 | CLI (added) | start / stop add tracked time; several started tasks | T1 | **Present** | C-start-stop ✓ (cli-test.js:safe("C-start-stop")), C-several-active ✓ (cli-test.js:safe("C-several-active")) | Fixed since round 10: `+ACTIVE` lists both started tasks (C-several-active). |
| 215 | CLI (added) | <id> edit in $EDITOR | T1 | **Present** | C-edit ✓ (cli-test.js:safe("C-edit")) |  |
| 216 | CLI (added) | undo, several steps | T1 | **Present** | C-undo ✓ (cli-test.js:safe("C-undo")), C-undo-multi ✓ (cli-test.js:safe("C-undo-multi")), C-denotate-undo ✓ (cli-test.js:safe("C-denotate-undo")) |  |
| 217 | CLI (added) | export in Taskwarrior's JSON format | T5 | **Present** | C-export ✓ (cli-test.js:safe("C-export")) |  |
| 218 | CLI (added) | <id> info with urgency terms and annotations | T4 | **Present** | C-info ✓ (cli-test.js:safe("C-info")), C-urgency-coefs ✓ (cli-test.js:safe("C-urgency-coefs")) |  |
| 219 | CLI (added) | Confirmation before changing more than 3 tasks | T8 | **Present** | C-bulk-confirm ✓ (cli-test.js:safe("C-bulk-confirm")) |  |
| 220 | CLI (added) | --json output for scripts | T10 | **Present** | C-next ✓ (cli-test.js:safe("C-next")), C-reports ✓ (cli-test.js:safe("C-reports")) |  |
| 221 | CLI (added) | Encrypted sync data read and written by the CLI | T11 | **Present** | S-174 ✓ (server-test.js:main) |  |
| 222 | CLI (added) | Task text cannot send terminal escape codes | CLI | **Present** | C-escape ✓ (cli-test.js:safe("C-escape")) |  |
| 223 | CLI (added) | Full-screen TUI starts in the alternate screen and restores the terminal on quit | TUI | **Present** | C-tui-start ✓ (cli-test.js:safe("C-tui-start")), C-tui-quit-restores ✓ (cli-test.js:safe("C-tui-quit-restores")) |  |
| 224 | CLI (added) | count / append / prepend / duplicate / purge commands | T1,T4 | **Present** | C-count ✓ (cli-test.js:safe("C-count")), C-append ✓ (cli-test.js:safe("C-append")), C-duplicate ✓ (cli-test.js:safe("C-duplicate")), C-purge ✓ (cli-test.js:safe("C-purge")) | Was Missing: all five commands exist. |
| 225 | CLI (added) | context commands in the CLI | T9 | **Present** | C-context ✓ (cli-test.js:safe("C-context")) | Was Missing. |
| 226 | CLI (added) | calendar / summary / burndown / history / stats in the CLI | T4 | **Present** | C-calendar ✓ (cli-test.js:safe("C-calendar")), C-summary ✓ (cli-test.js:safe("C-summary")), C-burndown ✓ (cli-test.js:safe("C-burndown")), C-history ✓ (cli-test.js:safe("C-history")), C-stats ✓ (cli-test.js:safe("C-stats")) | Was Missing: calendar, summary, burndown, history, stats (text and --json). |
| 227 | CLI (added) | import in the CLI | T5 | **Present** | C-import ✓ (cli-test.js:safe("C-import")) | Was Missing: `trellis import` through the app's importer; a re-import does not duplicate. |
| 228 | CLI (added) | Shell completion (bash / zsh / fish) of commands, projects and tags (`task _commands`, `_projects`, completion scripts) | T8 | **Missing** | C-completion ✗ (cli-test.js:safe("C-completion")) | Added row. `trellis completion bash`, `_commands`, `_projects` are not commands (C-completion ✗). |
| 229 | Commands | `calc`: evaluate a date / duration expression (task calc eom+2d) | T3 | **Missing** | C-calc ✗ (cli-test.js:safe("C-calc")), TW-078 ✓ (tests/61-tw-b.js:TW-D) | Added row. No `calc` command in the CLI (C-calc ✗); the same expressions work inside date fields and filters (TW-078). Built after round 11 (WS2, G4): `trellis calc`. |
| 230 | Bugwarrior | Per-service templates and field mapping (description_template, project_template, UDA mapping) | BW | **Missing** | S-202 ✓ (server-test.js:main) | Added row. Imported issues get a fixed title "Title (repo#n)", labels and the URL (S-202); there is no per-service template or field mapping setting. Built after round 11 (WS2, G6): per-source title / project templates and label map (tag, priority, property). |

## Changed vs previous report

| # | Feature | Round 10 | Round 11 | Why |
|---|---|---|---|---|
| 3 | Tags with +tag / -tag on add, modify and in filters | Partial | **Present** | Fixed since round 10: `+outdoor -weekend` in the search box and saved filters now means tag / not tag (TW-003). |
| 38 | attr.is / attr.isnt (exact) | Present | **Partial** | `project.is:TWHome` is the project alone, but `project.isnt:TWHome` also drops its sub-project (TW-038 ✗): .isnt is not the negation of .is (new bug 2). |
| 48 | Parentheses for precedence | Partial | **Present** | Fixed since round 10: parentheses work in the search box (TW-048). |
| 52 | status:pending / completed / deleted | Partial | **Present** | Fixed for `status:pending / completed` in the app (TW-052; round-10 bug 8). `status:deleted` still refused in the app (new bug 1); the CLI takes all three. |
| 89 | The next instance keeps wait / scheduled offsets from due | Partial | **Present** | Fixed since round 10 (bug 1): the next occurrence moves due, planned and start by the same step (TW-089). |
| 122 | User-defined command aliases (alias.rm=delete) | Missing | **Present** | Was Missing: `trellis config alias.od "list +OVERDUE"` and `rc.alias.x=…` work; built-in names cannot be redefined (C-user-alias). |
| 123 | rc.<name>:<value> overrides and rc include files | Missing | **Present** | Was Missing: `rc.defaultwidth:40`, `rc.defaultwidth=60` and a TRELLISRC file with `include` work (C-rc-override). |
| 200 | Intervals with exact start and end | Present | **Partial** | Intervals are recorded with exact start and end and listed (drawer, Active timers, Worklog "10:00–10:30"), but an interval cannot be entered or corrected by clock times afterwards (only per-day durations, TW-199): no `timew track 9:00 - 10:00` / `modify start`. |
| 211 | add / log with Taskwarrior modifications, project:A.B nesting | Partial | **Present** | Fixed since round 10: project:A.B nesting (C-add-dotted-project). |
| 213 | <filter> modify (no ids: every task the filter matches) | Missing | **Present** | Was Missing: filter-then-command works (C-filter-modify). |
| 214 | start / stop add tracked time; several started tasks | Partial | **Present** | Fixed since round 10: `+ACTIVE` lists both started tasks (C-several-active). |
| 224 | count / append / prepend / duplicate / purge commands | Missing | **Present** | Was Missing: all five commands exist. |
| 225 | context commands in the CLI | Missing | **Present** | Was Missing. |
| 226 | calendar / summary / burndown / history / stats in the CLI | Missing | **Present** | Was Missing: calendar, summary, burndown, history, stats (text and --json). |
| 227 | import in the CLI | Missing | **Present** | Was Missing: `trellis import` through the app's importer; a re-import does not duplicate. |
| 228 | Shell completion (bash / zsh / fish) of commands, projects and tags (`task _commands`, `_projects`, completion scripts) | — | **Missing** | Added row. `trellis completion bash`, `_commands`, `_projects` are not commands (C-completion ✗). |
| 229 | `calc`: evaluate a date / duration expression (task calc eom+2d) | — | **Missing** | Added row. No `calc` command in the CLI (C-calc ✗); the same expressions work inside date fields and filters (TW-078). |
| 230 | Per-service templates and field mapping (description_template, project_template, UDA mapping) | — | **Missing** | Added row. Imported issues get a fixed title "Title (repo#n)", labels and the URL (S-202); there is no per-service template or field mapping setting. |

Rows 38 and 200 are stricter readings, not regressions: `.isnt` was not probed against sub-projects in round 10, and round 10 counted recorded intervals without asking for interval editing.

## Round-10 bugs

| # | Round-10 bug | Severity | Round 11 | Test |
|---|---|---|---|---|
| 1 | Completing a repeating task keeps the old planned date | High | **Fixed** | TW-089 ✓: monthly due 11-16 / planned 11-14 / start 11-12 → next 12-16 / 12-14 / 12-12, not in Today |
| 2 | Parentheses in the search box match nothing | Medium | **Fixed** | TW-048 ✓ (box and saved filter) |
| 3 | `-tag` read as a word | Medium | **Fixed** | TW-003 ✓ |
| 4 | CLI `project:Home.Garden` makes a top-level Garden | Medium | **Fixed** | C-add-dotted-project ✓, C-dotted-filter ✓ |
| 5 | CLI undo stuck after a denotate | Medium | **Fixed** | C-denotate-undo ✓ (three undos restore the note, the annotate and the modify) |
| 6 | CLI `+ACTIVE` lists only the first started task | Low | **Fixed** | C-several-active ✓ |
| 7 | CLI `+COMPLETED` / `+DELETED` find nothing | Low | **Fixed** | C-virtual-tags ✓ |
| 8 | App refuses `status:pending` / `status:completed` | Low | **Fixed** (pending, completed, recurring); `status:deleted` still refused → new bug 1 | TW-052 ✓, TW-018x ✗ |
| – | Brief: "Repeat mode menu throws" (High, another tool's list) | High | **Fixed** | BUG10-1 ✓: the drawer's Repeat mode menu sets inPlace, no page error |

## New bugs (round 11)

| # | Severity | Where | Steps | Expected | Actual |
|---|---|---|---|---|---|
| 1 | Low | App filter, js/core/parse.js:2241 | Search `status:deleted`, or `+DELETED` | The tasks in the Trash (Taskwarrior status / virtual tag) | "Unknown status 'deleted'"; `+DELETED` matches nothing; `status:waiting` matches only Trellis's own "Waiting for" status, not deferred tasks (TW-018x). The CLI handles all of them. |
| 2 | Low | App filter, js/core/parse.js:2090 (`isnt: "not"`) | Projects TWHome and TWHome.Garden; search `project.isnt:TWHome` | Every task except those in TWHome itself (`.isnt` = not `.is`, and `.is` is exact) | Tasks in the sub-project TWHome.Garden are dropped too (TW-038) |
| 3 | Low | App filter (date properties) | A date property `deadline`; search `deadline.before:2026-12-01` / `deadline.after:…` | The tasks before / after | Nothing, no error; `deadline < 2026-12-01` works (TW-029x) |
| 4 | Low | App filter, js/core/parse.js:2104 | Search `urgency.over:8` | Tasks with urgency above 8 | "Unknown attribute 'urgency'"; `urgency > 8` works (TW-101x) |
| 5 | Low | App filter | Project Home with sub-project Garden; search `project:Home.Garden` | Garden's tasks (the dotted path the CLI and quick add accept) | Nothing, no error (TW-002x) |
| 6 | Low | Task details, js/tasks/drawer.js:102 | `createTask({title, due, recurrence: {freq: 'week', interval: 1}})` (no `ends`; the app's own API stores it as given, as can a raw sync client; REST fills `ends`, S-rec-ends) → open the task | The details open; "Never ends" | `openDrawer` throws "Cannot read properties of undefined (reading 'type')" in recurEditor and the drawer does not open (BUG11-drawer-ends, tests/66-bugs.js) |

Checked and sound: the before-write hook refuses / changes REST and CLI writes with old and new copies (S-162, S-163, S-hook-cli); encrypted sync data stays ciphertext on the server and the CLI refuses it without the passphrase (S-174); colour rules keep their order and merge (TW-158); WebDAV sync works with Basic auth (SYNC-178).

## Prioritised gap list

| Rank | Gap (rows) | Size | Build hint |
|---|---|---|---|
| 1 | Edit time intervals by clock time (200) | M | In the drawer's "Time intervals" list, let each line be edited (start / end) and add "Add interval" with two times; keep tsd in step (splitByDay). |
| 2 | `.isnt` is not the negation of `.is` for projects (38, bug 2) | S | Map `isnt` to the exact project test negated (`!==`), not to `!=` (which takes sub-projects). |
| 3 | Taskwarrior status / virtual words in the app filter (18, 52, 58; bug 1) | S | Map `status:deleted` and `+DELETED` to trashed tasks (searching the Trash), `status:waiting` to deferred tasks, as the CLI's STATUS_WORDS do. |
| 4 | Filter modifier gaps (29, 101; bugs 3–4) | S | Allow `.before/.after` on date properties and `urgency.over/.below` through the same TW_MODS path as `<` / `>`. |
| 5 | Dotted project paths in the app filter (2; bug 5) | S | Resolve `project:A.B` by walking parentId, as the CLI's projectByName does. |
| 6 | Details beside the list in the app (192) | M | A docked details pane at wide widths (no scrim), as the terminal UI has. |
| 7 | Shell completion (228) | S | `trellis completion bash|zsh|fish` printing a script that calls `trellis _commands / _projects / _tags`. |
| 8 | `calc` (229) | S | `trellis calc <expr>` through QuickAdd.parseDate / TW duration parsing. |
| 9 | Bugwarrior templates (230) | M | Per-source title / project template (`{title} ({repo}#{number})`) and label → tag / property mapping in Settings → Integrations. |
| 10 | Taskwarrior uuid prefixes (49) | S | Accept a prefix of the export uuid (`TWA.uuidFor`) in `uuid:` and as a bare id word, CLI and app. |
| 11 | Drawer crash on a recurrence without `ends` (bug 6) | S | Default `r.ends` to `{type: "never"}` in recurEditor (as server/src/trellis.js:134 does). |

## Installed web app (PWA) note

No Taskwarrior row is N/A or Native. The PWA build was exercised for the MS To Do report (share target with files, widgets data, shortcuts); nothing in this checklist changes with it.

## Files

All in `scratchpad/fullbench11/a11-b`: `run-all.sh` (single runner), `run.js`, `lib.js`, `srv.js`, `tests/60-tw-a.js` … `tests/65-sync.js` (Taskwarrior app, PWA and sync suites), `cli-test.js`, `tui-drive.py`, `server-test.js`, `gen.py`, `report.py`, `results-taskwarrior.json` (row → status, tests → pass/fail + message), `results-all.json`, `out/cli-results.json`, `out/server-results.json`, logs in `out/`.
