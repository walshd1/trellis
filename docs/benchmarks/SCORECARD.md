# Trellis benchmark scorecard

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
