# Trellis benchmark scorecard

**Round 11:** Trellis commit `e00e7ca3` (installed-app wave, round-10 gaps, deferred items, wave E security review and flaky-test fixes, translations, wave F), audited 2026-12-03 by seven independent auditors following [RUBRIC.md](RUBRIC.md) plus a round-11 brief, each on its own frozen copy. Every Present row has a test the auditor wrote or re-ran; integrations needing outside accounts were tested against local fakes only. N/A (web) and Native rows were re-scored against the installed web app (PWA build served over http).

| Tool | Rows | Coverage | Incl. partial | Round 10 | New bugs | Report |
|---|---|---|---|---|---|---|
| Plane | 132 | **100%** | 100% | 97.7% | 0 | [FULL-PLANE](FULL-PLANE.md) |
| Super Productivity | 209 | **99.5%** | 99.5% | 97.6% | 0 | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| Mindwtr | 367 | **97.8%** | 98.3% | 97.2% | 0 | [FULL-MINDWTR](FULL-MINDWTR.md) |
| Zettelkasten tools | 138 | **97.8%** | 98.6% | 97.8% | 2 | [FULL-ZETTELKASTEN](FULL-ZETTELKASTEN.md) |
| Vikunja (single-user) | 151 | **97.3%** | 98.7% | 98.0% | 3 | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| AppFlowy | 175 | **97.1%** | 98.3% | 95.3% | 3 | [FULL-APPFLOWY](FULL-APPFLOWY.md) |
| Taskwarrior 3 | 230 | **97.0%** | 97.4% | 93.4% | 6 | [FULL-TASKWARRIOR](FULL-TASKWARRIOR.md) |
| Anytype | 134 | **96.3%** | 97.8% | 96.2% | 2 | [FULL-ANYTYPE](FULL-ANYTYPE.md) |
| Microsoft To Do | 81 | **96.2%** | 98.1% | 97.4% | 1 | [FULL-MSTODO](FULL-MSTODO.md) |
| AFFiNE | 174 | **95.4%** | 97.4% | 93.6% | 2 | [FULL-AFFINE](FULL-AFFINE.md) |
| Todoist | 151 | **95.3%** | 97.0% | 95.3% | 3 | [FULL-TODOIST](FULL-TODOIST.md) |
| TickTick | 124 | **95.0%** | 97.5% | 96.6% | 2 | [FULL-TICKTICK](FULL-TICKTICK.md) |
| OmniFocus 4 | 82 | **94.9%** | 96.8% | 97.4% | 0 | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| Things 3 | 71 | **92.5%** | 94.0% | 89.4% | 0 | [FULL-THINGS](FULL-THINGS.md) |

Checklist changes: Taskwarrior +3 (shell completion, `calc`, Bugwarrior per-service templates), Microsoft To Do +1, Things +1 (Reminders Inbox). Every round-10 bug the auditors' tools listed is fixed, including both High repeat bugs and "linkify is not defined", except Todoist's "+Ann" for a member named "Ann Lee". One new High bug: Google Calendar sign-in from the web app never completed (fixed after the audit in `606ce46f`). Most-shared new Medium bug: in the installed app, background sync, periodic sync and the back-online flush never start a sync round. Each report's "Changed vs previous report" section explains its drops.

## Round 10

