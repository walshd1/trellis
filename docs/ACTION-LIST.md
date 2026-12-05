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
  - log scrubbing of every credential;
  - sync keys from Argon2id, 12-character passphrase rules, remembered keys in the OS keychain, optional encryption at
    rest, and passphrase changes that complete on every device;
  - server administration with phishing-resistant sign-in (passkeys and security keys, an optional requirement for them,
    TOTP and recovery codes as fallbacks, single sign-on checks) and a hash-chained audit log.
- **Availability:** an optional warm standby with replication, promotion, fencing and automatic device failover
  (step 9 below), and a `/ready` check for load balancers and monitoring.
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
- **Also include:** `server/src/admin.js`, `server/src/webauthn.js`, `server/src/oidc.js` (administrator sign-in) and the
  replication and fencing code (the `/v1/replica/*` routes, `trellis-sync-server promote`, device failover in
  `app/js/sync/trellis-sync-http.js`).
- **Raise with them:**
  - the Argon2id migration (64 MiB, 3 passes) and its PBKDF2 600,000 fallback where WebAssembly is blocked;
  - the key generations that complete a passphrase change, and their remaining limits. A device that was offline during
    the change can still be shown data sealed with the old passphrase. Old keys stay on each device, read-only, until
    "Forget old keys".
  - the passkey verification (a small CBOR decoder and the WebAuthn checks, written without a library) and the
    break-glass rule that lets a recovery code replace an administrator's passkeys;
  - split brain: with no arbiter, a network partition can let both servers of a standby pair take writes for a while;
  - these are described in SECURITY-MODEL.md sections 4, 5 and 7.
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
The 29 non-English languages were translated without a native-speaker review. The newest strings (passphrase rules,
encryption at rest, the server-administration link and the backup-server settings) are still English in every language;
I will translate them with the next batch. Ask a native speaker of each language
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

### 10. Containers, Kubernetes and monitoring (when you deploy that way)
The image, Compose files, Helm chart, metrics, alerts and runbooks are built and were tested here (Docker and a real k3s).
What only you can do:
- **First image release:** push a `v*` tag so `.github/workflows/container.yml` builds, scans (Trivy), signs (cosign) and
  publishes the amd64 + arm64 image to GHCR. Make the GHCR package public (or give clusters an image pull secret), and
  deploy by digest after `cosign verify` ([OPERATIONS.md](OPERATIONS.md) "Verify the image").
- **Kubernetes:** 1.30 or newer, a network plugin that enforces NetworkPolicies, a default ReadWriteOnce storage class,
  an ingress controller with cert-manager, and the Prometheus Operator if you want the bundled ServiceMonitor and alert
  rules. Create the Secret `trellis-secrets` (keys `tokens`, `metrics-token`, `replica-token`, `node-token`), set the
  Ingress host and `TRELLIS_SYNC_PUBLIC_URL`, and label your monitoring namespace
  `kubernetes.io/metadata.name: monitoring`. In ha mode don't use `helm --wait` (the standby is never "Ready" by design).
- **Monitoring:** point Alertmanager at real receivers (e-mail, chat, paging), put your public address in the blackbox
  (TLS and uptime) targets, and turn metrics on with `TRELLIS_METRICS` and a `TRELLIS_METRICS_TOKEN`.
- **Backups:** schedule `trellis-sync-server backup` (for example nightly); otherwise the "backup too old" alert fires.
- **Ongoing:** review `.trivyignore` entries when they expire.

### 11. Optional: Microsoft 365 and Google Workspace for organisations
Built and tested against local fakes only. Nothing changes until you configure it. Full steps:
[integrations/microsoft-365.md](integrations/microsoft-365.md) and [integrations/google-workspace.md](integrations/google-workspace.md).
- **Microsoft:** register an app in Entra (Web redirect `https://<server>/oauth/ws/callback`, plus
  `/admin/oidc/callback` for admin sign-in), make a client secret (diarise its expiry), add the delegated Graph
  permissions, grant admin consent, and set `TRELLIS_SYNC_MS_CLIENT_ID`, `TRELLIS_SYNC_MS_CLIENT_SECRET`,
  `TRELLIS_SYNC_MS_TENANT` (and `TRELLIS_SYNC_MS_TENANTS` for a multitenant app).
