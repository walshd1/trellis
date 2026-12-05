# Full benchmark rubric (shared by all auditors)

You are an independent auditor. Existing reports in /home/user/trellis/docs/ (PARITY-REPORT.md, PARITY-REAUDIT.md, BENCH-*.md) are UNVERIFIED claims written partly by the people who built the code. Use them only as a starting checklist. Do not trust their statuses. Do NOT modify app code; write only your report, scripts and results.

## App under test
- Trellis repo: /home/user/trellis (branch feat/sync-and-native, latest commit). App: app/index.html + app/js/**/*.js (read app/CONTRACT.md and app/UI-CONTRACT.md first). Server: server/. Native: desktop/, mobile/, app/js/platform/platform.js (native-only rows are scored "Native — not testable here" unless testable via the PWA build: `node scripts/build-web.js pwa` → dist/web-pwa).
- Browser: Playwright (`require('playwright')`, run with NODE_PATH=/opt/node22/lib/node_modules). Open file:///home/user/trellis/app/index.html in local mode. Load example data with `await page.evaluate(() => ACT.examples())` or create the data each test needs. Pin time with `page.clock.install({ time: new Date('2026-11-16T10:00:00') })` before navigation when dates matter. Test desktop at 1280×860; layout/mobile rows also at 400×860 (and dark mode via `colorScheme: 'dark'` where relevant).
- Fail any check that throws a page error.

## Status definitions (apply strictly)
- **Present** — implemented AND behaves as the reference tool does for the core of the feature; you exercised it in the browser (or, for server/sync/parser logic, with a real run: node test harness, local server, etc.) and it passed.
- **Partial** — exists but misses a documented aspect, or only works in some views/modes. Say exactly what is missing.
- **Missing** — not implemented, or implemented but does not work.
- **Different by design** — Trellis deliberately does it another way that achieves the same user goal (explain the difference).
- **N/A (web)** — impossible in a web page / claude.ai artifact (e.g. location reminders) and no native implementation exists.
- **Native — not testable here** — implemented only in native code (desktop/mobile) that can't be run in this container.
Every Present row must have a test that actually ran. No sampling: test every row you mark Present.

## Checklist completeness
Before scoring, make sure the checklist covers the tool's user-facing personal-use features completely. Add rows the existing report missed; remove duplicates; note added/removed rows.

## Output per tool (Markdown)
1. Header: tool, source basis (docs+code / docs / knowledge-based), date, Trellis commit (`git -C /home/user/trellis rev-parse --short HEAD`).
2. Score table: counts per status; **Coverage = Present ÷ (all rows − N/A − Native)**; **Coverage incl. partial = (Present + 0.5 × Partial) ÷ same denominator**.
3. Group breakdown (same counts per feature group).
4. Full table: # | group | feature (reference behaviour, one line, your own words) | source | status | evidence (test id + file:function) | gap note.
5. "Changed vs previous report": rows whose status you changed, with reason.
6. Prioritised gap list (S ≤ 1 day, M ≤ 1 week, L > 1 week).
Keep test scripts in your folder under /tmp/claude-0/-home-user-trellis/8387b6e4-aca0-5419-aa18-c1bc87381bfe/scratchpad/fullbench/<your-folder>/ with a single runner and a JSON results file (row id → pass/fail + message).
