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
    TOTP and recovery codes as fallbacks, single sign-on checks) and a hash-chained audit log;
  - an input-sanitisation audit of the server's request routes, the data it takes in (e-mail, calendars, link previews,
    task sources, backups) and the app's renderers and exports: the confirmed findings are fixed with regression tests
    (`input-safety` in both test folders; see CHANGELOG, Security).
  - regular expressions over untrusted text run in linear time: the 215 super-linear patterns in the app, its libraries
    and the server are rewritten, the document parser's link and image scans are linear (they were quadratic: 12 s on
    100 KB of `[` during a server-side conversion), and CI's `npm run lint:regex` (eslint-plugin-regexp) stops new ones.
- **Integrations and a public API** (all off until you configure them, tested against local fakes; steps 11 to 14):
  the OmniProject hub, Microsoft 365 and Google Workspace, Nextcloud / CalDAV with openDesk and La Suite, government
  sign-in (GOV.UK One Login, EU Login, FranceConnect, eID brokers) and GOV.UK Notify, and a versioned public API
  (`/api/v1`, personal access tokens, OpenAPI 3.1).
- **Deployment and testing:** Terraform / OpenTofu for 15 targets (the big clouds, European providers, OpenStack,
  Proxmox, XCP-ng, vSphere and bare metal; `deploy/terraform/`) and `npm run test:all-tiers`, one command for every
  test tier the machine can run ([testing.md](testing.md)).
- **Hosted service (SaaS):** accounts with e-mail and passkey sign-in, organisations, the GDPR export and account
  deletion ([saas.md](saas.md)); plans with per-plan limits and Stripe billing; admin console pages for accounts,
  billing, abuse and the status page; abuse controls (limits, bans, e-mail domain lists, proof of work instead of a
  CAPTCHA, abuse reports on published pages) and a public status page. All off by default.
- **Live co-editing under load:** the live editing of shared pages was stress-tested with three devices at four to six
  times CPU slowdown. Six ways it could lose or double text are fixed: typing held behind a slow message, letters typed
  while the live connection reconnects, typing while the connection is down, a late joiner's saved copy, words carried
  over when one device gives way to another, and an editor the page redraws mid-session. Each has a regression test
  (`live-edit`, LE-03 to LE-06). The same runs found a sync loop: a page edited on several devices could keep the
  device and the server pushing it to each other for ever. That is fixed too (`sync-merge`, SM-11).
- **Availability:** an optional warm standby with replication, promotion, fencing and automatic device failover
  (step 9 below), and a `/ready` check for load balancers and monitoring.
- **Operations:** [OPERATIONS.md](OPERATIONS.md) covers hosting, proxies, backups, updates, monitoring and hardening.
  Running `trellis-sync-server backup | verify | restore` handles backups.
- **Project hygiene:** [CHANGELOG.md](../CHANGELOG.md), CONTRIBUTING, Code of Conduct, issue and PR templates, and an
  opt-in diagnostic report (Settings → About) that shows its contents before anything leaves the device.

## What you need to do

### 1. Keep CI green and protect `main`
The repository is public, so GitHub Actions now run (CI, container image, desktop and mobile releases).
- **Protect `main`:** Settings → Branches → add a rule for `main` requiring the `CI` checks and a pull request.
- **Watch the timing-sensitive tests:** every browser and server check that failed now and then on GitHub's slower
  machines has been fixed: each now waits for its real condition, and five of them led to app fixes (live co-editing, the
  page sync loop in shared spaces, the sync client's time limit, the service-worker update and Settings' app-lock
  section). If a job still fails once,
  re-run it before treating it as a regression; a test that fails twice is a real failure.
- **Nightly fuzzing:** the `fuzz` workflow runs every night (and on demand) against the passkey CBOR decoder, the
  image-neutralising rules, the account-export ZIP, CalDAV and the Markdown sanitiser. If it fails, download the
  `fuzz-failures` artifact and replay the input with the seed it names ([testing-fuzz.md](testing-fuzz.md)).
- **Cross-browser job:** once the `cross-browser (firefox)` and `cross-browser (webkit)` jobs have passed a few runs in a row,
  remove `continue-on-error: true` from them in `.github/workflows/ci.yml` and add them to the required checks. The job
  now runs 105 suites (was 10) in four shards per engine: the suites that passed in both engines in the manual
  `cross-browser-all` run, less 7 that failed now and then in later CI runs (d-notes, g-tasks, live, lookfeel,
  office-export, org-extra, wave11-notes). The other 57 eligible suites failed in at least one engine; run that job (Actions → CI →
  Run workflow) after fixing some, and move the ones that pass into `CROSS_BROWSER` in `app/test/browser-lib.js`.
