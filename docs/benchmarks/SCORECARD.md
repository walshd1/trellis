# Trellis benchmark scorecard

**Round 3:** Trellis commit `d297ac0` (re-checked at `124042b`, which only adds translation files), audited 2026-11-16 by four independent auditors following [RUBRIC.md](RUBRIC.md).
Every row scored **Present** has a test the auditor wrote and ran (browser, or a real sync-server / PWA run). Builder claims were re-tested, not trusted. Integrations that need outside accounts (Google, Outlook, Dropbox, GitHub) were tested against local fakes of those services only.

**Coverage** = Present ÷ (all rows − N/A − native-only). **Incl. partial** counts Partial as half.

| Tool | Basis | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial | Round 2 | Round 1 | Report |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Vikunja (single-user) | docs | 150 | 142 | 2 | 0 | 5 | 0 | 1 | **95.3%** | 96.0% | 89.2% | 75.7% | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| Mindwtr | docs | 336 | 290 | 6 | 2 | 17 | 8 | 13 | **92.1%** | 93.0% | 87.2% | 72.1% | [FULL-MINDWTR](FULL-MINDWTR.md) |
| OmniFocus 4 | knowledge | 78 | 68 | 4 | 0 | 2 | 3 | 1 | **91.9%** | 94.6% | 78.1% | 63.9% | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| TickTick | knowledge | 114 | 100 | 7 | 2 | 0 | 4 | 1 | **91.7%** | 95.0% | 87.7% | 71.6% | [FULL-TICKTICK](FULL-TICKTICK.md) |
| Super Productivity | docs + code | 205 | 184 | 8 | 1 | 9 | 2 | 1 | **91.1%** | 93.1% | 80.2% | 65.8% | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| Things 3 | knowledge | 65 | 55 | 5 | 1 | 2 | 1 | 1 | **87.3%** | 91.3% | 74.2% | 60.0% | [FULL-THINGS](FULL-THINGS.md) |
| Todoist | knowledge | 144 | 122 | 13 | 4 | 2 | 1 | 2 | **86.5%** | 91.1% | 74.6% | 62.1% | [FULL-TODOIST](FULL-TODOIST.md) |
| Microsoft To Do | knowledge | 75 | 64 | 6 | 4 | 0 | 0 | 1 | **86.5%** | 90.5% | 78.1% | 58.0% | [FULL-MSTODO](FULL-MSTODO.md) |

## Builder claims re-tested in round 3

| Tool | Claimed since round 2 | Confirmed | Rejected |
|---|---|---|---|
| Mindwtr | 13 | 10 | 3 |
| Super Productivity | 25 | 21 | 4 |
| Vikunja | 10 | 9 | 1 |
| Todoist | 16 | 14 | 2 |
| Microsoft To Do | 8 | 7 | 1 |
| TickTick | 8 | 7 | 1 |
| Things 3 | 5 | 4 | 1 |
| OmniFocus 4 | 7 | 7 | 0 |

Rejected claims, bugs found and the remaining gap list are in each report. Earlier rounds' reports are in git history.
"Knowledge" = checklist built from product knowledge (official help sites unreachable from the audit environment). "Docs" and "docs + code" checklists come from the tools' own documentation and source.
