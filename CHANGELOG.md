# Changelog

All notable changes to Trellis are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). One version covers every deliverable (web app,
PWA, desktop, mobile, sync server and `trellis` CLI); `node scripts/version.js --check` keeps them in step.

## [Unreleased]

### Clean code: shared helpers
- Server: every refusal of the passkey checks (`src/webauthn.js`) now has its own test, with the exact error code and
  message, so later changes to those checks cannot change a refusal unnoticed. No code changed. Test:
  `server/test/webauthn-refusals.test.js` WAR-01 to WAR-15.
- Server: `HttpError.coded(status, code, message, extra)` builds an error answer with a machine-readable code
  (`{error, code, ...}`), the same as the long form. The connector API and the signalling relay used it through private
  copies, which are gone; the status page's admin routes use it. Every answer is unchanged: same status, message and
  body. Test: `server/test/http-error-coded.test.js` HEC-01 to HEC-03.
- App: a test checks that the two settings checkers, the presets table and the settings file's table, give the same
  shape to every key both name. It found three differences, listed in the test and left as they are for now: presets
  do not offer the "condensed" density, presets accept only day / week / month as the review unit where the settings
  file accepts any short word, and hidden sidebar entries are capped at 60 in a preset and 200 in a settings file.
  Test: `app/test/settings-schemas.test.js` SSC-01 to SSC-03.
- App: one call to your own Trellis Sync server with its token, `W6D.serverJSON` (`js/calendar/ics-fetch.js`), replaces
  the copies the Web Push settings and the worklog upload each had. The requests, answers and refusals are the same,
  and the helper adds one check: the token is only sent to the server's own address, so a path that would point the
  call at another host is refused before anything is sent. Start-up code is 165 bytes smaller. Test:
  `app/test/server-json.test.js` SJ-01 to SJ-04.
- App: an `html` tagged template (`js/core/html-tag.js`, loaded lazily) builds markup with every value escaped unless
  it is marked as already safe. The Plane Home quick links widget, its edit-link dialog and the status updates widget
  use it; their HTML is unchanged for the same input, hostile input included. Test: `app/test/html-tag.test.js` HT-01
  to HT-06.

### Server reliability fixes
- With a before-write hook set, a write no longer parses every stored task to find what changed: tasks the write did not
  touch are skipped, and the others are compared with their stored JSON (`src/lib-cache.js` `storedJson`). On Node 24
  the whole-library parse held the write lock for seconds on a library of about 1,500 tasks. Test: TW3H-06.
- State files that exist but cannot be read or parsed now stop the server with an error naming the file
  (`state_damaged`), instead of being read as empty: `_admin.json`, `_saas.key`, `_epoch.json`, `_setup.json`,
  `_transport.json`, `_untied-tokens.json`, `billing.json` and the control node's `moves.json`. Only a missing file gives
  the default. A copy of the damaged file is kept as `<name>.damaged-<time>`; recovery steps are in docs/OPERATIONS.md
  "Damaged state files". An unreadable `_saas.key` is never replaced by a new key. These files are now all written
  atomically and durably (temporary file, fsync, rename, folder fsync) through one writer (`src/durable-file.js`).
- An answer to a public form now nudges open event streams and emits `trellis.event.library-changed` (kind `formIn`),
  like every other write; before, connected devices learnt of it only at their next sync. A test checks that every write
  path of the service reaches both after-write hooks.
- The gauge `trellis_sse_connections_limit{channel="events"}` reports the configured `TRELLIS_SYNC_EVENTS_MAX`; it
  always showed the default 1000.
- A failed write to the audit log now logs `audit write failed` at error level (error code and place, never the
  record) and increments the new counter `trellis_audit_write_failures_total`. The request still goes on, and the
  append stays synchronous.
- The SMTP client reads replies with limits (4096 characters per line, 200 lines per reply or replies held) and ends
  the connection with an `smtp_protocol` error beyond them, as the IMAP reader does. It also refuses a sender or
  recipient address that contains a line break (`bad_address`), as a second layer behind the callers' checks.
- The cluster node no longer reads the test-only variable `TRELLIS_CLUSTER_TEST_SLOW_FINAL_MS`; tests slow a move's
  final copy through an injected hook (`createApp` option `clusterHooks`) instead. The variable is removed from the
  environment reference.
- `sendPush` (Web Push) requires the caller's fetcher and no longer falls back to the built-in `fetch`; the server
  already passes its SSRF-safe fetcher.
- Cluster moves: after the flip, a failed activation on the destination is no longer hidden by a successful release on
  the source. Each step keeps its own error; the move is then recorded as done with an "after the flip" note instead of
  a clean finish.
- On/off switches read by the sync server's `src/config.js` share one strict grammar: `1`, `true`, `yes`, `on` and `0`,
  `false`, `no`, `off`, in any letter case; unset or empty keeps the default. Before, `false`, `no` and `OFF` left five
  features on (publishing, link previews, calendar fetching, delta sync and its clean-up), and `on` turned four others
  off (for example `TRELLIS_SYNC_LIVE=on`). **Any other word now stops the server at start-up** with a message naming the
  variable; check your environment for misspelled values before upgrading. `TRELLIS_SYNC_TRUST_PROXY` still takes a
  number of hops.

### Added
- Places on tags and a Nearby list while Trellis is open (OmniFocus 9, web part). Turn on Settings → Choose how Trellis
  works → Features → Nearby (off by default). Then a tag's Details has a Place… button: type or paste coordinates
  ("48.8584, 2.2945", a `geo:` link or a maps link that contains coordinates), or use your current location, and choose a
  radius. A small drawing previews the circle. Nearby (in Extras) lists the available tasks of tags whose place you are
  inside, nearest first. Your location is read only while Nearby is open, or once when you click "Use my current
  location", and only with the browser's permission. It is never saved, synced or sent. No map or geocoding service is
  contacted. A tag's place syncs to your own devices with the tag, but never goes into shared spaces, guest views,
  published copies or the settings file (docs/SECURITY-MODEL.md "Places on tags"). No geofencing or notifications.
- Project pages: each task row shows the project's task identifier (`HOME-12`) when the project has one, as other lists
  already did (Vikunja VK-T26).
- Settings → Choose how Trellis works → Lists and sorting → "Show deadlines as days left": due dates on rows also say
  "4 days left" or "2 days ago" in any look, not only the Things look (Things 26). Unset, it follows the Things look as
  before; "Work like Things" turns it on. The setting syncs with your other choices.
- Finish day: when you have tracked time and the day isn't finished, the page asks once whether to warn you before
  closing Trellis with the day unfinished (Turn on / No thanks). Each device asks only once, and never when the warning is
  already set (Super Productivity SP-FD08).
- `trellis calc <expression>`: works out a date expression (`eom+2d`, `now+1wk`, `fri`) in local time or a duration
  (`2h30min` → `PT2H30M (2h 30min)`), with `--json`; an expression that reads as neither exits with status 2 and the usage.
- Taskwarrior uuid prefixes: the first 8 or more hex digits of a task's Taskwarrior uuid (the one export writes, or an
  imported task's own) name it as a `trellis` id word (`trellis 3f2a91bc done`) and in `uuid:` filters, in the command line
  and the app's filter box. A prefix that matches several tasks is refused with the count. `trellis info` shows an imported
  task's own uuid.
- Task sources: a title template, a project template and a label map for each issue source (Settings → Integrations → Task
  sources → "Title, project and labels"; also on the sync server, `PATCH /v1/integrations`). Placeholders `{title}`,
  `{repo}`, `{number}`, `{id}`, `{state}`, `{labels}`, `{url}`; the project template's project is made on first use; labels
  map to a tag, a priority or a property of the project. A preview shows an example and flags unknown placeholders and
  unreadable map lines. Templates apply when an issue becomes or updates a task.
- AI on pictures (with your own OpenAI-compatible endpoint that makes pictures): "Restyle with AI…" in a page picture's
  toolbar and block menu, and on a picture on a whiteboard, redraws it as a sketch, clay, watercolour or anime, or as your
  own prompt says (the endpoint's `/images/edits`). The whiteboard menu also has "Generate image…", from a prompt or from
  the selected sticky notes and texts. Each shows a preview first, then Insert, Replace or Discard; the result is stored like
  an uploaded picture. Hidden while AI is off or the endpoint makes no pictures; inside claude.ai the item says image
  output isn't available there.
- Folder sync in the web page and the installed web app in Chrome and Edge: Settings → Sync → "Folder on this computer
  (Chrome / Edge)" syncs through a folder you pick, for example inside Dropbox, OneDrive or Syncthing, one file per device in
  a "Trellis Sync" folder, as the apps' folder sync does. End-to-end encryption is on by default for it. The browser asks
  for permission again after a reload: Sync now asks at once, otherwise automatic sync pauses and Settings shows "Allow
  access". Firefox and Safari can't open folders, so the option stays hidden there.
- Shared spaces: a guest on one project. In a project's roles dialog an admin invites a guest who can view, comment on,
  or also add tasks to that one project (they land in its Inbox or Triage section); the guest sees nothing else of the
  space.
- Shared spaces: the owner can turn on end-to-end encryption for an existing space ("Turn on end-to-end encryption…" on
  the members screen). The server deletes its readable copy, the owner's device uploads the space sealed, and each member's
  device is let in again after comparing fingerprints.
- Shared spaces: a device restored with the recovery phrase re-joins the spaces you belong to (with sync encryption on):
  plain spaces at once, encrypted ones once an admin lets the new device in. The spaces screen also offers it.
- Shared spaces: each member is a person (Human) object of the space, listing the tasks assigned to them and where they
  are mentioned; an @mention in the space chat opens it.
- Agendas: a standing agenda for each person and each recurring meeting (with its next date and how often it meets), and
  one-off meeting agendas, all started from a template (1:1, team, board, review, simple, or your own: edit one as an
  outline or save any agenda as a template). Items arrive three ways: a quick add with `@Name` for a person or a meeting's
  @handle ("Raise the budget overrun @Sam"), "Add to agenda…" on any task (a live link that shows the task's current title,
  status and due date), or talking points typed on the agenda. In the meeting, tick items as discussed, note the outcome
  and turn any item into a task or a waiting-for on that person; Finish meeting keeps a dated record, rolls undiscussed
  items over to next time and can complete the discussed tasks. An agenda can be shared as a read-only link (tasks show
  their title and status only). Agendas sync between your devices and stay out of shared spaces. More → Agendas, or the
  Agenda button on a person.
- Agendas, with Features → AI on: minutes and actions from the meeting. Record it, upload the audio (transcribed by the
  offline model when chosen, else your AI provider) or import a transcript from Zoom, Teams, Meet or Otter (.vtt, .srt,
  .txt; no AI needed); Draft minutes returns a summary, an outcome per agenda item, new topics and actions with owners and
  dates, which you review and edit before anything changes. Applying fills in the outcomes, creates your tasks and other
  people's waiting-fors and keeps the minutes with the meeting record; shared minutes leave out the transcript unless you
  include it, and never the audio. The panel says where audio and transcripts go before they are sent; recordings are
  discarded unless you keep them.
- Sync server: an optional message bus for work between processes and nodes (`TRELLIS_BUS`): `memory` (in-process, the
  default, unchanged behaviour), `amqp` (RabbitMQ), `kafka`, or `hybrid` (jobs and cluster broadcasts on RabbitMQ, events on
  Kafka). Webhook, push and email jobs go through a durable outbox, so a broker outage delays them instead of losing them;
  cluster map changes, revocations and cache invalidation reach every node; library changes, audit and connect events go to
  a replayable log. Every message is signed (HMAC, keys derived from `TRELLIS_BUS_KEY`), job payloads are sealed with
  AES-GCM, and the receiver checks size, age, topic and payload shape before any handler runs; failed jobs retry with
  back-off and then go to a dead-letter queue. The RabbitMQ (AMQP 0-9-1) and Kafka clients are written from the public
  protocol specifications, with no new dependencies. Plain TCP to a remote broker needs `TRELLIS_BUS_ALLOW_PLAINTEXT=1`.
  See docs/OPERATIONS.md "Message bus". CI runs the adapters against real RabbitMQ and Kafka (a non-blocking job for now).
- Sync: freshness signals, so a sync server that holds back or freezes data gets noticed. Each device seals a small
  confirmed-write mark into its encrypted batches and sends an empty encrypted heartbeat at least every 12 hours. Settings →
  Sync → "Last confirmed writes" lists each of your devices with the last time this device could verify it end to end, next
  to what the server claims. Sync warns when a device the server reports as active stays silent here, when a device that
  used to sync regularly freezes, or when your own changes don't reach your other devices (threshold adjustable). Without
  end-to-end encryption the list says the times are only the server's word.
- Link providers: creating tasks from `trellis://add`, `add-project`, `paste` and the JSON command's create is off until you
  pair an app (`trellis://pair?client=…`, a dialog you answer; Settings → Integrations → Link providers). Each app gets its
  own token (expires after 7, 30, 90 or 365 days, revocable, kept on this device only as a hash, never synced or exported),
  "Ask each time" (default) or "Add silently", create-only scope, at most 30 links a minute and 50 items a batch; created
  tasks record which app made them. The token goes back only to an app callback scheme, never to a web, script or file
  address. Updates keep the existing URL token. See docs/native.md.
- Sync server: a generic connect endpoint for future providers (`POST /v1/connect/:provider/:operation`). A provider is a
  declarative manifest (auth, operations, typed inputs, a mapping of `{from}` / `{const}` values only), with a built-in
  `custom` provider configured as data. Off by default per library; each connection has its own token (shown once, stored
  hashed, expiry required, optional project limit, revocable), optional HMAC signing with a 5-minute window and single-use
  nonces, Idempotency-Key replays, a per-connection rate limit, provenance and an audit entry; operations touch only
  records the connection created. `GET /v1/connect/openapi.json` describes it; server/README.md "Connecting a new provider".
- Tests: an exhaustive model check of the warm-standby failover rules (`server/test/n-ha-model.test.js`): every ordering of
  lease requests, renewals, expiry, partitions, crashes, restarts, promotions and bounded clock drift between two servers
  and a witness, about 1.4 million states in four scenarios, checking that at most one server takes writes, that epochs
  only rise and are never shared, and that acknowledged writes survive a failover (by the device re-push after it). Broken
  variants of the rules are each caught with a shortest counterexample. It found the three failover bugs under Fixed.
- CI: a visual regression check on pull requests (`scripts/visual.js`): 12 key views at desktop and phone width, rendered
  from the PR head and from its merge base on the same runner and diffed pixel by pixel; the report (base, head and diff
  side by side) is an artifact. It never fails on visual changes, only when a view cannot render. `--self-check` renders
  twice and expects identical pixels.
- CI: a coverage ratchet (`scripts/coverage.js`, the `coverage` job): line, branch and function coverage of `app/lib`,
  `app/js` and `server/src` from the server suite and the app unit tests, failing when lines or branches drop more than
  half a point below `scripts/coverage-baseline.json` (app/lib 98.3 % lines, server/src 93.2 %).
- Tests: a mutation tester (`scripts/mutate.js`, nightly in `.github/workflows/mutation.yml`) for the sync and failover
  core, and the tests it called for: mutation scores rose from 62–76 % to 89–99 % for hlc, seq-text, sync-delta, the
  witness and the lease/fencing code, and from 46 % to 73 % (sampled) for sync-merge. Equivalent mutants are listed in
  docs/testing.md.
- CI: the performance benchmark (`scripts/perf.js`) runs nightly and on demand (`.github/workflows/perf.yml`) with a
  summary table against the budgets; informative until a few runs show the runners' spread.
- CI: 148 more smoke suites take their browser from `app/test/browser-lib.js`, so they can run in any engine; Chromium-only
  checks (clipboard permissions, CDP, media permissions) are guarded per check instead of keeping a whole suite on Chromium.
  The Firefox / WebKit job now runs the 127 suites that pass in both engines (was 10), in four shards per engine; a manual
  `cross-browser-all` job runs every eligible suite to find more. The harness shows every list row in Firefox and WebKit
  (they leave `content-visibility: auto` rows out of `innerText`) through a constructed stylesheet that a strict CSP
  allows, and tracks script and fetch loads on `file://` pages, where Firefox reports no request events.
- Sync server: an optional witness for a primary / standby pair (`trellis-sync-server witness`, then
  `TRELLIS_SYNC_WITNESS_URL`, `TRELLIS_SYNC_WITNESS_TOKEN` and `TRELLIS_SYNC_WITNESS_LEASE_MS` on both servers). A primary
  takes writes only while it holds the witness's time-bounded write lease (else `503 standby`, reason `no_lease`, which
  devices already fail over on), and a promotion is refused while the old primary still holds it, so a network partition
  can no longer leave both servers taking writes. Without a witness the pair behaves as before.