**Round 10:** Trellis commit `19884b22` (after the modularise refactor's Tier 2), audited 2026-12-01 by seven independent auditors following [RUBRIC.md](RUBRIC.md) plus a round-10 brief, each on its own frozen copy. Every Present row has a test the auditor wrote or re-ran; integrations needing outside accounts were tested against local fakes only; outside network was blocked, so checklists are from the previous reports, public docs where reachable earlier, and knowledge. New this round: a PWA note on every N/A and Native row (what an installed web app could deliver). The installed-app capabilities wave (share target with files, file handlers, notification actions, background sync, widgets) landed after this audit and is not reflected below.

| Tool | Rows | Coverage | Incl. partial | Round 9 / 3 | Bugs | Report |
|---|---|---|---|---|---|---|
| Plane | 132 | **97.7%** | 98.9% | 93.9% | 5 | [FULL-PLANE](FULL-PLANE.md) |
| Vikunja (single-user) | 151 | **98.0%** | 99.0% | 98.0% | 3 | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| Zettelkasten tools | 138 | **97.8%** | 98.5% | 77.6% | 2 | [FULL-ZETTELKASTEN](FULL-ZETTELKASTEN.md) |
| Super Productivity | 209 | **97.6%** | 97.8% | 98.1% | 1 | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| OmniFocus 4 | 82 | **97.4%** | 98.1% | 94.9% | 3 | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| Microsoft To Do | 80 | **97.4%** | 98.7% | 92.4% | 3 | [FULL-MSTODO](FULL-MSTODO.md) |
| Mindwtr | 367 | **97.2%** | 97.9% | 94.6% | 5 | [FULL-MINDWTR](FULL-MINDWTR.md) |
| TickTick | 124 | **96.6%** | 98.3% | 96.6% | 3 | [FULL-TICKTICK](FULL-TICKTICK.md) |
| Anytype | 134 | **96.2%** | 97.7% | 85.6% | 4 | [FULL-ANYTYPE](FULL-ANYTYPE.md) |
| AppFlowy | 175 | **95.3%** | 97.1% | 94.0% | 2 | [FULL-APPFLOWY](FULL-APPFLOWY.md) |
| Todoist | 151 | **95.3%** | 96.3% | 95.3% | 4 | [FULL-TODOIST](FULL-TODOIST.md) |
| AFFiNE | 174 | **93.6%** | 95.6% | 92.9% | 3 | [FULL-AFFINE](FULL-AFFINE.md) |
| Taskwarrior 3 | 227 | **93.4%** | 94.7% | 96.6% | 8 | [FULL-TASKWARRIOR](FULL-TASKWARRIOR.md) |
| Things 3 | 70 | **89.4%** | 92.4% | 88.2% | 2 | [FULL-THINGS](FULL-THINGS.md) |

Checklist changes: Taskwarrior +22 CLI rows (a CLI now exists; aliases and rc overrides now count), Mindwtr +13, Zettelkasten +3, AppFlowy +1, AFFiNE +2. Two High bugs: the Repeat mode menu throws (`MODES` undefined in js/tasks/repeat-modes.js) and completing a repeating task keeps the old planned date. Most-reported Medium bug: "linkify is not defined" when leaving a page editor (Plane, Anytype, AppFlowy, AFFiNE). Round-9 regressions (calendar subscriptions lost after reload) and all round-3 Plane/AFFiNE bugs are confirmed fixed. Older rounds below are kept for reference.

## Round 9
**Round 9:** Trellis commit `b99e899` (wave 11: notes, search, look-and-feel modes, performance at scale; red-team rounds 1–3 hardening), audited 2026-11-18 by six independent auditors following [RUBRIC.md](RUBRIC.md), each on a frozen copy. Every Present row has a test the auditor wrote and ran; integrations needing outside accounts were tested against local fakes only. Auditors also checked whether the security hardening removed anything users rely on.

| Tool | Rows | Coverage | Incl. partial | Round 8 | Round 1 | Report |
|---|---|---|---|---|---|---|
| Super Productivity | 209 | **98.1%** | 98.1% | 98.0% | 65.8% | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| Vikunja (single-user) | 151 | **98.0%** | 98.7% | 99.3% | 75.7% | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| TickTick | 124 | **96.6%** | 98.3% | 95.8% | 71.6% | [FULL-TICKTICK](FULL-TICKTICK.md) |
| Todoist | 151 | **95.3%** | 95.9% | 93.9% | 62.1% | [FULL-TODOIST](FULL-TODOIST.md) |
| OmniFocus 4 | 82 | **94.9%** | 96.8% | 96.1% | 63.9% | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| Mindwtr | 354 | **94.6%** | 95.5% | 95.5% | 72.1% | [FULL-MINDWTR](FULL-MINDWTR.md) |
| AppFlowy | 174 | **94.0%** | 95.5% | 96.3% | 45.3% | [FULL-APPFLOWY](FULL-APPFLOWY.md) |
| Microsoft To Do | 80 | **92.4%** | 94.3% | 91.0% | 58.0% | [FULL-MSTODO](FULL-MSTODO.md) |
| Things 3 | 70 | **88.2%** | 91.9% | 91.0% | 60.0% | [FULL-THINGS](FULL-THINGS.md) |
| Zettelkasten tools | 135 | **77.6%** | 83.2% | 62.8% | — | [FULL-ZETTELKASTEN](FULL-ZETTELKASTEN.md) |

Builder claims re-tested in round 9: 39 confirmed, 2 rejected (Zettelkasten #86 citations on export — Markdown only, two styles; #109 Obsidian attachments over 2 MB not imported). All round-8 bugs confirmed fixed (SSRF incl. DNS rebinding, PWA cache, PWA Web Push, server push reminders, restore of pages/notes, link rename, Ctrl+K).

Dips: AppFlowy and the Zettelkasten checklist gained new rows that are gaps (AppFlowy on round-8 rows: 96.3%, unchanged). OmniFocus, Things and Mindwtr dropped from one regression — subscribed calendars vanished after a reload (start-up now waits for the language file) — fixed in `c6fb0c8` with a regression test. Vikunja dropped because the new secret redactor masked the "copy your new API token" banner.

## AFFiNE, Plane and Anytype (added 2026-11-20; round 3 at `8069f81`, 2026-11-21)

| Tool | Rows | Round 3 | Incl. partial | Round 2 (`e0a786f`) | Round 1 (`0f54323`) |
|---|---|---|---|---|---|
| Plane | 132 | **93.9%** | 97.0% | 86.4% / 92.0% | 65.1% / 77.4% |
| AFFiNE | 172 | **92.9%** | 95.3% | 81.0% / 86.9% | 53.0% / 59.6% |
| Anytype | 134 | **85.6%** | 90.9% | 80.3% / 87.5% | 57.0% / 71.1% |

Round 3 tested shared spaces end to end with three browser contexts against real servers. All round-2 bugs confirmed fixed. New bugs: Plane 8 (two High: space content publishable by editors through the personal server; an open editor overwriting merged remote edits), AFFiNE 6, Anytype 3; fixes in progress. Round-3 reports replace the round-2 ones in this folder when the fixes land.

## Taskwarrior (added 2026-11-21; round 1 at `8c20f36`, round 2 at `e6da6cd`, round 3 at `0d7ee76`)

| Tool | Rows | Round 3 | Incl. partial | Round 2 (`e6da6cd`) | Round 1 (`8c20f36`) | Report |
|---|---|---|---|---|---|---|
| Taskwarrior 3 (with taskwarrior-tui, Timewarrior, Bugwarrior) | 205 | **96.6%** | 97.8% | 89.7% / 93.6% | 58.9% / 71.3% | [FULL-TASKWARRIOR](FULL-TASKWARRIOR.md) |

Round 3 confirmed the round-2 fixes (14 rows up, none down; partial rows left: 19, 47, 106, 194, 203) and found 12 new bugs, among them `limit:N` letting select-all and bulk actions reach hidden rows, bulk confirmation bypassed by the right-click menu and Archive, space-joined property terms matching nothing, the server before-write hook refusing writes over 500 changes (so large task-source pulls never finished) and failing open batch by batch, and `priority:H` leaving out Urgent tasks. The round-3 fixes (appendix "Round-3 fixes" of the report) fix bugs 1–12 and the `+tag` gap and close rows 47 and 106; if the next audit confirms them coverage would be 97.5% / 98.3%. Bug 13 (large imports block the page) is with the import-performance work. The round-4 builders then closed the last three partial rows (appendix "Remaining partial rows" of the report): 19 (plug-in attributes, `task.uda`), 194 (user shortcuts 1–9 running commands, plug-in commands or scripts) and 203 (nine more issue trackers, 23 in all); if the next audit confirms those and rows 47 and 106, coverage would be 201 ÷ 203 = 99.0% / 99.0% (no partial rows left). The table keeps the audited round-3 figures until then.

Round 2 (after waves A and B; kept for reference) found 11 bugs, among them the server before-write hook seeing only the first 50 changes of a write, two readings of Taskwarrior's priority H, a `priority:H` context hiding the tasks it creates, `NOT +VIRTUAL` and modifiers on properties matching nothing, stale colour-rule tints after a theme switch and re-imports re-creating deleted tasks. The round-2 follow-up (appendix "Round-2 fixes" of the report) fixes bugs 2, 3, 4, 5, 7 and 10 and closes rows 42, 45–47, 53, 65, 67, 68, 106, 134, 144, 145, 151, 200 and 201; if the next audit confirms those claims coverage would be 97.0% / 98.0%.

Round 1 found 4 bugs (`NOT x` search, `/done` without a completion time, day-first slash dates, "Blocked by" not blocking) and ranked 15 gaps; urgency, the date vocabulary, virtual tags and Taskwarrior import were the weakest areas. Wave A fixed the bugs and built the importer / exporter, the date words, the filter modifiers and virtual tags, searchable comments, repeat synonyms and occurrences ahead, the expiry date and short ids; if the next audit confirms its row claims (appendix of the report) coverage would be 74.8% / 82.4%. Wave B (urgency, global properties, undo, hooks, filter contexts, history, report options, colour rules) is separate.

### Round 2 (kept for reference)


Independent auditors, same rubric, frozen copies. Builder claims were re-tested row by row.

| Tool | Rows | Coverage | Incl. partial | Round 1 (`0f54323`) | Report |
|---|---|---|---|---|---|
| Plane | 132 | **86.4%** | 92.0% | 65.1% / 77.4% | [FULL-PLANE](FULL-PLANE.md) |
| AFFiNE | 171 | **81.0%** | 86.9% | 53.0% / 59.6% | [FULL-AFFINE](FULL-AFFINE.md) |
| Anytype | 134 | **80.3%** | 87.5% | 57.0% / 71.1% | [FULL-ANYTYPE](FULL-ANYTYPE.md) |

Builder claims disputed in round 2: Plane 3 rows (required properties per type, pull-request linking needs a manual click on GitHub and GitLab), AFFiNE 4 rows (AI mind map / slides into the canvas, whiteboard sharing, mixed collections), Anytype 5 rows (files property, object type limit, property library, property block, template values). Bugs found: Plane 6, AFFiNE 2, Anytype 7 (one High: Property settings never open). All round-1 bugs confirmed fixed.

**Bugs found in round 9 (fixes in wave 12):** calendar subscriptions lost after reload (fixed `c6fb0c8`); plain web page can't save past the localStorage quota and showed a connection error (message fixed `c6fb0c8`, IndexedDB overflow pending); headings smaller than body text on pages (fixed `4783ca7`); new API token shown as "[redacted]"; in-row editor 30–66 px below its row after scrolling; Jira worklogs from a web page bypass the server; Mindwtr Jira `props.description` dropped; 6 security strings untranslated; empty-page cold start over budget; `[[` picker slow on first use in a 5,000-note box.

## Round 8

**Round 8:** Trellis commit `f8b0fa1` (wave 10 + Zettelkasten mode), audited 2026-11-17 by six independent auditors following [RUBRIC.md](RUBRIC.md), each on a frozen copy of that commit. A Zettelkasten benchmark (The Archive, Zettlr, Obsidian as a Zettelkasten, Luhmann/Ahrens method) joined this round.
Every row scored **Present** has a test the auditor wrote and ran (browser, or a real sync-server / PWA / desktop-web run). Builder claims were re-tested, not trusted. Integrations that need outside accounts (Google, Microsoft, Dropbox, GitHub, Gitea, Redmine, Jira, OpenProject, Azure DevOps, Linear, Trello, Unsplash, Slack, push services, hosted AI providers) were tested against local fakes of those services only.

**Coverage** = Present ÷ (all rows − N/A − native-only). **Incl. partial** counts Partial as half.

| Tool | Basis | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial | Round 7 | Round 1 | Report |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Vikunja (single-user) | docs | 150 | 148 | 0 | 0 | 1 | 0 | 1 | **99.3%** | 99.3% | 99.3% | 75.7% | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| Super Productivity | docs + code | 208 | 201 | 0 | 0 | 4 | 2 | 1 | **98.0%** | 98.0% | 96.6% | 65.8% | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| AppFlowy | release notes + code | 170 | 156 | 3 | 1 | 2 | 5 | 3 | **96.3%** | 97.2% | 95.7% | 45.3% | [FULL-APPFLOWY](FULL-APPFLOWY.md) |
| OmniFocus 4 | knowledge | 81 | 74 | 2 | 0 | 1 | 3 | 1 | **96.1%** | 97.4% | 96.1% | 63.9% | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| TickTick | knowledge | 123 | 113 | 5 | 0 | 0 | 4 | 1 | **95.8%** | 97.9% | 96.5% | 71.6% | [FULL-TICKTICK](FULL-TICKTICK.md) |
| Mindwtr | docs | 353 | 319 | 3 | 2 | 10 | 8 | 11 | **95.5%** | 96.0% | 94.2% | 72.1% | [FULL-MINDWTR](FULL-MINDWTR.md) |
| Todoist | knowledge | 150 | 138 | 4 | 3 | 2 | 1 | 2 | **93.9%** | 95.2% | 93.8% | 62.1% | [FULL-TODOIST](FULL-TODOIST.md) |
| Microsoft To Do | knowledge | 79 | 71 | 4 | 3 | 0 | 0 | 1 | **91.0%** | 93.6% | 92.2% | 58.0% | [FULL-MSTODO](FULL-MSTODO.md) |
| Things 3 | knowledge | 69 | 61 | 3 | 1 | 2 | 1 | 1 | **91.0%** | 93.3% | 91.0% | 60.0% | [FULL-THINGS](FULL-THINGS.md) |
| Zettelkasten tools (new) | knowledge (docs sites blocked) | 130 | 81 | 19 | 28 | 1 | 0 | 1 | **62.8%** | 70.2% | — | — | [FULL-ZETTELKASTEN](FULL-ZETTELKASTEN.md) |

TickTick dips only from 4 added rows (on round-7 rows it is unchanged at 96.5%). Microsoft To Do dips because the auditor tested two-device browser sync against the real server for the first time and found a service-worker caching bug (present since before wave 10).

## Builder claims re-tested in round 8

| Tool | Claimed since round 7 | Confirmed | Rejected |
|---|---|---|---|
| Mindwtr | 10 | 9 | 1 (row 170: Web Push can't be switched on from any web build) |
| Super Productivity | 4 | 4 | 0 |
| Vikunja | 0 | — | — |
| Todoist | 4 | 3 | 1 (#35: same Web Push problem) |
| Microsoft To Do | 0 | — | — |
| TickTick / Things / OmniFocus | 5 | 5 | 0 |
| AppFlowy | 8 | 8 | 0 |

**Bugs found in round 8 (fixes in progress):** SSRF in webhook / Slack / push delivery (host names not resolved; Slack and push follow redirects) — confirmed by four auditors; PWA service worker caches `/v1/data` when the sync server serves the app (other devices' changes never arrive, new local tasks vanish); Web Push can't be enabled in the PWA; server push skips default and date-only reminders; Merge restore drops document pages; Replace restore doesn't undo slip-box note edits/purges; renaming a note breaks [[Title]] links; Zettelkasten export/import loses Folgezettel origin; Ctrl+K "new project" + Enter opens Settings.

## Builder claims re-tested in round 7

| Tool | Claimed since round 6 | Confirmed | Rejected |
|---|---|---|---|
| Mindwtr | 5 | 5 | 0 |
| Super Productivity | 6 | 5 | 1 (SP-X05: moving tracking between devices loses time) |
| Vikunja | 5 | 5 | 0 |
| Todoist | 1 | 1 | 0 |
| Microsoft To Do | 2 | 2 | 0 |
| TickTick | 2 | 2 | 0 |
| Things 3 | 4 | 4 | 0 |
| OmniFocus 4 | 4 | 4 | 0 |
| AppFlowy | 10 | 10 | 0 |

**Regressions found in round 7 (wave 9):** a Replace backup restore no longer reset document pages (fixed in `7ac2196`, test `restore-pages.smoke.js`); with a sync server connected, tracked time stopped growing after ~9–10 minutes (SP-X06, fix in progress).

## Builder claims re-tested in round 6

| Tool | Claimed since round 5 | Confirmed | Rejected |
|---|---|---|---|
| Mindwtr | 5 | 5 | 0 |
| Super Productivity | 5 | 4 | 1 (tour has no time-tracking / Planner step) |
| Vikunja | 2 | 2 | 0 |
| Todoist | 2 | 2 | 0 |
| Microsoft To Do | 2 | 2 | 0 |
| TickTick | 4 | 4 | 0 |
| Things 3 | 2 | 2 | 0 |
| OmniFocus 4 | 3 | 2 | 1 (plug-in object model still a subset) |
| AppFlowy | 84 | 82 | 2 (AI translate has no per-property language; PDF export is the print dialog) |

The wave-8 AI layer also closed rows nobody claimed (Mindwtr Clarify/Breakdown/review analysis, Todoist AI breakdown, To Do suggested steps).

## Builder claims re-tested in round 5

| Tool | Claimed since round 4 | Confirmed | Rejected |
|---|---|---|---|
| Mindwtr | 7 | 6 | 1 (some UI text still English in all languages) |
| Super Productivity | 3 | 3 | 0 |
| Vikunja | 2 | 1 | 1 (Trello sign-in loses the token in the installed app) |
| Todoist | 3 | 3 | 0 |
| Microsoft To Do | 2 | 2 (one sub-claim failed: Planner deletes) | 0 |
| TickTick | 3 | 3 | 0 |
| Things 3 | 3 | 3 | 0 |
| OmniFocus 4 | 2 | 1 | 1 (plug-in commands not reachable from menus/palette) |

Rejected claims, bugs found and the remaining gap list are in each report. Earlier rounds' reports are in git history.
"Knowledge" = checklist built from product knowledge (official help sites unreachable from the audit environment). "Docs" and "docs + code" checklists come from the tools' own documentation and source.
