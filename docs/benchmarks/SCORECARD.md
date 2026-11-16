# Trellis benchmark scorecard

Trellis commit `103e6cb`, audited 2026-11-16 by four independent auditors following [RUBRIC.md](RUBRIC.md).
Every row scored **Present** has a test that ran and passed (browser, or a real sync-server / PWA run).

**Coverage** = Present ÷ (all rows − N/A − native-only). **Incl. partial** counts Partial as half.

| Tool | Basis | Rows | Present | Partial | Missing | By design | N/A | Native | Coverage | Incl. partial | Report |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Mindwtr | docs | 333 | 225 | 48 | 22 | 17 | 8 | 13 | **72.1%** | 79.8% | [FULL-MINDWTR](FULL-MINDWTR.md) |
| Vikunja (single-user) | docs | 148 | 112 | 21 | 10 | 5 | 0 | 0 | **75.7%** | 82.8% | [FULL-VIKUNJA](FULL-VIKUNJA.md) |
| TickTick | knowledge | 107 | 73 | 21 | 8 | 0 | 4 | 1 | **71.6%** | 81.9% | [FULL-TICKTICK](FULL-TICKTICK.md) |
| Super Productivity | docs + code | 202 | 131 | 39 | 20 | 9 | 3 | 0 | **65.8%** | 75.6% | [FULL-SUPERPROD](FULL-SUPERPROD.md) |
| OmniFocus 4 | knowledge | 76 | 46 | 21 | 3 | 2 | 3 | 1 | **63.9%** | 78.5% | [FULL-OMNIFOCUS](FULL-OMNIFOCUS.md) |
| Todoist | knowledge | 135 | 82 | 36 | 13 | 1 | 1 | 2 | **62.1%** | 75.8% | [FULL-TODOIST](FULL-TODOIST.md) |
| Things 3 | knowledge | 62 | 36 | 15 | 7 | 2 | 1 | 1 | **60.0%** | 72.5% | [FULL-THINGS](FULL-THINGS.md) |
| Microsoft To Do | knowledge | 70 | 40 | 15 | 13 | 1 | 0 | 1 | **58.0%** | 68.8% | [FULL-MSTODO](FULL-MSTODO.md) |

"Knowledge" = checklist built from product knowledge (official help sites unreachable from the audit environment); uncertain features are marked in each report. "Docs" and "docs + code" checklists come from the tools' own documentation and source.

Bugs found during the audit are listed in each report's gap section.