- Cluster: the control leader snapshots the shared rate counts and abuse windows (`_shared-limits.json`, every
  `TRELLIS_CONTROL_LIMITS_SNAPSHOT_MS`, also mirrored to Lease followers), so a control fail-over keeps them instead of
  starting from zero.
- CI runs a curated subset of the smoke suites in Firefox and WebKit (`cross-browser` job; core render, editor, sync,
  accessibility, calendar, whiteboard). `TRELLIS_BROWSER=firefox|webkit` (default `chromium`) picks the engine for the
  suites that use `app/test/browser-lib.js`. The job is allowed to fail (`continue-on-error`) until it has run green:
  the subset is not yet verified in those engines (docs/testing.md).
- Per-deliverable SBOMs on every release: `trellis-web-<tag>-sbom.cdx.json` (the web app's pinned vendored libraries)
  and `trellis-sync-server-<tag>-sbom.cdx.json` (`node scripts/sbom.js --part web|server`), next to the full CycloneDX
  SBOM; the container image's SPDX SBOM is attached to the release too, with its own build-provenance attestation.
- Reproducible web build check: CI builds the PWA twice and compares every file's SHA-256 (docs/RELEASING.md).
- Fuzzing: new targets for the admin-passkey CBOR decoder (differential against a reference decoder, forged
  assertions), the inert-image rewrite of inbound mail and task sources, the account-export ZIP64 writer (strict reader
  plus `unzip -t`, `zipinfo` and Python's zipfile) and CalDAV iCalendar; new structure-aware strategies for the
  Markdown + DOMPurify sanitiser target; time budget per target (`--seconds`, `FUZZ_SECONDS`), `FUZZ_SEED` /
  `FUZZ_TARGETS` / `FUZZ_OUT`, and a nightly `fuzz` workflow that uploads failing inputs (docs/testing-fuzz.md).
- App lock: with encryption at rest on, the lock's passkey can now open the encrypted data on this device. A key derived
  from its WebAuthn PRF output wraps the data key next to the passphrase, which stays as the fallback. Adding it needs the
  current passphrase; changing the passphrase keeps it; removing the passkey removes it. Where the browser has no PRF
  support, passkey unlock stays hidden while the data is encrypted.
- Accessibility: task lists are screen-reader lists ("item 2 of 3, level 2") named after their heading; the calendar
  month view is an ARIA grid with one Tab stop (arrow keys, Home/End and PageUp/PageDown move between days); whiteboard
  shapes can be resized from the keyboard (Alt + arrow keys), and moves and resizes are announced.
- Sync: automatic syncs now show the "server restored from a backup" prompt too, as a banner that does not take focus,
  once per restore.
- Server admin: a Cluster tab on the control node (nodes, health, libraries; drain, weight, mark down, remove,
  rebalance, move and cancel-move, each confirmed and audited).
- Hosted service in a cluster: people on any node can accept organisation invitations and use the organisation; passkey
  challenges work once across the whole cluster; sign-up, sign-in, reset, invite and mail limits and the abuse controls
  count cluster-wide on the control node (set `TRELLIS_SYNC_ABUSE*` there too), falling back to per-node limits when it
  can't be reached. The admin console's Accounts and Billing tabs list every node's accounts and subscriptions.
- Hosted accounts: the account screen works from the app served on another origin or in a native shell
  (`TRELLIS_SYNC_SAAS_APP_ORIGINS`), with bearer sessions over CORS without credentials; passkeys only from listed https
  origins under the RP id.
- Organisations: removing a member, or leaving, also removes them from the organisation's shared spaces.
- Hosted accounts: links in account mails (sign-in, verification, invitations, organisation invitations, reset) open
  the listed app origin (`TRELLIS_SYNC_SAAS_APP_ORIGINS`) the request came from; billing mails link to the origin of the
  last sign-in. Other requests keep getting `TRELLIS_SYNC_PUBLIC_URL`; no other link target is possible.
- Organisations: a space membership joined with only the invite link is now tied to the account when the join was made
  while signed in, or once the person's device syncs with the server (`POST /v1/spaces/:id/link`), so removing them from
  the organisation removes them from that space too. Existing member tokens keep working.
- End-to-end encrypted spaces: when an organisation removes someone, the space is marked as needing a new key (shown on
  the members screen) and the first owner's or admin's device that opens it removes their key and rotates at once; a
  pending member is dropped. docs/SECURITY-MODEL.md explains the window that remains until then.
- Microsoft Planner: task notes sync both ways through the Planner description, written with its ETag (a conflicting
  change is read again and retried once); remote images stay held as for Microsoft To Do.
- "Download my data" uses ZIP64 for exports over 4 GB or with more than 65,535 files.
- Abuse controls now also cover publishing pages and creating webhooks.
- Billing: open invitations are billed as seats; organisation plans can raise members' own library limits
  (`memberLimits`); withdrawing an account deletion resumes the subscription; opt-in Stripe Tax
  (`TRELLIS_SYNC_BILLING_AUTOMATIC_TAX=1`).
- Billing for the hosted service (sync server, package p-billing; off unless `TRELLIS_SYNC_BILLING=stripe` with
  `TRELLIS_SYNC_SAAS=1`; docs/saas.md "Billing"): plans from a strictly validated JSON file
  (`TRELLIS_SYNC_BILLING_PLANS`, a built-in `free` plan), Stripe Checkout and Customer Portal through a built-in HTTPS
  client (no dependency; idempotency keys; keys from the environment or `_FILE`, never logged), a signed webhook at
  `/billing/stripe/webhook` (HMAC check with timestamp tolerance, constant-time compare, secret rotation, replay
  protection) handling checkout, subscription and invoice events, a grace period after a failed payment, then a downgrade
  to free with an e-mail; organisation subscriptions follow the member count; deletion cancels the subscription. Per-plan
  storage, data size, spaces, space members, devices and organisation limits are now enforced per account library. The
  app's Settings → Sync → Account gains a Plan part (upgrade buttons per plan and interval, "Manage billing"); the admin
  API gains `/admin/api/billing` (subscriptions, comp a plan, audited). In a cluster the routing proxy sends each webhook
  to the customer's node.
- Administration consoles on the server's admin page: Accounts (search, details, comp a plan, schedule or cancel
  deletion), Billing (mode, plans, subscriptions), Abuse (bans, reports) and Status (post, update and resolve incidents and
  maintenance), shown only for the features the server has (`GET /admin/api/features`), under the page's strict CSP with
  every value rendered as text.
- Hosted service edge (sync server; all off by default; docs/OPERATIONS.md "Hosted service: status page and abuse
  controls"): a public status page (`TRELLIS_SYNC_STATUS_PAGE=1`; HTML without script in light and dark, JSON and an Atom
  feed; component states including each cluster node's readiness by id, uptime over 24 hours, 7 and 90 days from
  per-minute samples, incidents and scheduled maintenance posted by administrators and audited; `TRELLIS_SYNC_STATUS_PATH`
  to move it); abuse controls (`TRELLIS_SYNC_ABUSE=1`) with sliding-window limits per address and per /24 or /56 network
  for sign-up, sign-in, password reset, invites, publishing and webhook creation, temporary bans with an admin API,
  disposable and allow / deny e-mail domain lists, optional proof-of-work challenges solved in the browser instead of a
  third-party CAPTCHA, and `trellis_abuse_*` metrics; and "Report abuse" on published pages, with reports kept for the
  operator, who can dismiss them or unpublish the page.
- Hosted accounts for running Trellis Sync as a service (off unless `TRELLIS_SYNC_SAAS=1`; docs/saas.md): self sign-up
  with e-mail and passphrase (scrypt) and e-mailed verification and reset links, optional passkey sign-in, HttpOnly
  `SameSite=Strict` cookie sessions with CSRF checks, one personal library per account with a random id, device
  credentials registered from the account; organisations with e-mail invitations (signed, expiring, single use), owner /
  admin / member roles, removal, ownership transfer, seats, a `free` plan and linked shared spaces; the GDPR export (ZIP)
  and account deletion with a 7-day grace period, then a hard delete of data, index entries, attachments and created
  spaces; `trellis-sync-server account list | export | delete | cancel-delete` and `/admin/api/accounts`; cluster routing
  of account requests. In the app, Settings → Sync → Account appears when the page's own server runs hosted accounts.
  Billing plugs in through `accounts.limitsFor` / `setLimitsProvider` / `seats` / `onEvent`.
- OmniProject hub (docs/integrations/omniproject.md): a task source `omniproject` that brings in the items assigned to you
  in Jira, ServiceNow, SAP and OmniProject's other connectors as linked tasks ("Jira via OmniProject", with a link back),
  keeping only id, title, status, due date and link; the hub's connectors and projects; reminders sent through
  OmniProject's notification routing, with the Automation Slack webhook as fallback; a signed webhook address that
  refreshes the source when OmniProject reports a change; Settings → Integrations → OmniProject. Write-back is ready
  but today's OmniProject refuses changes from API tokens. A spec for a Trellis connector on the OmniProject side:
  docs/integrations/omniproject-connector-spec.md.
- Microsoft 365 and Google Workspace for organisations (optional, off until configured; docs/integrations/microsoft-365.md
  and google-workspace.md): a connection held by the sync server (OAuth with PKCE, tokens kept and refreshed on the server,
  never returned); Outlook calendar two-way for tasks with due dates; OneDrive, SharePoint and Google Drive file links
  (task menu → Link a cloud file); starred or labelled Gmail to Inbox tasks; push instead of polling for Microsoft To Do
  (Graph change notifications) and Google Calendar / Drive (watch channels), renewed before they expire; the daily digest
  and reminders posted to Microsoft Teams or Google Chat; admin sign-in with Entra ID (single- or multitenant, with the
  tenant checked) or Google (limited to a Workspace domain with `TRELLIS_SYNC_OIDC_HOSTED_DOMAIN`). Settings →
  Integrations → Microsoft 365 and Google Workspace.
- Nextcloud and CalDAV (wave Q): Login Flow v2 sign-in; task lists (VTODO) and one calendar per account sync both ways
  with ETags and sync tokens; link Nextcloud files to tasks; daily backups to a Nextcloud folder; a Deck source from the
  same sign-in; reminders and a daily digest in Nextcloud Talk (signed bot) or Matrix; any other CalDAV server such as
  Open-Xchange. Sign-in presets `TRELLIS_SYNC_OIDC_PRESET` (keycloak, nextcloud, proconnect) and
  `TRELLIS_SYNC_OIDC_CLAIMS`; `TRELLIS_SYNC_NEXTCLOUD=0` turns it all off. See docs/integrations/nextcloud.md and
  docs/integrations/opendesk-lasuite.md.
- Public API `/api/v1` (off unless `TRELLIS_SYNC_PUBLIC_API=1`): personal access tokens with scopes (`tasks:read`,
  `tasks:write`, `projects:read`, `projects:write`, `tags:read`, `comments:read`, `comments:write`, `webhooks:manage`),
  expiry and last use (shown in Settings and the admin page); tasks, projects, tags, comments, search and webhooks with
  cursor pagination, ETags and If-Match, idempotency keys, RFC 9457 problem details, per-token rate limits, a CORS
  allowlist and audit entries. OpenAPI 3.1 at `/api/v1/openapi.json`; docs/api/README.md.
- Outgoing webhooks are turned off after repeated failed deliveries (`TRELLIS_SYNC_HOOK_DISABLE_AFTER`, default 3).
- Government sign-in presets for server administration: GOV.UK One Login (`private_key_jwt`, vectors of trust,
  userinfo, back-channel logout), EU Login, FranceConnect, and Keycloak-broker presets for BundID / the German eID and
  SPID / CIE, with eIDAS level-of-assurance mapping and a minimum level (`TRELLIS_SYNC_OIDC_PRESET`,
  `TRELLIS_SYNC_OIDC_MIN_LOA`). See docs/integrations/government-uk.md and government-eu.md.
- GOV.UK Notify for e-mail reminders and digests, and text message (SMS) reminders and digests
  (`TRELLIS_SYNC_NOTIFY_API_KEY_FILE`, `/v1/integrations/govuk-notify`).
- Sync server warm standby (high availability, step 1): `GET /ready` (and `ready`, `role`, `epoch` in `/v1/health`); a
  second server with `TRELLIS_SYNC_ROLE=standby` (or `trellis-sync-server standby --from URL`) copies the primary through a
  token-protected replication API (`TRELLIS_SYNC_REPLICA_TOKEN`) and reports its lag; `trellis-sync-server promote` or the
  admin page's Availability tab promotes it; epoch fencing (`TRELLIS_SYNC_PEER`, `X-Trellis-Epoch`,
  `X-Trellis-Min-Epoch`). See docs/OPERATIONS.md "High availability (warm standby)".