- **Coverage and mutation testing:** the `coverage` job fails when coverage drops more than half a point below
  `scripts/coverage-baseline.json`; after real gains, run `node scripts/coverage.js --write-baseline` and commit the new
  baseline. The nightly `Mutation` workflow reports surviving mutants; the next place to add tests is the page-body merge
  in sync-merge (lines 517–576, most of its 54 sampled survivors).
- **Visual regression and performance:** each pull request now gets a `visual-report` artifact (head vs merge base) and
  the `Performance` workflow runs nightly. Look at the first few of each; once the nightly numbers settle, lower the
  workflow's `PERF_TOLERANCE` (1.0, then 0.5) and drop its `continue-on-error`, as `docs/testing.md` describes.
- **Releases now carry SBOMs and signed build provenance:** check one with `gh attestation verify <file> --repo
  walshd1/trellis` after the first tag ([RELEASING.md](RELEASING.md)).
- **Dependabot:** DOMPurify, hash-wasm, marked and SortableJS are pinned by version and SHA-384 in the app, and
  TypeScript 7 has no API the web build can use yet, so Dependabot ignores their major (or all) updates
  (`.github/dependabot.yml`). Upgrade them by hand together with their pins.

### 2. Merge the follow-up and tag the baseline
PR #1 (`feat/sync-and-native`) is merged. The work since then is in PR #23.
1. Once CI is green on PR #23, merge it.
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
- **Give them the fuzzing results:** the fuzzers found and fixed a remote-image bypass in inbound mail and task sources
  (NET-02) plus smaller ZIP, CBOR and CalDAV bugs ([testing-fuzz.md](testing-fuzz.md)); the corpus is in
  `scripts/fuzz/corpus/`.
