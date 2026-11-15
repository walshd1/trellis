# Trellis

A GTD task manager that combines the workflow of Mindwtr with project views from Vikunja, planning
from Plane, time tracking from Super Productivity, and the everyday conveniences of Microsoft To Do
and Todoist.

Trellis runs in four places from one codebase:

| Where | What you get |
|---|---|
| **claude.ai artifact** | Private page in your Claude account; data stored in your account; connectors for Google Calendar, Gmail, Drive and Jira |
| **Installable web app (PWA)** | Works offline in any modern browser; install it from the site |
| **Desktop** (Windows, macOS, Linux) | Native app built with Tauri: offline storage, OS notifications, tray quick capture |
| **Mobile** (Android, iOS/iPad) | Native app built with Capacitor: offline storage, local notifications, share-to-Trellis |

## Repository layout

| Path | Contents |
|---|---|
| `app/` | The Trellis web app (plain JavaScript, no build step) and its tests |
| `server/` | Trellis Sync Server — optional self-hosted sync, capture API, calendar feed, MCP endpoint, OmniProject broker |
| `desktop/` | Tauri desktop shell |
| `mobile/` | Capacitor mobile shell |
| `scripts/` | Build helpers (PWA bundle, version stamping) |
| `.github/workflows/` | CI, PWA deploy and release builds |

## Sync options

| Option | claude.ai | Apps |
|---|---|---|
| Trellis Sync Server (self-hosted) | via a custom connector | direct |
| Google Drive | via your Drive connector | via Google sign-in |
| WebDAV / Nextcloud | — | yes |
| A folder synced by Dropbox, iCloud or OneDrive | — | desktop |

## Running the tests

```bash
npm test
```

## Licence

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