- Apps: an optional backup server address in Settings → Sync; syncs fail over to it when the main server stops answering
  or is a standby, show "Synced through the backup server", and go back with "Use the main server again" once the main
  server is the primary again. Devices remember the highest server epoch and refuse an older server.
- docs/SCALING-PLAN.md: the plan for step 2, one library per node.
- Operations (package o-ops):
  - Prometheus metrics on a separate, token-protected listener (`TRELLIS_METRICS`, `TRELLIS_METRICS_ADDR`,
    `TRELLIS_METRICS_TOKEN[_FILE]`); fixed-list labels with series caps.
  - Request ids (`X-Request-Id`, `rid` in log lines; trusted only from the proxy) and optional OTLP traces
    (`TRELLIS_OTLP_TRACES_URL`, `_SAMPLE`, `_AUTH_FILE`).
  - A graceful SIGTERM drain (`TRELLIS_SHUTDOWN_GRACE_MS`, default 20 s; `/ready` answers `503 draining`; live streams
    get a reconnect hint). `server.js backup` records `_backup-status.json` for the backup-age alert.
  - SLOs (99.9 % sync availability, p99 < 300 ms) with multi-window burn-rate alerts, 32 alerts with runbooks
    (docs/RUNBOOKS.md), Alertmanager routes, five Grafana dashboards and a Compose observability profile
    (`deploy/observability/`, `server/docker-compose.observability.yml`).
  - Helm chart `deploy/helm/trellis` (modes single, ha, cluster) and rendered manifests `deploy/k8s/`, validated against
    the Kubernetes 1.31 schemas and run on k3s.
  - Compose files for ha (`docker-compose.ha.yml`) and cluster (`docker-compose.cluster.yml`).
  - A container release workflow: multi-arch image on GHCR, Trivy gate, cosign keyless signature, SBOM and provenance
    attestations (docs/OPERATIONS.md "Verify the image").
- Sync server cluster (scaling step 2): `trellis-sync-server proxy` (a routing proxy that sends each request to the node
  holding its library: tokens and secrets through a hash index the nodes publish, publish links, space joins, pairing,
  CalDAV / WebDAV; health checks of each node and its standby), `trellis-sync-server control` (the node map, library moves
  with a short write pause and no data loss, drain, rebalance, the admin page and single sign-on across nodes, leadership
  by a file lock or a Kubernetes Lease) and `trellis-sync-server cluster …` (init, add-node, move, drain, rebalance,
  status, history). A server becomes a node with `TRELLIS_NODE_ID`; nothing changes without it. See docs/OPERATIONS.md
  "Cluster" and docs/SECURITY-MODEL.md §5e.
- `scripts/loadtest/`: a dependency-free load tester (steady sync, burst after an outage, pairing, attachments, event
  stream soak; open-loop arrivals; several worker machines with one aggregator) and docs/CAPACITY.md, the capacity model
  with this machine's measurements.
- Terraform / OpenTofu (package o-tf, `deploy/terraform/`, provider matrix in its README):
  - Modules: `trellis-vm-cloudinit` (the hardened Compose setup as cloud-init, roles single / primary / standby,
    nightly rclone backups, keys-only SSH; for on-prem targets ufw and a virtual IP with `trellis-vip`, which checks
    for a duplicate address before taking it), `trellis-k8s` (the Helm chart with a write-only Secret, optional
    Traefik, cert-manager, ClusterIssuer and backup CronJob) and `k3s-cloudinit`.
  - Examples: AWS (EKS, EC2), Google Cloud (GKE, Compute Engine), Azure (AKS, VMs), Hetzner, OVHcloud, DigitalOcean,
    Scaleway, STACKIT, IONOS, Open Telekom Cloud, OpenStack / Sovereign Cloud Stack, Proxmox VE, XCP-ng (Xen
    Orchestra), VMware vSphere and bare metal (cloud-init files applied by hand, from a seed ISO or over SSH; k3s on
    existing servers; the chart on an existing cluster). Each has single and HA layouts with a promote script, backups,
    TLS, a state backend example and `terraform test` suites with mock providers (`scripts/tf-check.sh`).
- `node scripts/test-all.js` (`npm run test:all-tiers`): every test tier the machine can run (unit, smoke shards in
  parallel, server, build, fuzz, regex lint, typecheck, deploy, containers, k3s, Terraform, load-test smoke, HA chaos)
  with a summary table, `--only`, `--skip`, `--fast` and a `--json` report; tiers that cannot run are skipped with the
  reason. docs/testing.md lists the tiers and what CI runs; CI has a manual "All test tiers" run.
- Property-based and model-based tests of sync and merge (docs/testing.md "Property-based and model-based tests"). A
  zero-dependency property harness (`scripts/prop/prop.js`: seeded generators that compose, shrinking to a minimal
  counterexample, `PROP_SEED` / `PROP_RUNS` / `PROP_ONLY`, and a reproduce line on failure) drives app/test/sync-props.test.js:
  the hybrid logical clock (monotonic, causal, clamped), the merge laws (commutative, idempotent, associative up to the
  operation-time bump), convergence in any delivery order, no lost writes, deletes that win and never come back, delta
  sync = snapshot sync, seq-text convergence and intent, the tombstone collection watermark and clamping of future times,
  all on Trellis-shaped records with hostile strings and clock skew. An explicit-state model checker
  (`scripts/prop/model-check.js`) explores every interleaving of 2 or 3 replicas with bounded edits and deletes over a
  network that reorders, duplicates and drops messages (app/test/sync-model.test.js), with a larger bound in the nightly
  fuzz run. Deletes stay whole-record by decision: the one case the checker found where a second delete
  can be undone by a per-field merge of edits the deleting device never held is documented in app/CONTRACT.md "Deletes"
  and pinned by SMC-K1.

### Security
- Security audit fixes (docs/SECURITY-MODEL.md "Security audit fixes (December 2026)"), each with a regression test:
  - Encrypted sync (the e2e library and e2e spaces) never falls back to the plain snapshot exchange; with no sealed
    exchange the sync stops.
  - Signed answers v2 bind each answer to the request's credential and the HA epoch; pinned devices that see v2 refuse v1.
  - Server: lock-outs hold under concurrent guesses; a credential that must prove possession is refused over Basic under
    every policy; secrets made with a device credential go with the device; file answers come from one open file; more
    secret routes and token prefixes are redacted in logs; quotas, device and organisation limits are taken under locks;
    the `__Host-` account cookie only over https; password reset timing no longer reveals whether an account exists.
  - Spaces: prototype-named ids refused, role changes end live streams at once, attachment changes follow project roles,
    e2e spaces stop reporting delivery counts, sealed comments are capped, and a space's budgets follow its owner's plan.
  - Integrations: the workspace token goes only to its own host, stored secrets stay with their origin, task-source host
    names are checked on every call, and webhooks and e-mail in refuse or strip control characters.
  - App: remote images inside spaces wait for a click in every renderer (whiteboard notes, transclusions, view cells,
    history, PNG export); share-target POSTs add nothing until Add; the "removed from sync" notice needs this tab's own
    wipe record; the plug-in bridge checks own properties; no-network plug-ins run in a worker.
  - App records: ids with markup characters or whitespace are refused at every entry point (Store, delta sync, backup
    import, server), and field types are enforced at the Store; one bad record can no longer stop the screen drawing.
  - Two-click confirms keep their armed state in memory; space and sharing actions run only from the app's own panels;
    a member's role change needs a confirm click.
  - Spaces: remote attachments, covers and PDF embeds wait for a click.
  - Content Security Policy: exact pinned CDN files instead of whole hosts; the desktop shell drops `'unsafe-inline'`.
  - Mermaid 10.9.1 → 10.9.8, loaded lazily with strict settings, label markup passed as text, and its SVG sanitised
    before insertion (tracked in VENDOR and the SBOM).
  - Command line: shell completion treats names as data and quotes its replies.
  - Android: app-data backup and device-to-device transfer are off.
  - Deploy: the Caddyfiles drop a client's request and trace ids; the Helm chart documents the ingress-nginx equivalent.
