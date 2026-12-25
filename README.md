# Trellis

A GTD task manager that combines the workflow of Mindwtr with project views from Vikunja, planning
from Plane, time tracking from Super Productivity, and the everyday conveniences of Microsoft To Do
and Todoist.

> **Status: beta (2.0.0-beta).** Trellis is under active development. Expect rough edges and back up your data; see
> [CHANGELOG.md](CHANGELOG.md) for known issues and [SECURITY.md](SECURITY.md) to report a vulnerability privately.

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
| `scripts/` | Build, code generation, ratchets and test runners; see [`scripts/README.md`](scripts/README.md) |
| `deploy/` | Container, Compose, Helm chart, rendered Kubernetes manifests, Terraform and monitoring |
| `docs/` | Operations, security model, testing, releasing and the generated code and test maps |
| `.github/workflows/` | CI, PWA deploy and release builds |

## Sync options

| Option | claude.ai | Apps |
|---|---|---|
| Trellis Sync Server (self-hosted) | via a custom connector | direct |
| Google Drive | via your Drive connector | via Google sign-in |
| WebDAV / Nextcloud | — | yes |
| A folder synced by Dropbox, iCloud or OneDrive | — | desktop |

End-to-end encryption is the default for every sync option that leaves the device (a sync server elsewhere, WebDAV, Dropbox,
OneDrive, Google Drive): the first sync asks for a sync passphrase, and Trellis encrypts your data on the device before it is
sent. Going without takes an explicit, confirmed choice, and Settings and the sync status then say "Not end-to-end encrypted".
A sync server on the same computer (localhost) and a local folder are not asked. Details: [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md)
section 5.

## Running the tests

```bash
npm test
```

[CONTRIBUTING.md](CONTRIBUTING.md) lists the faster suites and the checks CI runs.

## More documentation

| Document | For |
|---|---|
| [docs/guide/README.md](docs/guide/README.md) and [docs/FEATURES.md](docs/FEATURES.md) | Using Trellis: the user guide, and a list of every feature |
| [docs/ACTION-LIST.md](docs/ACTION-LIST.md) | What is done for beta testing, and what the owner still has to do |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each release, and known issues |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Running the sync server: deployment, HTTPS, backups, updates, monitoring, hardening, a warm standby |
| [docs/SCALING-PLAN.md](docs/SCALING-PLAN.md) | How the sync server grows: the warm standby and one library per node (both built) |
| [docs/native.md](docs/native.md) | Installing and building the desktop and mobile apps |
| [docs/RELEASING.md](docs/RELEASING.md) | Cutting a release, signing secrets, verifying downloads, SBOM |
| [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md) and [SECURITY.md](SECURITY.md) | Threat model; reporting a vulnerability |
| [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Working on Trellis |

## Licence

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
