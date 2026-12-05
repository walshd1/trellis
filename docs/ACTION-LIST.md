# Action list before beta testing

What is already done in the repository, and what only you (the owner) can do. Work from the top: the first three
items block a trustworthy beta; the rest can run alongside it.

## Already in place

- **Tests:** unit, browser smoke and server suites (`npm test`, `cd server && npm test`), run in two shards in CI,
  plus:
  - fuzzing of every parser and the server's input routes (`scripts/fuzz`);
  - accessibility checks (axe-core over every page, light and dark, desktop and phone width);
  - upgrade fixtures from four older versions;
  - a backup and restore drill;
  - interrupted-sync tests.
- **One version for every deliverable:** 2.0.0-beta.1. `node scripts/version.js set <v>` changes it everywhere, and
  CI checks they agree.
- **Supply chain:**
  - a CycloneDX SBOM (`scripts/sbom.js`) in CI and on every release;
  - Dependabot for npm, cargo, Actions and Docker;
  - `npm audit` and `cargo audit` jobs;
  - every Action pinned by commit;
  - checksums and build provenance on releases.
- **Security:**
  - [SECURITY-MODEL.md](SECURITY-MODEL.md) and [SECURITY.md](../SECURITY.md) (private reporting);
  - per-device credentials with remote removal and erase;
  - rate limits on every pairing route;
  - log scrubbing of every credential.
- **Operations:** [OPERATIONS.md](OPERATIONS.md) covers hosting, proxies, backups, updates, monitoring and hardening.
  Running `trellis-sync-server backup | verify | restore` handles backups.
- **Project hygiene:** [CHANGELOG.md](../CHANGELOG.md), CONTRIBUTING, Code of Conduct, issue and PR templates, and an
  opt-in diagnostic report (Settings → About) that shows its contents before anything leaves the device.

## What you need to do

### 1. Get CI running (blocks everything else)
GitHub refuses every job on this repository: *"recent account payments have failed or your spending limit needs to be
increased"*. Until that is fixed, nothing in CI has run on GitHub. Every test result so far is from this container.
- **Fix the account's billing:** GitHub → Settings → Billing and plans. Alternatively, make the repository public
  (Actions are free for public repositories), or add a self-hosted runner.
- **Then protect `main`:** Settings → Branches → add a rule for `main` requiring the `CI` checks and a pull request.
- **Check the first CI run.** The new `npm audit` / `cargo audit` jobs may report advisories published since
  2026-12-04; Dependabot will also open its first PRs.

### 2. Merge and tag the baseline
PR #1 (`feat/sync-and-native`) is very large. Reviewing it line by line is not realistic, so:
1. Once CI is green on PR #1, merge it as the baseline.
2. Tag it: `git tag v2.0.0-beta.1 && git push origin v2.0.0-beta.1`. The release workflow checks that the tag matches
   the version and marks it as a pre-release.
3. From then on, use small pull requests: one feature or fix each, with CI required.

### 3. Independent security review
The sync encryption, device pairing (ECDH plus a committed 6-digit code), recovery phrase, PIN and passkey lock,
shared spaces and the publishing routes were designed and tested here, including several internal red-team rounds.
None of it has had an outside review.
- **Before testers store real data, have a security firm or experienced reviewer look at:**
  - [SECURITY-MODEL.md](SECURITY-MODEL.md)
  - `app/js/sync/sync.js`, `app/lib/kdf.js`, `app/lib/device-auth.js`, `app/js/sync/devices*.js`
  - `server/src/devices.js`, `server/src/security.js`
  - the recovery and spaces code
- **Raise with them:**
  - the Argon2id migration (64 MiB, 3 passes) and its PBKDF2 600,000 fallback where WebAssembly is blocked;
  - the key generations that complete a passphrase change, and their remaining limits. A device that was offline during
    the change can still be shown data sealed with the old passphrase. Old keys stay on each device, read-only, until
    "Forget old keys".
  - Both are described in SECURITY-MODEL.md section 5 and section 7.
- **Before the Argon2id release reaches testers:** update every device. Earlier versions can't open the migrated library.
  They say so and don't overwrite it.

### 4. Real devices and real accounts
Work through [REAL-WORLD-CHECKLIST.md](REAL-WORLD-CHECKLIST.md). These things cannot be tested in this container:
- the installed app on Windows, macOS, Linux, Android and iOS;
- notifications, the share sheet, home-screen widgets and offline speech;
- Google Calendar and Google Tasks with a real Google account (needs your own OAuth client IDs; see
  [google-oauth.md](google-oauth.md));
- pairing two real phones;
- the restore prompt after a real server restore.

To let me help with any of these, share a folder from your computer with this session (Claude desktop app → Settings →
Claude Code → Remote Control).