- **Raise with them:**
  - the Argon2id migration (64 MiB, 3 passes) and its PBKDF2 600,000 fallback where WebAssembly is blocked;
  - the key generations that complete a passphrase change, and their remaining limits. A device that was offline during
    the change can still be shown data sealed with the old passphrase. Old keys stay on each device, read-only, until
    "Forget old keys".
  - the passkey verification (a small CBOR decoder and the WebAuthn checks, written without a library) and the
    break-glass rule that lets a recovery code replace an administrator's passkeys;
  - split brain: the optional witness (`trellis-sync-server witness`, `TRELLIS_SYNC_WITNESS_URL`) gives only the lease
    holder writes; without a witness, a network partition can still let both servers of a standby pair take writes for a
    while. Ask them to check the lease rules (80 % of the lease on the holder's monotonic clock, epochs only rise);
  - the model check of the failover rules (`server/test/n-ha-model.test.js`, SECURITY-MODEL.md section 7 item 6): what it
    covers and its bounds. It found three failover bugs, now fixed. Still open: a disk slower than the lease's 20 % margin
    (2 s by default) could commit just after the lease ends, and writes outside the data and attachment paths
    (`_secrets.json`, admin settings) are not re-checked at commit;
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
- a screen-reader pass (NVDA on Windows, VoiceOver on macOS and iOS, TalkBack on Android) through the WCAG 2.2 AA
  self-assessment in [ACCESSIBILITY-CONFORMANCE.md](ACCESSIBILITY-CONFORMANCE.md): it marks 9 criteria as partly met
  and 2 as not yet verified. Update it with what you find, or hand it to an accessibility auditor;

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
The 29 non-English languages were translated without a native-speaker review; every string is translated now,
including the newest (passphrase rules, encryption at rest, the backup server, the integrations, hosted accounts, billing
and the proof-of-work check). Ask a native speaker of each language your testers use to spend 30 minutes in the app.
Words worth checking first: "plan" (Tarif, formule, abonnement, 套餐 / 方案…), "standby server", "passkey" (Swedish
"nyckel", Indonesian "kunci sandi"), "organisation" and "library" (Chinese 库 / 資料), and "ingest secret". Fixes go in `app/locales/<code>.json`; then run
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
- Recommended: run a witness on a third small host (`trellis-sync-server witness`, its own token) and set
  `TRELLIS_SYNC_WITNESS_URL` and the witness token on both servers. Then only the server holding the write lease takes
  writes, so a network split can't give you two primaries. While the witness is down, writes pause and reads go on
  ([OPERATIONS.md](OPERATIONS.md#witness-write-lease)).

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

### 11. Optional: the OmniProject hub
Only if you run OmniProject and want your Jira, ServiceNow, SAP … work in Trellis. Full steps:
[integrations/omniproject.md](integrations/omniproject.md).
- In OmniProject: add a read-only token for Trellis to `API_TOKENS` (`openssl rand -hex 32`). For notifications, set
  `NOTIFY_INGEST_SECRET`; for instant refreshes, add an outbound webhook (premium `webhooks` entitlement) for the
  `notification` event to the address Trellis shows.
- On the sync server: only if OmniProject is on a private address, add its host to `TRELLIS_SYNC_SOURCE_ALLOW_HOSTS`.
- In Trellis: Settings → Integrations → OmniProject: address, token, and your assignee name or e-mail there.
- Try it once against your real OmniProject (it was tested only against a local stand-in). Completing items there from
  Trellis needs a write-capable credential OmniProject does not offer yet
  ([integrations/omniproject-connector-spec.md](integrations/omniproject-connector-spec.md)).

### 12. Optional: Microsoft 365 and Google Workspace for organisations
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

### 13. Optional: Nextcloud, openDesk and La Suite
Built and tested against local fakes only ([integrations/nextcloud.md](integrations/nextcloud.md),
[integrations/opendesk-lasuite.md](integrations/opendesk-lasuite.md)). What only you can do:
- **Try it on a real Nextcloud:** sign in with Login Flow, sync one task list and one calendar both ways, link a file,
  run a backup, and disconnect (check the app password is gone under Nextcloud's Security settings).
- **Talk bot:** a Nextcloud administrator runs `occ talk:bot:install` with a 40 to 128 character secret and enables the
  bot in a conversation; then send a test from Settings.
- **Matrix:** make a bot account on your homeserver (or Tchap, if allowed), join it to a room, and paste its token.
- **Single sign-on presets:** register a client in Keycloak (openDesk) or with ProConnect (La Suite: integration
  environment first), set `TRELLIS_SYNC_OIDC_PRESET` and the issuer, client id and secret, and try an admin sign-in.
- **Open-Xchange:** connect an OX account as "Other CalDAV account" and check task lists and calendars.

### 14. Optional: government sign-in, GOV.UK Notify and the public API
All off by default and tested only against local fakes. What only you can do:
- **GOV.UK One Login** ([integrations/government-uk.md](integrations/government-uk.md)): register in the integration
  environment, make a key pair, register the redirect, JWKS and back-channel logout addresses, then try a real sign-in
  before asking for production onboarding.
- **GOV.UK Notify:** create the service, the e-mail and text message templates, and a test key; send a test e-mail and
  text message, then move to a live key.
- **EU Login, FranceConnect, BundID / eID, SPID / CIE** ([integrations/government-eu.md](integrations/government-eu.md)):
  register with the provider or set up a Keycloak broker; check each preset's issuer and `acr` values against the
  provider's current documentation in its acceptance environment.
- **Public API** ([api/README.md](api/README.md)): decide whether to turn it on (`TRELLIS_SYNC_PUBLIC_API=1`), the rate
  limit and any browser origins; publish the API document for your users if you want third-party apps.

### 15. Optional: Terraform and the all-tiers test run
- **Validate the other examples:** the four on-prem examples and the modules pass `terraform fmt`, `validate` and `test`
  here; run `scripts/tf-check.sh` with registry access to check the other 14 examples. Optionally add checkov.
- **Trial-apply before real use:** apply the example you will use against a real account or your own hardware. On
  premises, check disk and network card names and the virtual IP, and try one failover with `promote.sh`; Proxmox and
  vSphere need a template set up by hand first (see each example's README). Commit `.terraform.lock.hcl` in your own copy.
- **Run every tier once:** with Docker, `node scripts/test-all.js --build-image` from a checkout outside hidden folders,
  or start the manual "All test tiers" CI job.

### 16. Optional: running Trellis Sync as a hosted service
Everything is off unless you turn it on, and tested only against local fakes. Before you open sign-up
([saas.md](saas.md) has the full checklist):
- **Domain and mail:** TLS on your domain, `TRELLIS_SYNC_PUBLIC_URL`, the app served from the same origin, and an SMTP
  or GOV.UK Notify sender with SPF, DKIM and DMARC and a monitored abuse address.
- **The SaaS key:** generate `TRELLIS_SYNC_SAAS_SECRET`, keep it in a secret manager and back it up; every cluster node
  needs the same value.
- **Legal:** a privacy policy, terms of service, an imprint where your law requires one and a cookie notice (one strictly
  necessary session cookie); data processing agreements with your hosting and mail providers; a record of processing.
  Say in the privacy policy how long backups keep deleted accounts, and after restoring a backup delete again the
  accounts deleted since (`trellis-sync-server account delete --now`).
- **Data-subject requests:** decide who answers them; `trellis-sync-server account export | delete` do the work.
- **Abuse controls:** set `TRELLIS_SYNC_ABUSE=1` (optionally `TRELLIS_SYNC_ABUSE_POW=load`, and a disposable-domain list
  your own job keeps current), and `TRELLIS_SYNC_TRUST_PROXY` correctly so limits see real addresses. Enrol an
  administrator at `/admin`, review abuse reports regularly and decide a response time for illegal content. Alert on
  spikes in refused requests. In a cluster the limits are per node: add a global limit at the proxy if you need a hard cap.
- **Status page:** `TRELLIS_SYNC_STATUS_PAGE=1`, a status host name pointing at the primary, and an external uptime
  monitor as well (a status page on the same server can't report its own outage).
- **Billing, before taking real payments** ([saas.md](saas.md), "Billing"); tested only against a local fake of Stripe:
  1. Activate the Stripe account (business details, bank account, identity checks) and test end to end in test mode.
  2. Create a product and recurring prices per plan and interval (per seat for organisation plans) and put the price ids
     in the plans file (`TRELLIS_SYNC_BILLING_PLANS`).
  3. Create a restricted live key (write: Customers, Checkout Sessions, Portal sessions, Subscriptions; read: Prices)
     and give it through `TRELLIS_SYNC_BILLING_STRIPE_KEY_FILE`.
  4. Add a live webhook endpoint at `https://<host>/billing/stripe/webhook` with the events listed in saas.md, and give
     its signing secret through `TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET_FILE`.
  5. Configure the Customer Portal: payment methods, invoices, cancellation, plan switching, links to terms and privacy.
  6. Set up tax (Stripe Tax or tax rates, and registrations where you sell), invoice and receipt e-mails and the
     statement descriptor.
  7. Set payment retries to fit inside the grace period (`TRELLIS_SYNC_BILLING_GRACE_DAYS`, 7 days by default).
  8. Publish terms covering prices, renewal, cancellation and refunds; name Stripe as a processor in the privacy policy
     and sign its DPA; put a support address on invoices.
  9. Set the billing variables on every node, then make one real live purchase and refund it.
- **Certifications:** decide on SOC 2 / ISO 27001 and an independent penetration test before selling to organisations.

## Known gaps that are not blocking

- **Firefox and WebKit run 131 of the 188 smoke suites, and may still fail.** The `cross-browser` CI job runs them in both
  engines, but it is allowed to fail until it has run green a few times (step 1). Every suite can now run in any engine
  (Chromium-only checks are skipped per check); of the other 57, 55 failed in at least one engine in the latest manual run
  (2026-12-10), org-extra failed in WebKit in the run before it, and agendas is newer than that run; Safari on macOS and iOS still needs the manual checks in
  [ACCESSIBILITY.md](ACCESSIBILITY.md) and [REAL-WORLD-CHECKLIST.md](REAL-WORLD-CHECKLIST.md).
- **The sync server cluster is measured on one machine only.** The capacity model's per-node and per-proxy numbers come
  from a 4-core test machine and must be checked on real infrastructure with scripts/loadtest before a large deployment
  ([CAPACITY.md](CAPACITY.md)).
- **The published container image is not live yet.** `.github/workflows/container.yml` publishes a signed multi-arch
  image on the first `v*` tag (step 2); until then `ghcr.io/walshd1/trellis-sync-server` does not exist and the Helm
  chart needs a locally built image (`image.repository`).
- **Small hosted-service limits:**
  - in end-to-end encrypted spaces the server can't re-key: after an organisation removes someone, the space shows "re-key
    due" and the next owner or admin device to come online rotates the key. Until then, new changes are still sealed
    under the old key, which the removed person holds ([SECURITY-MODEL.md](SECURITY-MODEL.md));
  - an invite-link member is tied to their account only when they join signed in, or when their device links the space
    (web, desktop and mobile alike: when the space is joined or opened, and after a personal sync); in a cluster, only
    when the space and the library are on the same node;
  - native shells sign in to hosted accounts with the passphrase, because a passkey can't be bound to a native scheme.

## Coming next

Nothing is being built right now. The waves above are done; the remaining work is the owner steps in this list.
