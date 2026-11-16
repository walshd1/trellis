# Trellis benchmark scorecard

**Round 2:** Trellis commit `e27fa60`, audited 2026-11-16 by four independent auditors following [RUBRIC.md](RUBRIC.md).
Every row scored **Present** has a test that the auditor wrote and ran (browser, or a real sync-server / PWA run). Builder claims were re-tested, not trusted.

**Coverage** = Present ÷ (all rows − N/A − native-only). **Incl. partial** counts Partial as half.

| Tool | Basis | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial | Round 1 | Report |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Vikunja (single-user) | docs | 149 | 132 | 8 | 3 | 5 | 0 | 1 | **89.2%** | 91.9% | 75.7% | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| TickTick | knowledge | 111 | 93 | 13 | 0 | 0 | 4 | 1 | **87.7%** | 93.9% | 71.6% | [FULL-TICKTICK](FULL-TICKTICK.md) |
| Mindwtr | docs | 334 | 273 | 14 | 9 | 17 | 8 | 13 | **87.2%** | 89.5% | 72.1% | [FULL-MINDWTR](FULL-MINDWTR.md) |
| Super Productivity | docs + code | 205 | 162 | 23 | 8 | 9 | 2 | 1 | **80.2%** | 85.9% | 65.8% | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| OmniFocus 4 | knowledge | 77 | 57 | 11 | 3 | 2 | 3 | 1 | **78.1%** | 85.6% | 63.9% | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| Microsoft To Do | knowledge | 74 | 57 | 7 | 8 | 1 | 0 | 1 | **78.1%** | 82.9% | 58.0% | [FULL-MSTODO](FULL-MSTODO.md) |
| Todoist | knowledge | 141 | 103 | 25 | 8 | 2 | 1 | 2 | **74.6%** | 83.7% | 62.1% | [FULL-TODOIST](FULL-TODOIST.md) |
| Things 3 | knowledge | 64 | 46 | 10 | 4 | 2 | 1 | 1 | **74.2%** | 82.3% | 60.0% | [FULL-THINGS](FULL-THINGS.md) |

## Builder claims re-tested in round 2

| Tool group | Claimed fixed | Confirmed | Rejected (now Partial) |
|---|---|---|---|
| Mindwtr | 56 | 49 | 7 |
| Super Productivity | 29 | 28 | 1 |
| Vikunja | 19 | 19 | 0 |
| Todoist | 16 | 14 | 2 |
| Microsoft To Do | 10 | 10 | 0 |
| TickTick | 16 | 16 | 0 |
| Things 3 | 8 | 8 | 0 |
| OmniFocus 4 | 7 | 7 | 0 |

Round 1 (commit `103e6cb`) reports are kept in git history. "Knowledge" = checklist built from product knowledge (official help sites unreachable from the audit environment). "Docs" and "docs + code" checklists come from the tools' own documentation and source. Bugs and rejected claims are listed in each report.