- Security audit follow-up: the residuals of the audit fixes (docs/SECURITY-MODEL.md "Residuals closed"), each with a
  regression test:
  - Digest and reminder mail need a confirmed address (`/v1/integrations/email/verify` and `/confirm`); otherwise
    `403 mail_unverified`. Settings → Integrations → Email has the confirm step.
  - Tokens made before device tags are listed under Settings → Sync → Devices and can be removed there or with a device;
    `TRELLIS_SYNC_LEGACY_TOKEN_DAYS` retires them (default `0`, off).
  - Signed answers v1: `TRELLIS_SYNC_SIG_V1` (off for a new data directory, on for an existing one, recorded in
    `_transport.json`). Cookie sessions sign their session id. The app and command line always ask for v2.
  - Outgoing webhooks, the before-hook, Nextcloud, OmniProject and websocket targets are checked again when called.
  - The request id in logs is always the server's own; `TRELLIS_SYNC_UPSTREAM_IDS` and `TRELLIS_PROXY_UPSTREAM_IDS` log a
    proxy's id as `upstream_rid`.
  - Attachments are served only while a visible record lists them by id.
  - Remote attachments on imported or connector records wait for a click outside spaces too; the app sends no referrer.
  - Follow-ups to the audit fixes: a Zettelkasten note's source (author, title, year…) is kept by the record checks; an
    old cached answer made for another of the page's credentials is treated as a stale copy (retried), not as an
    interception; the page Share dialog's guest invite works again under the own-panel rule.
  - A primary makes its server identity key when it starts, and a new or rotated key reaches a standby at once: with v1
    signatures off a new primary made its key only on first use, after a standby's first copy, so a promoted standby
    showed another identity and devices could not sync through it.
- DOMPurify 3.5.0 → 3.5.1, a sanitiser hardening release: option copies that the browser mirrors into `<selectedcontent>`
  during in-place sanitising are now cleaned too, and the root element is no longer cloned and hoisted. Vendored copy, CDN
  pin and SRI hash (`app/index.html`, `scripts/build-web.js`), `package.json` and the lockfile all move together. The
  tarball matches the registry's published integrity.
- Shared spaces, project guests: enforced on the server. A guest reads its project only through routes that return a
  fixed list of task fields; every other route (sync, search, pages, files, history, chat, exports, the API) stays denied,
  and other ids answer the same 404 as missing ones. Revoking the share or the guest ends access at once.
- Shared spaces, turning on encryption: owner only, refused while guests, people waiting or published items exist; every
  invite is revoked and every plain file of the space is deleted from the server except its membership file. Plain writes
  and replays are refused afterwards; there is no way back to plain. Backups made before the switch still hold the plain
  copy (docs/SECURITY-MODEL.md 5b⁗).
- Shared spaces, re-joining after a restore: member tokens kept in the personal library are sealed under a key derived
  from the sync encryption key and are written only while sync encryption is on. Re-joining a plain space replaces the
  token (the old one stops working); an encrypted space admits the restored device only after an admin's device lets it in.
- Shared spaces, review fixes. A re-joined membership keeps its ties to the library, the device and the recovery-phrase
  sign-in it came through, so an organisation removing the person, removing that device or turning the phrase sign-in off
  still ends it; on the library's own server it is also tied to the restoring device. Two re-joins with one token can no
  longer both succeed. A write whose body was still arriving when the owner turned on encryption is refused instead of
  putting a readable copy back on the server, and the server never stores a readable copy of an encrypted space's library,
  whoever writes it. The app checks a space with its server before uploading a plain file to it. A guest's 60 new tasks an
  hour can no longer be exceeded with a burst of parallel requests. A person page another member made first, posing as
  someone, is not shown as that person.
