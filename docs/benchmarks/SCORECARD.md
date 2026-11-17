# Trellis benchmark scorecard

**Round 4:** Trellis commit `d4d5aea` (some auditors re-ran on later commits up to `fa79729`, which only add translations and a workspace fix), audited 2026-11-17 by four independent auditors following [RUBRIC.md](RUBRIC.md).
Every row scored **Present** has a test the auditor wrote and ran (browser, or a real sync-server / PWA / desktop-web run). Builder claims were re-tested, not trusted. Integrations that need outside accounts (Google, Microsoft, Dropbox, GitHub, Gitea, Redmine, Trello) were tested against local fakes of those services only.

**Coverage** = Present ÷ (all rows − N/A − native-only). **Incl. partial** counts Partial as half.

| Tool | Basis | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial | Round 3 | Round 1 | Report |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Vikunja (single-user) | docs | 150 | 143 | 1 | 0 | 5 | 0 | 1 | **96.0%** | 96.3% | 95.3% | 75.7% | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| TickTick | knowledge | 116 | 106 | 4 | 1 | 0 | 4 | 1 | **95.5%** | 97.3% | 91.7% | 71.6% | [FULL-TICKTICK](FULL-TICKTICK.md) |
| OmniFocus 4 | knowledge | 79 | 71 | 3 | 0 | 1 | 3 | 1 | **94.7%** | 96.7% | 91.9% | 63.9% | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| Super Productivity | docs + code | 205 | 191 | 2 | 0 | 9 | 2 | 1 | **94.6%** | 95.0% | 91.1% | 65.8% | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| Mindwtr | docs | 337 | 294 | 4 | 1 | 17 | 8 | 13 | **93.0%** | 93.7% | 92.1% | 72.1% | [FULL-MINDWTR](FULL-MINDWTR.md) |
| Todoist | knowledge | 145 | 129 | 7 | 4 | 2 | 1 | 2 | **90.8%** | 93.3% | 86.5% | 62.1% | [FULL-TODOIST](FULL-TODOIST.md) |
| Things 3 | knowledge | 66 | 57 | 4 | 1 | 2 | 1 | 1 | **89.1%** | 92.2% | 87.3% | 60.0% | [FULL-THINGS](FULL-THINGS.md) |
| Microsoft To Do | knowledge | 76 | 66 | 4 | 5 | 0 | 0 | 1 | **88.0%** | 90.7% | 86.5% | 58.0% | [FULL-MSTODO](FULL-MSTODO.md) |

## Builder claims re-tested in round 4

| Tool | Claimed since round 3 | Confirmed | Rejected |
|---|---|---|---|
| Mindwtr | 7 | 6 | 1 (workspace isolation leak — fixed in `7d67c22`) |
| Super Productivity | 10 | 9 | 1 |
| Vikunja | 5 | 5 | 0 |
| Todoist | 13 | 11 | 2 |
| Microsoft To Do | 5 | 5 | 0 |
| TickTick | 8 | 8 | 0 |
| Things 3 | 6 | 6 | 0 |
| OmniFocus 4 | 6 | 6 | 0 |

Rejected claims, bugs found and the remaining gap list are in each report. Earlier rounds' reports are in git history.
"Knowledge" = checklist built from product knowledge (official help sites unreachable from the audit environment). "Docs" and "docs + code" checklists come from the tools' own documentation and source.
