# Trellis benchmark scorecard

**Round 5:** Trellis commit `c5b1d82`, audited 2026-11-17 by four independent auditors following [RUBRIC.md](RUBRIC.md), each on a frozen copy of that commit.
Every row scored **Present** has a test the auditor wrote and ran (browser, or a real sync-server / PWA / desktop-web run). Builder claims were re-tested, not trusted. Integrations that need outside accounts (Google, Microsoft, Dropbox, GitHub, Gitea, Redmine, Trello) were tested against local fakes of those services only.

**Coverage** = Present ÷ (all rows − N/A − native-only). **Incl. partial** counts Partial as half.

| Tool | Basis | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial | Round 4 | Round 1 | Report |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Vikunja (single-user) | docs | 150 | 143 | 1 | 0 | 5 | 0 | 1 | **96.0%** | 96.3% | 96.0% | 75.7% | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| TickTick | knowledge | 118 | 108 | 4 | 1 | 0 | 4 | 1 | **95.6%** | 97.3% | 95.5% | 71.6% | [FULL-TICKTICK](FULL-TICKTICK.md) |
| OmniFocus 4 | knowledge | 79 | 71 | 3 | 0 | 1 | 3 | 1 | **94.7%** | 96.7% | 94.7% | 63.9% | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| Super Productivity | docs + code | 207 | 192 | 2 | 1 | 9 | 2 | 1 | **94.1%** | 94.6% | 94.6% | 65.8% | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| Mindwtr | docs | 340 | 301 | 2 | 0 | 17 | 8 | 12 | **94.1%** | 94.4% | 93.0% | 72.1% | [FULL-MINDWTR](FULL-MINDWTR.md) |
| Todoist | knowledge | 147 | 132 | 6 | 4 | 2 | 1 | 2 | **91.7%** | 93.8% | 90.8% | 62.1% | [FULL-TODOIST](FULL-TODOIST.md) |
| Things 3 | knowledge | 67 | 59 | 3 | 1 | 2 | 1 | 1 | **90.8%** | 93.1% | 89.1% | 60.0% | [FULL-THINGS](FULL-THINGS.md) |
| Microsoft To Do | knowledge | 77 | 67 | 5 | 4 | 0 | 0 | 1 | **88.2%** | 91.4% | 88.0% | 58.0% | [FULL-MSTODO](FULL-MSTODO.md) |

Some round-5 scores dip slightly against round 4 only because auditors added checklist rows (no row went down).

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
