# Trellis benchmark scorecard

**Round 6:** Trellis commit `307fb75`, audited 2026-11-17 by five independent auditors following [RUBRIC.md](RUBRIC.md), each on a frozen copy of that commit. AppFlowy joined in this cycle (its round 1 was commit `e8cf2f7`).
Every row scored **Present** has a test the auditor wrote and ran (browser, or a real sync-server / PWA / desktop-web run). Builder claims were re-tested, not trusted. Integrations that need outside accounts (Google, Microsoft, Dropbox, GitHub, Gitea, Redmine, Trello, Unsplash, hosted AI providers) were tested against local fakes of those services only.

**Coverage** = Present ÷ (all rows − N/A − native-only). **Incl. partial** counts Partial as half.

| Tool | Basis | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial | Round 5 | Round 1 | Report |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Vikunja (single-user) | docs | 150 | 144 | 1 | 0 | 4 | 0 | 1 | **96.6%** | 97.0% | 96.0% | 75.7% | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| Super Productivity | docs + code | 207 | 195 | 2 | 0 | 7 | 2 | 1 | **95.6%** | 96.1% | 94.1% | 65.8% | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| TickTick | knowledge | 119 | 109 | 5 | 0 | 0 | 4 | 1 | **95.6%** | 97.8% | 95.6% | 71.6% | [FULL-TICKTICK](FULL-TICKTICK.md) |
| Mindwtr | docs | 340 | 305 | 3 | 0 | 13 | 8 | 11 | **95.0%** | 95.5% | 94.1% | 72.1% | [FULL-MINDWTR](FULL-MINDWTR.md) |
| OmniFocus 4 | knowledge | 80 | 71 | 4 | 0 | 1 | 3 | 1 | **93.4%** | 96.1% | 94.7% | 63.9% | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| AppFlowy | release notes + code | 167 | 148 | 9 | 0 | 2 | 5 | 3 | **93.1%** | 95.9% | — | 45.3% | [FULL-APPFLOWY](FULL-APPFLOWY.md) |
| Todoist | knowledge | 148 | 135 | 5 | 3 | 2 | 1 | 2 | **93.1%** | 94.8% | 91.7% | 62.1% | [FULL-TODOIST](FULL-TODOIST.md) |
| Microsoft To Do | knowledge | 77 | 70 | 3 | 3 | 0 | 0 | 1 | **92.1%** | 94.1% | 88.2% | 58.0% | [FULL-MSTODO](FULL-MSTODO.md) |
| Things 3 | knowledge | 69 | 59 | 5 | 1 | 2 | 1 | 1 | **88.1%** | 91.8% | 90.8% | 60.0% | [FULL-THINGS](FULL-THINGS.md) |

OmniFocus and Things dip against round 5 only because auditors added checklist rows that are Partial; on round-5 rows alone they are 94.7% and 90.8% (unchanged), TickTick 96.5%. No row went down.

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