- Sync server and app: protection against an attacker in the network path, even one with a valid certificate (a TLS
  inspection box, a rogue CA). The server has an identity key (`DATA_DIR/_server-key.json`, or
  `TRELLIS_SYNC_SERVER_KEY_FILE`; `trellis-sync-server key init | show | rotate`) and signs every sync answer and every live event
  frame, bound to the request's own nonce. The app and the `trellis` CLI pin that key per server address, the first time
  or through pairing, and stop with a clear alert, never a wipe, on an unsigned, altered or replayed answer. Key rotation
  is followed automatically through a statement both keys signed; any other key change needs the user to compare
  fingerprints (shown in Settings → Sync → Server identity, on both pairing screens and on the admin page). Device
  credentials are bound to a non-extractable key on the device: each request carries a signed proof covering method, path,
  body, time and nonce, so a token copied off the wire is useless (`TRELLIS_SYNC_REQUIRE_PROOF`, default `enrolled`;
  existing devices bind themselves after their next signed answer). HSTS is sent for two years whenever the request is
  known to be https, with preload only on request (`TRELLIS_SYNC_HSTS_PRELOAD=1`). Authenticated requests over plain http
  from public addresses get `426 https_required` (`TRELLIS_SYNC_ALLOW_HTTP=1` to allow them). A device keeps one proof key
  per server identity, so failover to a backup and moves between cluster nodes that share the key file keep working; a
  standby's 503 for the key document counts as an outage, not as an older server. A cluster node refuses to start without
  `TRELLIS_SYNC_SERVER_KEY_FILE` (or when the file is missing): make it once with `key init --file` and give every node the
  same file (the Helm chart's Secret now needs `server-key` in cluster mode; the Compose cluster shares it through a volume).
  See docs/SECURITY-MODEL.md 5h.
- Sync: end-to-end encryption is on by default for remote sync providers (a sync server that isn't on this device, WebDAV,
  Dropbox, OneDrive, Google Drive and connectors). Setting one up asks for a sync passphrase in the same flow, or offers to
  join a library that already has one; nothing syncs until you choose. Skipping takes an explicit "Continue without
  end-to-end encryption" with a plain consequence and a confirmation, and a "Not end-to-end encrypted" marker then stays in
  sync status, settings and shared spaces. Existing unencrypted remote setups get the choice once. Local folders and servers
  on this device are unchanged.
- Red team (December): a malicious direct-sync peer could make an honest device delete records by signing a forged
  tombstone watermark and answering with a pruned snapshot (PEER-01, high). A peer's watermark is now bounded by the
  clock and trusted only up to what its owner has signed, and coming back from the stale state never deletes a record just
  because the snapshot lacks it.
- Sync server: one inbound gate checks every request before any handler runs (method, URL, encoding, control characters,
  query keys, headers, content type, size, then each route's body schema with unknown keys and prototype keys refused);
  live-channel and signalling messages have one schema per type. A route-coverage test fails if a route has no schema.
- App: one shared validator (`app/lib/inbound.js`) checks every outside input where it arrives (deep links, launch
  parameters, native events, window and tab messages, push data, the share target, files, drops and pastes, sync and
  backup data, the live channel, peer frames, AI and integration answers); a coverage test fails on an unchecked listener.
  The URL scheme has its own allow-list gate before every action.
- Sync server: a capture upload made of many tiny multipart parts could stall the server for over a second from a
  capture-only token; parts are now capped (`TRELLIS_SYNC_MULTIPART_MAX_PARTS`, default 1000, 413) and the e-mail parser
  reads parts one at a time. Uncaught exceptions now log and exit for the supervisor to restart; a live-channel ping can no
  longer leave an unhandled rejection. Wrong tokens on `/v1/health` count towards the auth-failure limit.
- Sync server: generated links no longer trust an unknown `Host` header; without `TRELLIS_SYNC_PUBLIC_URL` a Host must name
  this server or be listed in the new `TRELLIS_SYNC_ALLOWED_HOSTS`, else links use localhost.
- App: a space member could plant a zero-click tracking image with a protocol-relative address (`//host/x.png`); every
  image is now held unless it resolves to this page's origin or localhost, in notes and in the editors.
- App: the static page's Content-Security-Policy no longer allows inline scripts (its two inline scripts are allowed by
  hash, checked by a test); `data:` is gone from object-src and frame-src. Plug-ins load their code as blob: scripts.
- App: notification clicks, icons and badges accept only same-origin addresses, and Complete / Snooze only call a sync
  server this device subscribed with. Tokens and ids use crypto randomness with no `Math.random` fallback. A forged
  sign-in redirect can no longer cancel or finish a Google sign-in. The idle app lock engages when the page returns from the
  back/forward cache or comes back into view, not only on the next timer tick.
- Android: app data is excluded from cloud backup and device-to-device transfer (`mobile/scripts/setup-native.js`).
- Inbound mail and task sources (NET-02): remote images could still load from an embed line whose address held a
  `"`, `]` or more than 2048 characters, from two links joined into an embed once their titles were removed, or from
  `!\[` inside a link label (the Markdown renderer unescapes it); such images are now written `\!\[`, which shows the
  same text, and titles never span lines.
- App regular expressions no longer backtrack super-linearly (ReDoS) on crafted imports, synced notes, Markdown, e-mail
  addresses, colours or queries: overlapping runs split or made possessive; `npm run lint:regex` (eslint-plugin-regexp
  no-super-linear-backtracking over app/ and server/) runs in CI.
- The document parser (app editor and the server's document conversion) no longer takes quadratic time on runs of `[`,
  `[[` or `![` (100 KB took 12 s): link text, wiki links and image alt text are found from an index of the brackets,
  with the same results (checked against the old patterns on 450,000 random inputs).
- Notes with raw HTML no longer keep forms, buttons, frames or embeds when the Markdown libraries are loaded (the fallback
  renderer already dropped them); found by the browser fuzzer once it ran with DOMPurify, as users have it.
- Very deeply nested HTML is shown as text before DOMPurify parses it too (it took seconds per paste before).
- No regular expression is built from user text any more: LIKE (`%`, `_`) and `*` filters use a linear wildcard matcher
  (`Filter.wildcard`) instead of `.*` regexes that backtracked polynomially on crafted filters; citation-style locator
  terms, page ids in backlinks and block ids from links are escaped or compared as text (test regex-safety).
- Input-sanitisation audit (tests `server/test/input-safety.test.js` ISF-01…09, `app/test/input-safety.test.js` ISA-01…03):
  - Inbound e-mail (forwarding services and the IMAP watcher), link previews and CalDAV request bodies no longer stall the
    server: tag-stripping and embed-title patterns that took seconds to hours on a body of repeated `<`, `](`, `<meta `,
    `<!--` or `<prop-filter ` are linear now, and the text is cut to its kept length before any of them run.
  - The IMAP client caps what one command's answer may hold in memory (literals and untagged lines), so a mail server that
    keeps streaming is disconnected instead of running the process out of memory.
  - The static web app's folder redirect is built from the resolved folder, so `//other.site/..%2Fjs` can't become an
    off-site redirect.
  - A malformed `%` escape in a page, context or CalDAV path is a 400, not a server error.
  - Backup restore refuses a backup whose files (or folders) are symbolic links.
  - Task sources follow a "next page" link only on the same address as the source, so a hostile self-hosted server can't
    send your token to another host.
  - A task title or comment such as `[x](https://a/(https://b/style=…)` no longer nests a link inside another link's address
    (a shared-space member could cover the screen with an invisible link).
  - CSV exports (database grid, Mindwtr, Todoist-style, OpenProject) write a cell that starts with `=`, `+`, `-` or `@` with a
    leading `'`, so a title can't run as a spreadsheet formula; plain numbers are unchanged.

### Fixed

- Tests: the upgrade suite (k-upgrade) began failing once its frozen fixtures were more than seven days old, because
  the page auto-archived their done tasks and dropped due reminders; the page now runs on a clock pinned to a minute
  after the fixtures were made. Outside Chromium, a browser context that allows service workers no longer gets the
  test harness's CDN route, since request interception kept the service worker from controlling the page in Firefox
  (platform.smoke.js).
- The banner shown when a security file fails to load (`sec.broken*`) printed raw keys: once the app seals itself the full
  English catalogue never loads, so those strings are now in the start-up English core. Tests that drew a project view,
  opened the drawer or the area dialog now wait for the lazy groups that draw them (list-markup LM-04, net-sec NS-03,
  wave9-data W9D-08), wave9-pages W9P-01 waits for the debounced save, and locales/en.json follows the catalogue's order
  again after the merges (parity).
- The Upcoming greeting showed a raw key after midday when the full English catalogue could not load: only "Good
  morning" was in the start-up English core. The afternoon, evening and night greetings are now there too (startup-lazy
  SLZ-06 failed after 12:00).
- The New area and Edit area dialogs lost their "Inside" (folder) choice when the project pages had not loaded yet: the
  dialog opens once that group arrives, but the choice was added straight away, before the dialog existed. It is now added
  after the dialog opens (startup-lazy SLZ-04b; wave9-data W9D-08 failed in Firefox, WebKit and the bundled build).
- Tests: d-collab DCOL-02 counted a space sync still running from the first 30 s tick as a second tick on slow CI
  runners; it now waits for that request to finish. DCOL-01 records the editor's write requests from before the edit, so
  a request the save itself starts is caught (and reported with its stack) too.
- Space chat: when the chat redrew before Send (its messages finishing loading, a new message arriving, a sync), a file
  picked in the composer was dropped, so the message went without it, and the text being typed was wiped. Both are now
  kept, with the caret and focus, and put back into the redrawn form; picked files stay until the message is sent.
- Passphrases: a passphrase made with "Generate a passphrase" (encryption, changing the sync passphrase, the app lock) was
  emptied from both fields by a Settings redraw that landed just after it, such as a lazy section or a server answer
  arriving; typed text already survived those. Generated text now counts as typed, and the "write it down" note stays.
- Start-up: opening or reloading the app on a page another script adds (such as #tomorrow) could leave the page's
  header (title and quick add) empty when the library took a moment to open; the header is now drawn once the page is
  known.
- Tests: the browser smoke suites wait for the condition they check instead of a fixed time in the places that failed
  under load or in Firefox and WebKit (redteam-client RTC-02c, wave10-ai W10A-01, l-crypto LCS-02, edgeless-live
  ELV-01, collab COLL-04 / COLL-06c, wave9-data W9D-03, integrations-extra GX-S03, wave9-ui W9U-03, wave11-notes
  W11N-02), and about 400 fixed sleeps in 34 suites became condition waits (5,055 → 4,647). RTC-02c's stray request
  came from the test helper `UX.roundTrip`, which parsed the note into the live page and so fetched its images; it now
  parses into an inert document. New shared waits in `app/test/wait-lib.js` (`until`, `value`, `poll`, `settle`;
  `until` lets a queued redraw finish before it returns), re-exported by `browser-lib.js`; every browser context now
  answers the app's pinned CDN libraries from `app/vendor`, so no suite depends on the real CDN. `scripts/run-tests.js
  --repeat=N` runs suites N times and reports each that failed in any run, `--stress[=W]` runs them beside W busy
  processes, and `--sleeps` counts the fixed sleeps left (docs/testing.md "Finding flaky suites", "Waiting").
- Sync: a task, project or page trashed in the same millisecond as its last edit, or trashed on a device whose clock runs
  behind the device that made that edit, came back at the next sync (the very version it trashed undid the delete). A
  trash now takes an `updatedAt` 1 ms past the version it trashes. Found by the new merge property tests.
- Sync: a restore made on a device whose clock runs behind the device that trashed the item was undone at the next
  snapshot sync, while delta sync kept it restored, so devices could disagree. A restore now takes an `updatedAt` 1 ms
  past the trash it undoes.
- Sync: a delete made after seeing every edit could still be undone when two devices had merged the same edits in a
  different order: one held the deleted version under a newer timestamp (a merge's 1 ms bump), and that copy passed for a
  concurrent edit. The delete window now compares the copies' contents without that timestamp. Found by the new sync
  model checker.
- Sync: merging a page whose body held a very long run of spaces, tabs or blank lines took seconds on every device and
  on the server (two regular expressions in the block splitter backtracked quadratically); it is linear now.
- Attachments over 5 MB couldn't be stored in Safari Private Browsing or other WebKit sessions that keep no data: the
  device's large-file store saved each 4 MB chunk as a Blob, which WebKit refuses to put in IndexedDB there. Chunks are
  now stored as bytes (chunks already stored as Blobs still open), and turning encryption at rest on or off reseals them
  the same way. Found by the Firefox / WebKit run of wave7-data, wave10-data, wave12-notes and redteam-crypto2.
- Forecast, Planning and Outline: the selected day, the selected journal item and the held outline row drew white (light
  theme) or near-black (dark theme) text on the pale accent background, below the WCAG contrast minimum; they now use the
  accent colour, as other selected items do (k-a11y KA11Y-01 / KA11Y-04 on the Forecast page).
- Settings: a redraw started by a lazily loaded file could wipe a field being typed into in Safari and other WebKit
  browsers (seen on Settings → Sync → turn encryption on: the passphrase lost its first characters). The "wait while
  typing" rule only held when no event was being handled, and WebKit still reports a finished event (a script's load, a
  keystroke) to the code that runs after it. It now holds for everything except a click or key that is being handled, and
  any redraw that does happen puts the typed text, caret and focus back.
- Settings → Import: choosing a Jira, Linear or Asana file could do nothing when the page redrew just before (more often in
  WebKit): the importer adds its file input after the step that puts kept file inputs back had already run. That step now
  runs after every other, including those of files loaded later (`AFTER_LAST`).
- Settings: redraws after background work are batched into one per frame. Opening Settings → Sync redrew the whole page
  about 80 times in a second as its sections and server answers arrived; it now redraws a handful of times. A click or key
  still redraws at once.
- Live sync: a change made while a device's live channel was closed (for example while it reconnected after getting its
  own credential on first sync) was not picked up until the next scheduled sync. The server's `hello` event now says when
  and by which device the space last changed, and a device that missed that change runs one catch-up sync on reconnect.
  Writes that change nothing are not counted, so reconnecting does not cause needless syncs.
- Shared spaces (end-to-end encrypted): the clean-up of removed-item markers (a removed checklist step or page block)
  never ran in a browser, only in Node: `spaces-e2e.js` looked its libraries up on `globalThis`, where a classic script's
  top-level `const` is not found, so no device stated what it had applied and nothing was ever collected. It runs now.
  The rule is unchanged: a marker goes only after every counted device, viewers included, has stated that it applied
  the removal (spaces-e2e E2E-11, SPE-04, SPE-05). Whole-record deletion is not affected. Not covered by a browser test:
  page-block markers, removed members, key rotation during collection, and a device silent for more than 90 days (the
  documented residual: an item it still holds can come back).

- Week start: every view now reads it through one function (`calWeekStart()`), which allows Sunday, Monday or Saturday.
  Before, a Sunday start reached saved filters and quick add as Monday, a Saturday start reached the Planned view as
  Monday, and a stored value outside those three was used as it stood by reports and month grids while the calendar fell
  back to Monday (fixes-ui FX-20, arch ARCH-7).
- AI: an error answer whose JSON body is `null` showed "Cannot read properties of null"; it now shows the provider error
  with the HTTP status. Five AI strings ("Thinking…", "Discard", "Generate" and two error messages) showed their key
  ("errHttp") since the start-up trim moved them out of the embedded English catalogue; they have their English again
  (wave9-ai W9A-20), and `app/test/lazy-strings.test.js` fails when a script shows such a string without its English.
- Code map: 60 names declared inside a block (`if (typeof window …) {` in `js/tasks/time-tracking.js`) were listed as
  globals that no other script can reach; block-scoped declarations are no longer listed (codemap CODEMAP-9).
- CI: a smoke suite that fails is run once more. Failing twice fails the job; failing then passing is listed as flaky
  in the log and the job summary (`scripts/retry-lib.js`, `--no-retry` turns it off). The smoke shards' 30-minute limit
  now covers the tests only (a slow browser install had cancelled passing shards), and the coverage job names the
  failed tests.
- Sync server: `GET /v1/health` reads the replica token after `bearer` in any letter case, as every other route does.
- Tests: the shared-space background sync (every 30 s) read its test switch only when the app started, so a suite that
  turned timers off afterwards could still be synced mid-test; DCOL-01 failed that way on slow CI runners. The switch is
  now read at each tick (DCOL-02).
- Sync server, warm standby with a witness: a write that passed the lease check and then waited (a slow upload) could
  commit after the lease ran out, while the witness had already handed the lease to a promoted standby. Every commit now
  re-checks the lease (`503`, reason `no_lease`).
- Sync server: after a promotion, the app restarted in place could lose the lease it had just taken, because the old
  app's release could reach the witness after the new app's request; the restart no longer releases it.
- Sync server, pair without a witness: a fenced server that was promoted again could reuse the other primary's epoch; it
  now starts above the epoch it was fenced by (`promote` and `standby` alike).
- Desktop: `serde_json` 1.0.157 (RUSTSEC-2026-0649, RUSTSEC-2026-0650).
- Shared spaces: a space joined on the desktop or mobile app is now tied to the hosted organisation's library (it read
  the web page's server setting, which is empty there, so an organisation's removal never reached such members). The
  tie is tried when a space is joined or opened and after a personal sync, no longer every minute, and backs off after
  a server error.
- Sync server: a task date that does not exist (`2026-02-31`, `T25:00`) is refused with `400` on every way in (the
  REST API, the broker, Taskwarrior and `.ics` imports), not only at CalDAV import.
- Sync server cluster: the control node's shared-limits snapshot was rewritten and fsynced every 5 s even when nothing
  changed (its own time was part of the comparison); it is written only on a change now, on the leader and on
  followers alike.
- Witness (HA): its state file is fsynced together with its folder, so a power cut cannot bring back an older lease
  epoch; wrong tokens count an IPv6 client by its /64.
- Sync server: the built-in web app is served again when its folder sits under a hidden directory (for example
  `~/.local/share/trellis/web`). Dot-files and dot-folders inside the web folder stay hidden, as before.
- The web build no longer depends on directory order: the service worker's file lists are sorted, so builds on different
  file systems or checkouts of the same commit are byte-identical.
- Account export: an item dated after 2107 (or with an invalid date) no longer aborts the ZIP mid-way (dates are clamped
  to the ZIP range); back-pressured writes no longer leak listeners; entries placed past 4 GiB now carry ZIP64 sizes so
  Info-ZIP's unzip extracts an entry following one of exactly 4 GiB - 1; the reader no longer mistakes a file name for
  the ZIP64 locator.
- Admin passkeys: a CBOR text string starting with U+FEFF keeps it (it was dropped).
- CalDAV: impossible dates and times (2026-02-31, 25:00) are refused instead of rolled over, a huge DURATION no longer
  gives an invalid due date, X-TRELLIS-START is checked like DTSTART, and years before 100 keep their value.
- Task sources: Microsoft To Do notes in two-way sync are now stored with remote images and embeds inert, so no
  tracking pixel loads; unchanged notes are never written back, and edits keep the remote's own markup.
- Sync server warm standby: a primary shutting down answers the standby's waiting change-feed request at once; it used to
  wait the request out and take the whole 20-second shutdown grace to stop.
- Sync server cluster: attachment deletes (one file, or an orphan clean-up) now wait for a library move's write pause
  like every other write; one could land after the final copy and be undone on the new node. Drain and node removal
  first place libraries the node holds but hasn't reported yet, so a node can't be removed with a new library on it; an
  unreachable node needs `cluster remove-node ID --force`.
- Windows desktop builds: a `.gitattributes` keeps LF line endings on checkout (the build matches markers and hashes files
  byte for byte); Linux release builds skip `.rpm` while the version is a pre-release.
- Desktop: ported to rand 0.10; zbus stays on 5 (6 removed the blocking API the Evolution calendar uses).
- Shared spaces: a page edited on several devices could stop syncing. A device and the sync server kept pushing it to
  each other because they wrote its block stamps in a different order, and every sync then ran its full eight rounds and
  woke the other devices. The stamps are now always written in one order.
- Live co-editing in shared spaces no longer loses or doubles text under load:
  - typing queued behind one slow message is no longer dropped as stale while that message is still being sent;
  - letters typed while the live connection reconnects are sent once it is back;
  - while the connection is down, typing waits for it (up to a minute) instead of falling back to saving the paragraph, which
    kept only one device's copy of a paragraph typed in on two devices;
  - a device that opens the page mid-session no longer adds another person's words a second time when its saved copy
    already held some of them, and a device giving way to another session no longer re-adds its own words that session
    already holds.
- Sync: a request to the Trellis Sync server whose answer stalls halfway now fails after the 30-second limit; it used to
  wait for ever, holding up every later sync of that space.
- Installed app (PWA): after an update from the old service worker, a cache the old worker writes again after the clean-up
  is removed (2 seconds after the update and on every page load).

### Changed
- Writes to a large library reuse an in-memory copy while `data.json` is unchanged on disk
  (`TRELLIS_SYNC_LIBRARY_CACHE_MB`, default 256, `0` off): a small write to a 45,000-task library takes about 200 ms
  instead of 970 ms.
- Passkeys on the sync server need `TRELLIS_SYNC_PUBLIC_URL` (or the `*_RP_ID` / `*_ORIGIN` settings); without them they
  work only on loopback and other requests answer 409 `passkeys_unconfigured`.
- Task sources: a host name is checked when each call is made rather than refused when saved.
- Desktop: a calendar feed's host needs one approval as a calendar source before its first fetch.
- A standby refuses every write by default.
- New setting `TRELLIS_SYNC_LIVE_MAX_SUBS_TENANT`: each tenant's share of live streams (docs/OPERATIONS.md).
- Translations: the 73 strings added by the latest feature wave (deadline countdowns and the finish-day offer, issue-source
  templates, Taskwarrior uuid prefixes, AI picture restyle and generate, web folder sync, project guest pages, space
  end-to-end encryption, re-joining shared spaces and person pages) are translated into all 29 languages, and
  `app/locales/pending.json` is empty again. These translations are machine-made and have not been reviewed by native
  speakers.
- Translations: the 321 strings that were still English only (agendas and meeting minutes, URL-scheme link providers,
  confirmed writes, end-to-end encryption prompts and sync-server identity) are translated into all 29 languages, so
  `app/locales/pending.json` is empty again. Like the earlier passes these translations are machine-made and have not
  been reviewed by native speakers.
- Start-up: the projects list page, the project header and its list, kanban and table views, the project, area and filter
  dialogs, and the task drawer's body and editors now load just after the first screen (or on first use) instead of at
  start-up, and most of the English text is no longer a start-up script: the page keeps the 484 strings the first screens show
  and downloads the whole English catalogue (js/i18n/i18n-en.js) alongside, running it before the first screen. About 540 KB less start-up code (-13.5 % bundled: 3,111,135 B raw /
  1,009,881 B gzip in 35 requests). Behaviour is unchanged; on a very slow connection a first click into a project or a
  task may briefly show "Loading…". The start-up budgets
  (`app/test/startup-baseline.json`, `scripts/bundle-baseline.json`) follow the code down; docs/build.md "Start-up weight"
  has the coverage measurements.
- Builds ship bundles (every target of `scripts/build-web.js`; `scripts/bundle.js`, docs/build.md): the ~240 start-up
  scripts become about 30 minified, content-hashed chunks (`b/startup-N.<hash>.js`; each file keeps its strictness and its
  global declarations, nothing is renamed), each Lazy group one bundle and every other lazily loaded file a bundle of its
  own, with `b/manifest.json` and a `window.TRELLIS_BUNDLES` map that lazy loading goes through. The web build's start-up
  falls from 242 script requests to 36 and from 4.12 MB to 3.60 MB (1.34 MB to 1.16 MB gzip); the PWA precaches 48 files
  instead of about 250. The service worker lists the bundles (cache revision 6). `--no-bundle` builds the old way for
  debugging. New build target `artifact` (`dist/artifact`): the page kept as the artifact fragment, bundled, about 220
  files instead of about 900. The smoke suites can run against a build (`TRELLIS_APP_DIR`, `run-tests.js --bundled`; new
  CI job "smoke-bundled"). The harness serves the build over HTTP on 127.0.0.1, as a deployment does, so the language
  switches fetch `locales/<code>.json` instead of failing on `file://`; the build-only skip list is empty again, and
  suites that count files or block the CDN look through the bundles and the vendored libraries. The container image's
  web stage also installs `typescript` (the bundler's parser) at the version `package.json` pins, so the image builds again. Four more
  suites assumed a `file://` page: against a served build p-accounts opens the build's own folder for its file:// check,
  wave10-int takes push support away for its no-push check, r10-notes allows the build's own `vendor/mermaid.min.js`, and
  ui-flows ignores the 404 a static host gives the hosted-account probe (`/account/api/info`).
- Developers: the pure library layer (`app/lib/`, 36 modules) is now written as ES modules in `app/src/lib/` with real
  `import` / `export`, and `scripts/esm-lib.js` generates each `app/lib/` file from its source (the same page global,
  declared the same way, and the same `module.exports` in Node; no build step for the app, and file:// still works). The
  sources pass a strict TypeScript check (`app/src/tsconfig.json`, part of `npm run typecheck`); CI fails when a generated
  file is stale (`node scripts/esm-lib.js --check`, tested by `scripts/esm-lib.test.js`). Edit `app/src/lib/<name>.js`, then
  run `node scripts/esm-lib.js` (and `cd server && node scripts/vendor.js ../app` for the vendored ones). The generated
  files carry no comments, so start-up code is about 4 KB lighter.
- Development: `npm run typecheck` now checks every app script (`app/js` and `app/lib`, no `// @ts-check` opt-in), not
  only the files that opted in. Shared declarations in `app/types/globals.d.ts` took the reported errors from about 10,300
  to 905; a per-file ratchet (`app/types/tsc-baseline.json`) keeps any file from getting more, and `node
  scripts/typecheck.js --update` lowers the baseline after a fix. A strict tier (`app/tsconfig.strict.json`, `strict` on)
  holds the store, storage, ids, CRDT, sync channels, delta sync, edit merge, encryption at rest, app lock and sanitizer
  at zero errors, next to the strict check of the `app/src/lib` sources. CI runs them all, plus the ratchet's own tests
  (`scripts/typecheck.test.js`). Types only: no change at run time.
- Start-up: 415 KB less code runs before the first screen (4.43 MB to 4.01 MB, comments excluded) and one script fewer.
  The Settings page, the slip-box views, page bodies, diagrams, saved-search dialogs, the Plane pages and importer, the
  Gantt and Timeline, the Taskwarrior formats, the task and view pages (Habits, Boards, Planned, Countdowns, Recurring,
  Forecast, History, Trash, Progress), the Jira / OpenProject / Azure DevOps / Linear sources, the quick-add words of other
  languages and the two-way calendar sync engine now load on first use or when the browser is idle; each start-up file
  keeps a small stand-in that loads its group, so routes, keys and menus work as before. 303 more English strings used only
  by lazily loaded code moved to `locales/lazy.json`; the string sweep (`scripts/i18n-sweep.js`) now keeps keys that code
  builds at run time or translates by their English value. The start-up budget (`app/test/startup-baseline.json`) was
  lowered with it, to within 2 KB of the measured weight, so it cannot creep back.
- Settings: a redraw of the page on screen replaces only the sections whose content changed and keeps the others as they
  are, so typing in one section survives updates to another (a sync answer, a lazily loaded section); opening another
  Settings page still draws it whole.
- The system share sheet, the installed app's share target and Android "Share to Trellis" now open the capture sheet with
  the shared text (`trellis://share`); nothing is added until you press Add.
- Sync server: behind a proxy without `TRELLIS_SYNC_TRUST_PROXY`, or reached by a LAN name that isn't listed, generated
  links fall back to localhost until `TRELLIS_SYNC_PUBLIC_URL` or `TRELLIS_SYNC_ALLOWED_HOSTS` is set.
- Tidy wave (no behaviour change): private copies of shared helpers now call the shared one across the app, the
  shared library, the server and the tests (for example ten `isObj` copies and nine logger wrappers in the server, the
  `$1` / `$all` DOM helpers in about 40 app files, base64 helpers in the peer-to-peer and shared-space code); dead
  functions and unreachable fallbacks are removed; a few functions that did several jobs are split into named steps
  (`spaceHTML`, the P2P `redraw`, `obsidian()` import, POST /v1/capture, `chartHTML`, the file index). 36 smoke suites
  start the sync server through one helper (`app/test/sync-server-lib.js`) and 16 open a device through
  `device-lib.js`. Start-up code is 8.5 KB smaller and duplicate functions fell from 187 to 151; both baselines are
  lowered.
- HA: a primary asks the witness for its lease at start-up without waiting for its peer check (a dead peer delayed
  writes by 5 s).
- Microsoft Planner sync sends fewer and parallel requests: the first reads together, names and notes together, task
  details through a rolling pool of 8, and a note edit is one request when the item's details ETag is known. The task
  and its note are written in parallel, so a failed task update no longer stops the note write.
- Accessibility: list names follow their translated headings everywhere (My Day and time-tracking suggestions, review
  candidates, Upcoming, project sections, References, Without dates), and list positions are numbered by one rule.
- Development: `scripts/run-tests.js --cross-browser` runs the cross-browser list, `scripts/sbom.js --all` writes all
  three SBOMs in one run, `scripts/fuzz/run.js --browser-only` runs the browser targets; the test browser export is
  `browserType`.
- Cluster: a circuit breaker on the nodes' calls to the control node (`TRELLIS_CLUSTER_CONTROL_BREAKER_MS`, default 5 s):
  while the control node is down a sign-in decides on the node at once instead of waiting up to three 2 s time-outs.
- The app starts with about 60 KB less code: the Google Drive and WebDAV sync transports load on the first sync with
  either provider, the signed sync channels of direct sync and shared spaces load with that feature, and about 600
  interface strings of screens that already load on first use moved out of the start-up English catalogue (they stay
  translated in every language). The whiteboard's canvas core is split into geometry, drawing, inspector and input
  files that load together as before. No change in behaviour.
- Accessibility: task lists now carry their list semantics in the markup they are drawn with (`role="list"` and its
  name, and on each row `role="listitem"`, `aria-level`, `aria-posinset` and `aria-setsize`), instead of having them
  patched on by a MutationObserver after every render. Screen readers get the same lists, from the first render on
  (before, they appeared only once the accessibility helpers had loaded), and windowed rows in long lists carry them
  before and after they load (new smoke: `app/test/list-markup.smoke.js`). New: [docs/ACCESSIBILITY-CONFORMANCE.md](docs/ACCESSIBILITY-CONFORMANCE.md), a WCAG 2.2 AA
  self-assessment, criterion by criterion, pending a manual screen-reader pass and an outside audit.
- The server image is hardened: `FROM scratch` with only node and its C/C++ runtime (no shell), the base pinned by digest
  (`NODE_IMAGE` build argument for mirrors), UID 1000, an `ENTRYPOINT`, a Node health check on `/ready` that counts a
  standby as healthy. Compose runs it read-only with no capabilities, `no-new-privileges`, limits and an init.
  **Upgrade note:** a Compose `command:` override is now passed to the server as arguments (drop a leading
  `node src/server.js`); `docker exec … sh` no longer works (docs/OPERATIONS.md "Docker hardening").
- The image's health check asks `/ready` instead of `/health`, and a stop drains for up to 20 s instead of 5.
- Sync server: libuv's thread pool defaults to 16 threads (`UV_THREADPOOL_SIZE`; was Node's 4), which cut the p99 of a
  delta pull under load from 1.4 s to tens of milliseconds in the benchmarks; one shared keep-alive timer for all event
  streams instead of one per stream; `TRELLIS_SYNC_EVENTS_MAX` sets the open event streams per process (default 1000, as
  before); `_secrets.json` changes go to an append-only journal once a server holds 5000 secrets or more
  (`TRELLIS_SYNC_SECRETS_JOURNAL_MIN`); a data directory from an earlier version reads unchanged.

### CI, tooling and deployment fixes
- The tests of the tooling scripts (bundle, coverage, mutation, property harness, retry, version, visual, CI policy)
  run as a `tools` tier of `scripts/test-all.js` and in CI's `build` job; before, nothing ran them.
- New `scripts/ci-policy.test.js` checks the workflows: actions pinned by commit SHA, `persist-credentials: false`,
  release and publish jobs behind the `release` environment, attestations that fail closed, cosign 3.1.6 or later,
  Dependabot's cooldown, service images pinned by digest, every tooling test in a tier, no tracked symlink or ignored
  file.
- Skipped unit checks are visible: they print `SKIP <id>: <reason>` and the test runner lists them after its summary.
  `TRELLIS_NO_SKIP=1` turns a skip into a failure; CI sets it in the `app-unit` and `server` jobs and fills
  `app/vendor` first. `shell.smoke.js` and `final.smoke.js` now assert their results instead of only printing them.
- The `ha-lease` mutation preset selects its code by `mutate:begin` / `mutate:end` markers in `server/src/ha.js`
  instead of line numbers that drifted; `scripts/mutate.js --region` and a test refuse a missing or broken marker.
  The nightly model check runs with `SMC_MAX_STATES=800000` so its largest bound completes.
- `mobile/scripts/setup-native.js` stops with an error when one of its patches to the generated Android or iOS project
  no longer matches, instead of silently leaving the file unchanged.
- Releases: the build-provenance attestation step fails the release when it fails (it was allowed to fail). Signing
  and publishing jobs (desktop, Android, iOS, checksums, the container publish) run in the `release` GitHub
  environment, so they can require approval and keep the signing secrets out of other jobs (docs/RELEASING.md). The
  container signature uses cosign v3.1.6.
- `scripts/version.js --check` also checks the Helm chart's `appVersion`; the start-up weight budget in
  `app/test/perf-budget.json` is tied to `startup-baseline.json` by a test and its stale numbers are corrected.
- `server/Caddyfile` sets `flush_interval -1` like the other proxy configurations, so live updates are not buffered; a
  test keeps the four Caddy configurations' shared directives the same.
- `server/node_modules` (a symlink) and four generated Tauri schema files are no longer tracked.
- Desktop: a settings file that cannot be saved now reports the error to the caller (regenerating the local API token
  keeps the old token if the new one cannot be saved). A missing settings file still means defaults; a damaged one is
  kept aside as `<name>.damaged-<time>.json` and reported instead of being silently replaced by defaults.
- Desktop calendar on macOS: the Trellis event marker must be followed by a boundary, as on Linux, so a similar marker
  in someone else's event is not taken for ours. The Rust and JavaScript tests share one set of test cases
  (`app/test/fixtures/native-contract/calendar-marker.json`).
- CI's RabbitMQ and Kafka service images are pinned by digest.
- Dependabot waits 7 days before proposing a new release (cooldown) and also updates the Terraform providers.
- Helm chart: the example Ingress no longer assumes ingress-nginx, which is no longer maintained upstream. It has no
  class (the cluster default) and no annotations unless set, and `values.yaml` lists what any controller must provide.
  An optional Gateway API HTTPRoute (`gateway.enabled`, `parentRefs`, `hostnames`, `timeouts`) attaches to an existing
  Gateway. The chart needs Kubernetes 1.33 or later (1.35+ recommended); the rendered manifests, schema tests and
  Terraform version checks follow. The Terraform module's default ingress class is the Traefik controller it can
  install.
### App reliability and safety fixes
- A failed save is reported (a `save:failed` event; the storage banner listens to it) instead of being swallowed: when
  leaving a workspace a failed save no longer reloads the page, flushing the open pages carries on past a failed one, and
  the device meta, journal, sync file clean-up, sync key import, change log, backups and space key upkeep all report.
  Automatic backups that keep failing, and a space key renewal that keeps failing, now show a warning in Settings.
- The browser builds' unused second sync path in `platform.js` is removed; sync runs through the one sync engine.
- AI: the sandbox / lock check and secret redaction now run inside image generation, speech to text and the model
  sampler used by the copilot and the suggestions, so no caller can skip them; an attachment is fetched for speech to
  text only from this page's own origin (or a data: / blob: address).
- Security checks that rely on another module now refuse when that module is missing: links without the link check,
  record writes without the record cleaner, and device pairing without the server-pin check.
- The Docs sidebar group redraws when its content changes at the same length.
- An API key or secret typed into the AI key field or the apps' secret fields is redacted from logs and messages from
  then on.
- The cover photo credit link and a Files property link go through the link allow-list.
- The Settings page, the Taskwarrior settings and the home chart widgets write only the keys of their own controls.
- Test hooks keep recorded AI prompts, exported files and sent notices for the last 20 entries only.
- Worklog upload to issue trackers is off in the sample-data sandbox.
### Server, MCP and project features
- Stored integration credentials are sealed at rest with the IMAP watcher's sealing (AES-256-GCM under
  `DATA_DIR/_imap.key`, the library as additional data): Nextcloud and CalDAV passwords (`dav-accounts.json`), Microsoft
  365 and Google Workspace tokens (`workspace.json`), task-source tokens (`integrations.json`), the Nextcloud Talk secret
  and Matrix token (`chat-notify.json`), the OmniProject secrets (`omniproject.json`) and webhook and Slack signing
  secrets (`w10i.json`). Field names are unchanged; the value becomes `{v, iv, tag, data}`. A primary seals the plain
  values an older server left once, on start, with the durable writer, which replaces the plain copy. A value that does
  not open (the key file lost or replaced) fails with `sealed_unreadable` instead of being read as empty. Sealing protects
  copies of the state files, not a host whose attacker can also read the key; a full backup includes the key
  (docs/OPERATIONS.md "Sealed integration credentials"). Going back to an older server needs those integrations to be
  connected again.
- MCP: named secrets per library with scopes (`read`, `capture`, `write`; read only by default), an optional project
  limit and an optional expiry, made with `POST /v1/mcp-keys` (listed with `GET`, revoked with `DELETE
  /v1/mcp-keys/<id>`) and sent as `Authorization: Bearer` to the fixed `/mcp`. Scopes are enforced per tool on the
  server, and `tools/list` shows only the tools a secret may call. Every `tools/call` writes an `mcp.call` audit record
  (secret name and id, tool, SHA-256 of the arguments, result size, outcome; never the argument text). JSON-RPC batches
  are refused when the request names protocol 2025-06-18 or later. The `/mcp/<secret>` address from `POST /v1/mcp-url`
  keeps working with every scope; it is now the legacy form, because the secret travels in the URL. A named secret works
  in the path only when made with `pathForm: true`. Throttling of failed secrets, the Origin check and the refusal to
  serve encrypted libraries run in the same order for both forms.
- MCP tools: `trellis_list_tasks` (a view or status, a project, a date range on due or start, text, `limit` and a
  `cursor`, concise or detailed records), `trellis_get_task` and `trellis_list_projects`. Every tool declares an
  `outputSchema`, and task records carry an `origin` (capture, email, webhook, form, imap, gmail, `source:<system>`)
  so a client can tell text that came from outside the library. The existing tools keep their names and arguments.
- Node.js 24 is the minimum (`engines` `>=24` for the root and the server, `.nvmrc`). The server image takes Node 24.24.0
  from `node:24-alpine` pinned by digest (`sha256:0b019592…`). CI runs the server suite on Node 24 and 26; the other jobs
  run on 24.
- `/.well-known/security.txt` (RFC 9116) on every sync server: Contact is the repository's private advisory form,
  Policy is SECURITY.md, Expires is one year out. `TRELLIS_SYNC_SECURITY_CONTACT` sets an operator's own https: or
  mailto: contact, or `off`. SECURITY.md has a disclosure policy (embargo, credit, advisories).
- Repository files: `AGENTS.md` (rules for coding agents), `skills/trellis/SKILL.md` (the CLI and the MCP tools), an
  `.mcpb` bundle manifest for the local MCP helper with a pack script (`server/mcpb/`; read-only unless the user allows
  changes, the token kept as a sensitive setting), `publiccode.yml`, `.github/CODEOWNERS` (the workflows, cryptography,
  merge, sign-in and file-write paths), `.editorconfig` and `.nvmrc`. Tests: `scripts/repo-meta.test.js`,
  `server/test/mcpb.test.js`.

### Page security, storage and AI features
- The page's Content Security Policy now has `base-uri 'none'` (nothing uses `<base>`), in the page, the built web
  outputs, the desktop shell and the sync server's header. The server's `object-src` no longer allows `data:`, matching the
  page. `object-src https:` stays (PDFs by web address) and `script-src blob:` stays (plug-in frames run their code as blob
  scripts); see docs/SECURITY-MODEL.md "Page security, storage and AI".
- Several open tabs of the web app: one tab at a time holds the writer role (Web Locks) and runs automatic sync; the others
  wait and take over when it closes. After a save, a tab sends the ids of the changed records (never their content) on a
  BroadcastChannel, and other tabs reload those records from storage, so a change in one tab shows in the others and is not
  overwritten by them. Browsers without Web Locks keep the old behaviour. Loaded after start-up (`js/core/tab-writer.js`).
- IndexedDB writes that record sync state (the change log and device meta) use `durability: "strict"`.
- Releases carry a web app file manifest (`trellis-web-<tag>-manifest.json`): the SHA-256 of every file of the PWA build,
  sorted, covered by SHA256SUMS and the build attestation. `node scripts/web-manifest.js write <dir>` makes one and
  `node scripts/web-manifest.js verify <manifest> <url>` compares a running server's files with it.
- The sync server sends `Integrity-Policy-Report-Only: blocked-destinations=(script)` with the web app's pages.
- AI: when the context sent to a model holds outside content (an imported or sent-in record, a shared space's record, an
  attached file or attachment), the context goes as one JSON value between fixed marker lines, apart from the request; the
  changes the answer leads to (writer Replace / Insert, action items, Add to page) go to the review list first, and a notice
  says so. Tasks made or changed by AI record the provider, model and time in their activity. Remote images in AI answers
  stay held.

### Sync, search and dictation features
- Sync repairs parent cycles. When two devices move records under each other at the same time (task A under B on one
  device, B under A on the other), every snapshot merge now breaks the cycle at the member whose parent change is newest.
  The same code runs on the app and the server, and both pick the same record. The repaired ids are in the merge stats
  (`cycleIds`). See app/CONTRACT.md "Parent cycles".
- A device that has not synced for more than 90 days (the tombstone lifetime) no longer brings back records that were
  deleted elsewhere while it was away. Such records come out in the Trash, where they can be restored, instead of live
  again. Records the device changed while away stay live. Snapshots now carry the device's last sync time (`syncedAt`),
  and the merge stats list the affected ids (`staleIds`). See app/CONTRACT.md "Devices away longer than the tombstone TTL".
- Search ranks matching notes and pages by relevance (BM25, with title words weighted three times body words). Filters
  still decide what matches, and equal scores keep the previous order (title matches first, then newest). The ranking
  module loads on the first search, so the start-up code does not grow.
- Dictation names where speech is recognised: the in-app speech model, on-device recognition by the browser, or the
  browser's speech service. It prefers on-device recognition where the browser offers it (`processLocally`,
  `SpeechRecognition.available`), and installs a missing language pack on request (`SpeechRecognition.install`). In an
  end-to-end encrypted space dictation uses on-device recognition or the in-app model, and the browser's speech service
  only after the user allows it on that device.

### Fixes to the new features
- Dictation: when the open workspace's space cannot be looked up, it now counts as an encrypted space, so dictation does
  not fall back to the browser's speech service without the device setting that allows it. Test: DI-07.
- Only the writer tab syncs automatically. The web page's own automatic triggers (the 5-minute check, the sync when the
  page comes back into view and the sync 30 seconds after an edit) and the apps' sync driver (start, interval, edits,
  background sync) did not ask which tab is the writer, so a second tab still ran automatic syncs. The Sync now button
  still works in any tab. Test: app/test/sync-writer-tab.test.js.
