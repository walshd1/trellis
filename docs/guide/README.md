# Trellis user guide

How to use Trellis, one chapter per area. Every chapter is written from the code of the app: labels are quoted as
the app shows them in English, and a feature that needs a sync server, a shared space, an AI provider or one of the
apps says so. For one table of every feature, see [../FEATURES.md](../FEATURES.md).

New here? Start with [getting-started.md](getting-started.md).

| Chapter | About |
|---|---|
| [Getting started](getting-started.md) | What Trellis is, where it runs, the layout and the first task |
| [Tasks](tasks.md) | Capturing, dates, repeats, reminders, subtasks, time tracking, bulk changes and the Trash |
| [Views and search](views-and-search.md) | The built-in lists, filters, search, the command palette and the sidebar |
| [Review and calendar](review-and-calendar.md) | The daily and weekly review, the planner, the calendar and focus |
| [Projects](projects.md) | Projects and areas, sections, boards, tables, Gantt, properties and objects |
| [Team planning](team-planning.md) | Work items, states, cycles, modules, intake, dashboards, analytics and rules |
| [Pages](pages.md) | Documents: the block editor, the page tree, templates, history, comments and suggestions |
| [Slip box](slip-box.md) | Linked notes: note kinds, links, the graph, sources and citations, note search |
| [Whiteboards](whiteboards.md) | Boards with shapes, notes, connectors, frames, mind maps and export |
| [Sync and devices](sync-and-devices.md) | Sync options, the sync passphrase, pairing devices, accounts and backups |
| [Sharing](sharing.md) | Shared spaces and roles, live co-editing, publishing to a public link |
| [Privacy and security](privacy-and-security.md) | What stays on the device, the app lock, encryption, tokens, deleting your data |
| [Import and export](import-export.md) | Every file format Trellis reads and writes, and the full backup |
| [Integrations](integrations.md) | Calendars, Google and Microsoft, trackers, capture, the API, the command line, the connector |
| [AI](ai.md) | Providers and keys, what is sent and when, each AI command, turning AI off |
| [Settings and accessibility](settings-and-accessibility.md) | Settings, feature switches, languages, themes, shortcuts, apps, accessibility |

## Related documents

These are for people who run a sync server or set up an integration, and go further than the guide:

| Document | About |
|---|---|
| [../OPERATIONS.md](../OPERATIONS.md) | Running the Trellis Sync server |
| [../native.md](../native.md) | Installing the desktop and mobile apps |
| [../cli.md](../cli.md) | The `trellis` command line |
| [../automation.md](../automation.md) | Automation services and scripts |
| [../api/README.md](../api/README.md) | The REST API |
| [../settings-file.md](../settings-file.md) | The portable settings file |
| [../ACCESSIBILITY.md](../ACCESSIBILITY.md) | The accessibility statement |
| [../SECURITY-MODEL.md](../SECURITY-MODEL.md) | The threat model |

## Keeping the guide current

A change to what a user sees updates the chapter for that area and the matching row in `docs/FEATURES.md` in the same
commit. State only what the code does, quote labels exactly, and say what a feature needs.