### 5. Code-signing keys
Unsigned builds still work, but Windows and macOS warn users, and iOS cannot install them at all. Get:
- an Apple Developer account, with a Developer ID certificate (macOS) and a distribution certificate and profile (iOS);
- a Windows code-signing certificate;
- an Android release keystore. Back it up: losing it means the Android app can never be updated.

Add them as repository secrets under the names in [RELEASING.md](RELEASING.md#signing-secrets). The release workflow
signs automatically when they are present.

### 6. Beta programme
- **Choose testers and a channel:** for example a GitHub Discussions category, an email address or TestFlight / Play
  internal testing groups.
- **Write a short privacy note for testers.** Say what the sync server stores (sealed data only when encryption is on),
  that there is no telemetry, and that the diagnostic report is never sent unless they share it.
- **Ask testers to attach the diagnostic report** (Settings → About) to bug reports. The bug template asks for it.
- **Decide who hosts the sync server for testers,** and turn on backups there ([OPERATIONS.md](OPERATIONS.md#backups)).

### 7. Translation review
The 29 non-English languages were translated without a native-speaker review. Ask a native speaker of each language
your testers use to spend 30 minutes in the app. Fixes go in `app/locales/<code>.json`; then run
`node scripts/i18n-embed.js`.

### 8. Housekeeping on your server
- If the setup key was ever shared or used in testing, run `trellis setup-key rotate`.
- After upgrading an existing sync server, take a backup first (`trellis-sync-server backup <dir>`).
- After upgrading, enrol a server administrator at `https://<your-server>/admin` with an authenticator app, and keep the
  10 recovery codes with your password manager. Until you do, the server warns at every start and the setup key keeps its
  old powers. See [OPERATIONS.md](OPERATIONS.md) "First devices", step 5.
- Then enrol two security keys or passkeys per administrator (Account tab at `/admin`), and turn on "Require a passkey or
  security key for every administrator" (or `TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT=1`). Open `/admin` by its host
  name, not an IP address. See [OPERATIONS.md](OPERATIONS.md) "Admin passkeys and security keys".

### 9. Optional: a warm standby for the sync server
Only if you want a second server that can take over when the first fails (high availability). Nothing changes until you
set it up. The full runbook is in [OPERATIONS.md](OPERATIONS.md#high-availability-warm-standby).
- Make a replica token (`openssl rand -base64 48`) and set it as `TRELLIS_SYNC_REPLICA_TOKEN` on the primary.
- On a second host, start the server with its own data directory, the same tokens and settings, the same replica token,
  `TRELLIS_SYNC_ROLE=standby` and `TRELLIS_SYNC_REPLICA_FROM=https://<your-server>`. Check `/v1/health` (with the replica
  token) shows `ha.replica.following: true`.
- Optionally set `TRELLIS_SYNC_PEER` on each server to the other one, so an old primary that comes back fences itself.
- On each device: Settings → Sync → Backup server address.
- Practise the promote runbook once: stop the primary, run `trellis-sync-server promote --data <dir>` on the standby, sync a
  device, then rebuild the old primary with `trellis-sync-server standby --from https://<new-primary>`.
- Monitor `/ready` on both servers (exactly one answers 200) and the standby's lag.

## Known gaps that are not blocking

- **Passkey unlock of encrypted device data is not built.** With encryption at rest on, unlock with the lock passphrase;
  the plan is in SECURITY-MODEL.md (App lock).
- **Accessibility:**
  - task rows lack list semantics;
  - the calendar month grid is not an ARIA grid;
  - whiteboard shapes need dragging;
  - only Chromium is tested automatically.

  See [ACCESSIBILITY.md](ACCESSIBILITY.md) for the manual screen-reader checklist.
- **The restored-server prompt shows after "Sync now".** A device that only syncs automatically just shows a failing
  sync until then.
- **The mobile build tool chain has one build-time advisory** (`tar`, through the Capacitor CLI). Fixing it needs
  Capacitor 8; nothing affected ships in the app.
- **The sync server cluster is measured on one machine only.** Many nodes behind a routing proxy are built
  ([SCALING-PLAN.md](SCALING-PLAN.md), [OPERATIONS.md](OPERATIONS.md#cluster-many-nodes-behind-a-routing-proxy)); the
  capacity model's per-node and per-proxy numbers come from a 4-core test machine and must be checked on real
  infrastructure with scripts/loadtest before a large deployment ([CAPACITY.md](CAPACITY.md)). The admin page has no
  cluster tab yet (the API and CLI do).
- **Docker image:** the Dockerfile was corrected to use the pinned library versions, but the image has not been built
  here (there is no Docker in this container). Build it once: `docker build -f server/Dockerfile .`.