- A failed automatic backup is counted once. When several triggers (returning to the page, the periodic check, a
  sweep) waited for the same backup run, each of them counted its failure, so Settings could say that backups keep
  failing after a single failed run. Test: app/test/save-errors.smoke.js SE-06.
- MCP `trellis_capture` with a capture-only or project-limited secret keeps the text as the title and the task in the
  Inbox, as a capture-only API token does on `POST /v1/capture`. Before, the text was read as quick add, so `+Name` could
  file the task into a project outside the secret's limit or create a new project. Test: server/test/mcp-keys.test.js
  MK-03.

## [2.0.0-beta.1] - unreleased

First public beta of Trellis 2. It merges the long-running `feat/sync-and-native` branch (966 commits since the 2.0 web app on
`main`); see pull request #1 for the full description and the per-round `Tested:` commits for test results.

### Added

**Sync and collaboration**
- Self-hosted Trellis Sync Server (`server/`, Node.js built-ins only): snapshot and delta sync with CRDT merge, end-to-end
  encryption, REST API, capture webhook, attachments, calendar feed, CalDAV tasks, e-mail reminders and digests, an MCP
  connector, an OmniProject broker binding, and the web app served at `/`.
- Shared spaces with roles, a signed roster, end-to-end encrypted spaces, live presence and character-level co-editing;
  per-member overlays and restricted projects (filtered on every read path, sync and live channel).
