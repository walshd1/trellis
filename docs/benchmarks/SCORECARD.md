# Trellis benchmark scorecard

**Round 7:** Trellis commit `54a489e` (wave 9), audited 2026-11-17 by five independent auditors following [RUBRIC.md](RUBRIC.md), each on a frozen copy of that commit.
Every row scored **Present** has a test the auditor wrote and ran (browser, or a real sync-server / PWA / desktop-web run). Builder claims were re-tested, not trusted. Integrations that need outside accounts (Google, Microsoft, Dropbox, GitHub, Gitea, Redmine, Trello, Unsplash, hosted AI providers) were tested against local fakes of those services only.

**Coverage** = Present ÷ (all rows − N/A − native-only). **Incl. partial** counts Partial as half.

| Tool | Basis | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial | Round 6 | Round 1 | Report |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Vikunja (single-user) | docs | 150 | 148 | 0 | 0 | 1 | 0 | 1 | **99.3%** | 99.3% | 96.6% | 75.7% | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| Super Productivity | docs + code | 208 | 198 | 2 | 1 | 4 | 2 | 1 | **96.6%** | 97.1% | 95.6% | 65.8% | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| TickTick | knowledge | 119 | 110 | 4 | 0 | 0 | 4 | 1 | **96.5%** | 98.2% | 95.6% | 71.6% | [FULL-TICKTICK](FULL-TICKTICK.md) |
| OmniFocus 4 | knowledge | 80 | 73 | 2 | 0 | 1 | 3 | 1 | **96.1%** | 97.4% | 93.4% | 63.9% | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| AppFlowy | release notes + code | 169 | 154 | 4 | 1 | 2 | 5 | 3 | **95.7%** | 96.9% | 93.1% | 45.3% | [FULL-APPFLOWY](FULL-APPFLOWY.md) |
| Mindwtr | docs | 350 | 311 | 5 | 3 | 11 | 9 | 11 | **94.2%** | 95.0% | 95.0% | 72.1% | [FULL-MINDWTR](FULL-MINDWTR.md) |
| Todoist | knowledge | 149 | 137 | 4 | 3 | 2 | 1 | 2 | **93.8%** | 95.2% | 93.1% | 62.1% | [FULL-TODOIST](FULL-TODOIST.md) |
| Microsoft To Do | knowledge | 78 | 71 | 3 | 3 | 0 | 0 | 1 | **92.2%** | 94.2% | 92.1% | 58.0% | [FULL-MSTODO](FULL-MSTODO.md) |
| Things 3 | knowledge | 69 | 61 | 3 | 1 | 2 | 1 | 1 | **91.0%** | 93.3% | 88.1% | 60.0% | [FULL-THINGS](FULL-THINGS.md) |

Mindwtr's headline dips only because the auditor added 10 rows from Mindwtr's current feature map (3 Missing: settings search, task age, 12/24-hour format); on the 340 round-6 rows it is 96.0%.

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