- **Google:** a Cloud project with the Drive, Gmail and Calendar APIs, an **Internal** consent screen if you can (no
  verification), a Web OAuth client with the same redirect URIs, `TRELLIS_SYNC_GOOGLE_CLIENT_ID` /
  `TRELLIS_SYNC_GOOGLE_CLIENT_SECRET` and optionally `TRELLIS_SYNC_GOOGLE_HOSTED_DOMAIN`. Mark the client **Trusted** in
  the Workspace Admin console. An **External** app that uses Gmail needs Google verification and a yearly CASA security
  assessment before real users can connect.
- **Push** (Graph change notifications, Calendar / Drive channels) needs `TRELLIS_SYNC_PUBLIC_URL` on a public https
  address with a valid certificate.
- **Teams / Google Chat:** create a Workflows webhook (Teams) or an incoming webhook (Chat space) and paste it in
  Settings → Integrations.
- **Try it for real once:** connect one Microsoft and one Google account, sync a dated task to Outlook and move it back,
  link a SharePoint and a Drive file, star a mail, change a To Do task and a Google Calendar event and check the push
  arrives, and post a digest to Teams and Chat.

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
- **The sync server scales up, not out, for now.** One server (plus an optional warm standby) serves every library. The
  plan for running many servers, each owning some libraries, is in [SCALING-PLAN.md](SCALING-PLAN.md).
- **The published container image is not live yet.** The image is now built, run and tested here (Compose single and
  ha, a SIGTERM drain, k3s; `deploy/test/`), and `.github/workflows/container.yml` publishes a signed multi-arch image on
  the next `v*` tag; until that first run, `ghcr.io/walshd1/trellis-sync-server` does not exist and the Helm chart needs a
  locally built image (`image.repository`).
- **Two tests depend on load:** the Upcoming drag test (GPL-02) and one replication test can fail when the machine is
  very busy; both pass when run alone. They are timing problems in the tests, not in the app.

## Coming next (being built now)

These are in progress in this order. Each will add its own owner steps here when it lands; the ones already known are
listed so you can plan.

1. **Scaling out:** a routing proxy and control node so many servers each own some libraries
   ([SCALING-PLAN.md](SCALING-PLAN.md)), and a load-test tool and capacity model for one million users. (The Docker,
   Kubernetes and monitoring half of this step has landed: item 10 above.) *You will need to:* deploy a cluster once, and
   run the load test from several machines before claiming the one-million figure publicly.
2. **A full test suite and Terraform:** one command for every test tier (unit to Kubernetes and chaos), and Terraform for
   AWS, Google Cloud, Azure, Hetzner, OVHcloud, DigitalOcean, Scaleway, STACKIT, IONOS, Open Telekom Cloud, OpenStack /
   Sovereign Cloud Stack, Proxmox, XCP-ng, vSphere and bare metal. *You will need to:* apply at least one example against a
   real account or your own hardware.
3. **Integrations and a public API:** Nextcloud, Microsoft 365, Google Workspace, the OmniProject hub (Slack, Jira and 40
   more), openDesk and La Suite, EU and UK government sign-in and notifications, and a documented, versioned public API.
   *You will need to:* register apps with Microsoft (Entra ID) and Google (OAuth consent; Google's CASA review for Gmail
   if the app is public), and apply to GOV.UK One Login / Notify and the eID schemes through a sponsoring body.
4. **SaaS:** accounts, organisations, plans and billing (Stripe test mode only until you add keys), account deletion and
   abuse controls. *You will need to:* add live payment keys, and write terms, a privacy policy and a data processing
   agreement (and decide on SOC 2 / ISO 27001 and an independent penetration test).