- Per-device sign-in and remote removal (Settings → Sync → Devices): per-device credentials, approval by PIN, passkey or
  recovery words, erase on removal, device notices; the library token becomes a setup key (`trellis setup-key rotate`).
- Recovery-phrase sign-in for new web devices (off by default, revocable, follows a changed phrase).
- Optional peer-to-peer sync between your own devices (WebRTC) and desktop LAN sync (mDNS), both off by default.

**Native shells and the installed web app**
- Tauri desktop app (Windows, macOS, Linux) and Capacitor mobile app (Android, iOS/iPadOS): native notifications, capture
  endpoint, local REST API, folder sync; Android quick-settings capture tile and launcher shortcuts.
- Installed web app (PWA): share target, file handlers, shortcuts (Quick entry with autofill), notification actions,
  background sync, widgets, floating timer, notes and sticky notes.
- `trellis` command-line client and terminal UI with bash/zsh/fish completion.

**Features**
- Block editor and pages, edgeless whiteboard, an object model with files as objects, database views with a filter builder,
  document export (ODF, DOCX, XLSX, PDF).
- Behaviour-parity waves for 14 reference tools (clean-room: behaviour only, no code copied). Round 11 audit
  (`docs/benchmarks/SCORECARD.md`): from 92.5% (Things 3) to 100% (Plane) coverage.
