# Documents

Every file under `docs/` with its status. **Living**: describes the product as it is now and is kept current.
**Plan**: a design or plan, partly or fully carried out; check the code before relying on its snapshot of the code.
**Record**: dated and frozen, kept for history; don't plan from it. **Generated**: written by a script, never edited by
hand. `scripts/docs-index.test.js` checks that every file under `docs/` has a row here and every row names a file.

## Guides for people who run or use Trellis

| Document | Status | About |
|---|---|---|
| `FEATURES.md` | Living | Every feature of the app, one row each, grouped by area, with a link to its guide chapter |
| `guide/README.md` | Living | The user guide: its chapters and how to keep them current |
| `guide/*.md` | Living | The user guide, one chapter per area (tasks, views, projects, pages, sync, sharing, security, import, integrations, AI, settings) |
| `OPERATIONS.md` | Living | Running the sync server: settings, backups, upgrades, clusters (its environment table is generated) |
| `RUNBOOKS.md` | Living | What to do for each monitoring alert |
| `CAPACITY.md` | Living | How many nodes and proxies a large deployment needs |
| `saas.md` | Living | Running Trellis Sync as a hosted service |
| `native.md` | Living | The desktop, mobile and installable web apps |
| `cli.md` | Living | The `trellis` command line and terminal view |
| `settings-file.md` | Living | The portable settings file |
| `automation.md` | Living | Zapier, Make, IFTTT, Slack and scripts |
| `google-calendar.md` | Living | Two-way Google Calendar sync outside claude.ai |
| `google-oauth.md` | Living | Setting up your own Google OAuth client for Drive sync |
| `google-tasks.md` | Living | Two-way Google Tasks sync |
| `integrations/google-workspace.md` | Living | Google Workspace through your sync server |
| `integrations/microsoft-365.md` | Living | Microsoft 365 (Entra ID and Graph) |
| `integrations/nextcloud.md` | Living | Nextcloud and any CalDAV server |
| `integrations/omniproject.md` | Living | OmniProject through your sync server |
| `integrations/omniproject-connector-spec.md` | Plan | A connector proposal for the OmniProject side |
| `integrations/opendesk-lasuite.md` | Living | openDesk and La Suite numérique |
| `integrations/government-uk.md` | Living | GOV.UK One Login and GOV.UK Notify |
| `integrations/government-eu.md` | Living | EU Login, eIDAS brokers and FranceConnect |
| `api/README.md` | Living | The public REST API (v1) |
| `api/openapi.json` | Living | The API's OpenAPI description |
| `MOTIVATION.md` | Living | The evidence behind check-ins, rewards and the coach, what is a guess, and what check-ins look at |
| `ACCESSIBILITY.md` | Living | What is tested for accessibility and the known gaps |
| `ACCESSIBILITY-CONFORMANCE.md` | Living | WCAG 2.2 AA self-assessment |
| `ACCESSIBILITY-AUDIT-2027-01.md` | Record | Measurements for keyboard, switch, voice, low vision and neurodivergent users, and the plan for the fixes |

## Guides for contributors

| Document | Status | About |
|---|---|---|
| `README.md` | Living | This index |
| `SECURITY-MODEL.md` | Living | The threat model and the guarantees a change must keep |
| `testing.md` | Living | Test tiers, harnesses and how to write a test |
| `testing-fuzz.md` | Living | Fuzzing |
| `build.md` | Living | Web builds and bundles |
| `RELEASING.md` | Living | How a release is made |
| `COMMENT-IDS.md` | Living | Ids cited in code comments |
| `CODEMAP.md` | Generated | Map of every app script (`scripts/codemap.js`) |
| `TESTMAP.md` | Generated | Map of every test file (`scripts/testmap.js`) |

## Plans and owner lists

| Document | Status | About |
|---|---|---|
| `ASSUMED-BREACH.md` | Plan | What a thief who is already in could take, and the stages that limit it |
| `ACTION-LIST.md` | Living | What is done and what only the owner can do before beta testing |
| `REAL-WORLD-CHECKLIST.md` | Living | Checks against real services that local fakes cannot replace |
| `SCALING-PLAN.md` | Plan | How the sync server grows (steps 1 and 2 built) |
| `P2P-MULTIUSER-PLAN.md` | Plan | Peer-to-peer sync and multi-user design |
| `REFACTOR-PLAN.md` | Plan | The architecture refactor; its "how the code is built today" part is historical |
| `RESTRUCTURE-PLAN.md` | Plan | Feature folders, named feature files and extension points (all five steps done) |
| `CLEAN-CODE-AUDIT-2026-12.md` | Plan | The open clean code audit items, five defects found, and the steps for each (2026-12-19) |

## Records

| Document | Status | About |
|---|---|---|
| `GAP-REAUDIT-2026-12.md` | Record | Feature gap re-audit, 2026-12-11 |
| `BENCH-CLOSED.md` | Record | Superseded benchmark against closed-source task managers (2026-11-15) |
| `BENCH-SUPERPROD.md` | Record | Superseded benchmark against Super Productivity (2026-11-15) |
| `BENCH-VIKUNJA.md` | Record | Superseded benchmark against Vikunja (2026-11-15) |
| `PARITY-REPORT.md` | Record | Superseded parity audit (2026-11-15) |
| `PARITY-REAUDIT.md` | Record | Superseded parity re-audit (2026-11-15) |
| `benchmarks/RUBRIC.md` | Record | The shared rubric of the full benchmarks |
| `benchmarks/SCORECARD.md` | Record | Benchmark scorecard by round |
| `benchmarks/FULL-*.md` | Record | One full benchmark per compared product |
| `benchmarks/GAPS-XWIKI.md` | Plan | Wiki page features compared with XWiki's user docs, and the order they are built in |
| `benchmarks/GAPS-INDUSTRY.md` | Plan | Gaps against Jira, Linear, GitHub, Asana, Trello, ClickUp, monday.com, Planner, Confluence, Notion and Obsidian, and the order they are built in |
| `archive/CONTRACT-ROUNDS.md` | Record | The module contract as it was, by build round |
| `archive/ROUNDS.md` | Record | Round history of the split grab-bag files |
| `archive/TEST-RENAMES.md` | Record | Old and new names of the test files renamed by clean code audit A11 |