- Importers and integrations: Google Tasks two-way sync, Google Calendar two-way sync with your own client ID, Slack
  reminders and capture through the sync server, GitHub / GitLab / Microsoft 365 task sources.
- "Choose how Trellis works": per-user settings screen, presets modelled on other tools, a portable settings file.
- Offline voice transcription with a whisper.cpp WebAssembly engine and a model you host; audio stays on the device.
- 30 interface languages and an app lock.

**Release engineering**
- One version for every deliverable: `node scripts/version.js set <version>` / `--check` (package files, lockfiles, Tauri,
  Cargo, Android versionName/versionCode, iOS marketing version and build number, the sync server's `/health`).
- Software bill of materials: `node scripts/sbom.js` writes `dist/sbom.cdx.json` (CycloneDX 1.5); each release carries it.
- Releases carry `SHA256SUMS` and build-provenance attestations; optional Windows code signing next to the existing macOS,
  iOS and Android signing (`docs/RELEASING.md`).
- Dependabot for npm, Cargo, GitHub Actions and the server's Docker base image.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, issue and pull request templates, `docs/OPERATIONS.md` (running the sync server).
- Test tooling: a seeded fuzzer for every parser, importer and server input (`node scripts/fuzz/run.js`, 85 regression
  fixtures, a 17-second CI mode), an axe-core accessibility audit (WCAG 2.2 AA, every page in light and dark at desktop
  and phone width), upgrade fixtures from four older versions and the first sync server, a backup and restore drill and
  interrupted-sync tests.
- `trellis-sync-server backup | verify | restore`: a consistent backup while serving, checksums, and a restore that
  refuses to run under a live server.
- Settings → About → Copy diagnostic report: shown for review first, never sent; task text, names, addresses and secrets
  are removed.

### Changed
- Files grouped into feature folders with a generated code map (`docs/CODEMAP.md`); grab-bag files split.
- All 179 function overrides replaced by named extension points (`Hooks`, `Pipes`, `Layers`, registries, `RenderPass`),
  with order pins proving the order is unchanged; architecture, duplicate and comment-coverage ratchets.
- Optional features load lazily and can be switched off under Features (AI, plug-ins, two-way calendar sync, time
  tracking and others); start-up is about 240 scripts and 4.4 MB of code.
- The sync server now reports the same version as the apps (it reported 1.0.0).
- The in-app update check orders pre-releases before their release (2.0.0-beta.1 < 2.0.0).
- CI and release workflows: actions pinned by commit SHA, least-privilege permissions, timeouts.
- Accessibility: 3,602 serious or critical axe findings fixed (target size, contrast of user and preset colours, dialog
  names, labels, roles); dialogs, the capture sheet and the drawer trap Tab, close on Esc and return focus; j/k move real
  focus. Gaps are listed in `docs/ACCESSIBILITY.md`.
- Turning phrase sign-in off also removes the devices the recovery words added.
- The 271 strings that were English only are translated into all 29 languages (not yet reviewed by native speakers).

### Security
- Markdown sanitiser, client hardening and redaction filters cannot be removed or reordered once loaded, and fail closed.
- Fixes from red-team rounds R10–R19, the app-lock and Files review, the network features review, desktop LAN sync
  (mdns-sd 0.21.7 after a one-packet crash in 0.13), wave E and the shared-spaces review S11, each with a regression test.
- Nine security design decisions built and documented in `docs/SECURITY-MODEL.md` (lock wording, private push previews,
  ask-once link previews, refresh tokens in the OS keychain, the LAN own-segment rule and others).
- Desktop dependencies: `cookie` 0.18.3 (RUSTSEC-2026-0594) and `url` 2.5.9 (RUSTSEC-2026-0592).
- The server's Docker image now installs the vendored browser libraries at their pinned versions (it installed an older
  DOMPurify that the build refused, then fetched from the CDN).
- Every device-pairing route is rate limited: per IP (IPv6 by /64), per request and per library, with caps on open
  requests, a server-wide ceiling, an escalating lock after wrong codes (1, 5, 15, 60 minutes) that your devices are told
  about, and the same answer whether or not a library exists. Limits are set with `TRELLIS_SYNC_PAIR_*`.
- Server logs scrub every credential and token, and no longer record unlisted page addresses.
- 22 bugs found by fuzzing, among them: a forged copy of a shared-space roster change could suppress the genuine one
  (for example a member removal); deeply nested HTML could freeze the tab; huge repeat intervals hung the app; record ids
  such as `toString` broke sync merging; several quadratic-time regular expressions in quick add and importers.
- DOMPurify 3.5.0 (GHSA-hrxw-jjj6-2g2j; Trellis does not use the affected option).
- Sync server administration at `/admin`: an administrator account with a password and two-step verification (TOTP
  authenticator codes, each used once, with lock-out after wrong codes, and 10 single-use recovery codes), sessions that
  expire (12 hours idle, 7 days at most) and can be signed out, and CSRF protection. Create the first administrator with
  a library's setup key or `trellis-sync-server admin create` on the host.
- Once an administrator has two-step verification, the setup key is only for adding a library's first device: rotating
  it, seeing every device, revoking tokens and reading the audit log need an administrator. Until then the server warns at
  every start.
- Optional single sign-on for administrators with OpenID Connect (PKCE, state, nonce, RS256 / ES256 ID tokens, an
  allowed-subject list), set with `TRELLIS_SYNC_OIDC_*`.
- Passkeys and security keys (WebAuthn) for server administrators, checked by the server itself (origin, RP id,
  single-use challenge, user verification, signature, signature counter). A "require phishing-resistant MFA" policy
  (`TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT`, or a switch on the admin page) refuses TOTP once a passkey exists;
  recovery codes stay a break-glass path that opens only the Account tab and is audited. Single sign-on can require the
  provider's `amr` / `acr` (`TRELLIS_SYNC_OIDC_REQUIRE_AMR`, `TRELLIS_SYNC_OIDC_REQUIRE_ACR`). `trellis-sync-server admin
  passkeys` / `remove-passkey` recover a lost key on the host.
- The audit log is hash-chained across rotated files, records coarse client addresses (/24, /48) and covers sign-ins,
  administration and settings changes; `trellis-sync-server audit verify`, the admin page and `backup verify` find edited,
  deleted or inserted lines.
- Sync encryption keys come from the passphrase through Argon2id (64 MiB, 3 passes; hash-wasm 4.12.0, MIT, pinned with
  SRI). It runs in a worker, so the page doesn't freeze. Existing libraries keep opening, and move to Argon2id the next
  time a device with the passphrase syncs. Where WebAssembly is blocked, new keys use PBKDF2 at 600,000 iterations
  (310,000 before). Update every device first: earlier versions refuse Argon2id data with a clear message and never
  overwrite it. The `trellis` command line reads and writes both.
- New sync and app-lock passphrases need at least 12 characters and are checked against the 10,000 most common
  passwords, your server, device and workspace names and e-mail addresses. A strength meter and "Generate a passphrase"
  help. Existing passphrases still unlock.
- Changing the sync passphrase now completes on every device. Each key has a generation sealed in the data, and devices
  move to the newest one and stop writing under the old key. A server can't roll that back. Devices that follow stay
  signed in. Older keys stay read-only until you choose "Forget old keys".
- Optional encryption at rest: with a passphrase app lock, Settings → App lock can encrypt this device's tasks, projects,
  pages, settings, backups, page history and large attachments (AES-256-GCM; the key is unwrapped by the passphrase through
  PBKDF2-SHA256 with 600,000 iterations). Sync waits while the app is locked. Turning it on or off survives a crash halfway.
  A forgotten passphrase means erasing the device.
- Remembered sync keys, the sync-server token, this device's credential and the delta node key go to the OS keychain in the
  desktop and mobile apps; on the web they stay sealed under the non-extractable device key. Plane pull-request tokens move
  from plain browser storage into the same vault.

### Fixed
- Shared-space sync no longer drops items made during a sync, and deleted items no longer come back.
- Changing the sync passphrase on a delta-sync server rewrites the whole sealed copy.
- Seven places read a script-scope value through `window` and always got undefined (installed-app background sync, the
  CRDT clock floor in encrypted spaces, the file index and others); architecture check ARCH-6 now catches the pattern.
- Google Calendar sign-in from the web app completes after Google's redirect; page links inside callouts, toggles and
  columns render; Settings keeps a choice made just after it opens; practice mode sends no reminders; installed plug-ins
  get their whole API after a reload; Ctrl+Z undoes a block alignment; a file picked while the page loads is kept.
- About 30 flaky tests fixed, six of them real race bugs.
- Sync safety (found by the new tests): an encrypted library now accepts a sync server restored from backup after a
  warning, instead of refusing it as a rollback forever; a device is no longer locked out when the answer to a key
  rotation is lost; entering a new passphrase no longer breaks the other devices; the encrypted relay starts a new epoch
  after a restore.

### Known issues / not verified
- **Native code has never been compiled or run on a device in this project's test environment.** The desktop shell's
  Rust code is checked by CI (`cargo check`, unit tests) only when GitHub Actions runs; the Android and iOS projects,
  the native plug-ins (calendar, speech, share extension, App Intents) and the Android tile were written but not built.
  The installers in this release come from the release workflow and have not been smoke-tested by hand. `docs/native.md`
  has the manual checklist.
- **Integrations were tested only against local fakes**: Google (Calendar, Tasks, Drive, OAuth), Microsoft 365, GitHub,
  GitLab, Slack, Dropbox, AI providers and e-mail delivery. Real accounts may behave differently.
- **Translations are machine-made** and have not been reviewed by native speakers; strings added after wave F are
  English-only in the other languages until the next pass (`app/locales/pending.json`).
- Offline speech was exercised with a synthetic model, not a real Whisper model; the phone recognisers never ran.
- Real mDNS discovery between two machines, Google sign-in in the native shells and mobile LAN sync (not built, P7b)
  are untested or missing.
- The desktop and mobile apps' own self-hosted provider still keeps the library token in the keychain instead of a
  per-device credential (planned in `docs/native.md`).
- Releases are unsigned unless the signing secrets are configured; unsigned builds trigger OS warnings.
- `npm audit` reports a high-severity DOMPurify advisory (GHSA-hrxw-jjj6-2g2j, `SAFE_FOR_TEMPLATES` bypass, fixed in
  3.5.0). Trellis does not use `SAFE_FOR_TEMPLATES`, but the vendored copy should move to 3.5.x before 2.0.0.
- The Capacitor CLI used to build the mobile app (6.x) depends on `tar` versions with path-traversal advisories; it runs
  only on the build machine, and the fix needs Capacitor 8 (`@capacitor/cli` 8.x).
- `cargo audit` lists unmaintained crates in the Tauri / GTK stack (warnings, no fixed versions available).

[Unreleased]: https://github.com/walshd1/trellis/compare/v2.0.0-beta.1...HEAD
[2.0.0-beta.1]: https://github.com/walshd1/trellis/compare/main...v2.0.0-beta.1
