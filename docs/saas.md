# Running Trellis Sync as a hosted service

This guide is for operators who run one Trellis Sync server (or a cluster) for many people who sign up themselves.
Hosted mode is **off** unless `TRELLIS_SYNC_SAAS=1`; a self-hosted server with configured tokens is unchanged.

- Routes and variables: [server/README.md "Hosted accounts"](../server/README.md#hosted-accounts) and its
  [environment table](../server/README.md#environment-variables).
- Threat model: [SECURITY-MODEL.md §5f](SECURITY-MODEL.md#5f-hosted-accounts-package-p-accounts).
- Code: `server/src/accounts.js` (accounts, sessions, passkeys, devices, deletion), `account-orgs.js` (organisations),
  `account-gdpr.js` (export, hard delete), `account-util.js` (e-mail parsing, signed tokens, scrypt, ZIP),
  `account-cli.js` (operator commands); the app's screen is `app/js/sync/account.js`.

## What people get

1. **Sign-up** with an e-mail address and a passphrase (10–1024 characters). A verification link arrives by e-mail;
   opening it asks for the passphrase again and creates the account with **one personal library** (a random 256-bit id,
   never derived from the address).
2. **Sign-in** with the passphrase or a passkey (added in the account settings). A forgotten passphrase is reset from an
   e-mailed link; every browser is then signed out.
3. **Devices.** "Sync this device with my account" in Settings → Sync → Account registers a device credential of its own
   on the library; the device then syncs like any other ([Devices](../server/README.md#devices)). With end-to-end
   encryption on, a second device still needs the library key: pair it from the first device (Settings → Sync →
   Devices → Add a device) or type the sync passphrase.
4. **Organisations.** Create one, invite people by e-mail (the link is signed, bound to the address, expires after 7 days
   and works once), roles owner / admin / member, remove members, leave, transfer ownership, delete. Shared spaces a
   member's library created can be linked to the organisation. Each organisation has seats (members plus open
   invitations) and a plan (`free` by default).
5. **Their data.** "Download my data" gives a ZIP with the account record (no passphrase hash), sessions, devices, the
   library's index entries (labels and dates, no hashes), the library's files and attachments, the spaces they created,
   their organisations and the audit entries about them. "Delete my account" switches the library off at once and
   deletes everything after the grace period (`TRELLIS_SYNC_SAAS_DELETE_GRACE_DAYS`, 7 days); they can cancel until then.
   Owners of organisations transfer or delete them first.

The app shows the account screen only when it is served by this server (same origin: the session is a `SameSite=Strict`
cookie) and the server answers `GET /account/api/info` with `{saas: true}`. The native apps and pages on other origins
keep using the device-pairing flow.

## Setting it up

```sh
TRELLIS_SYNC_SAAS=1
TRELLIS_SYNC_PUBLIC_URL=https://sync.example.com      # links in e-mails; required off loopback
TRELLIS_SYNC_SAAS_SECRET=<64 random characters>      # optional on one server, required (the same) on every cluster node
TRELLIS_SYNC_SAAS_NAME="Example Tasks"               # the name in mails and the app
TRELLIS_SYNC_SMTP_HOST=smtp.example.com              # or GOV.UK Notify (TRELLIS_GOV_NOTIFY_*)
TRELLIS_SYNC_SMTP_USER=… TRELLIS_SYNC_SMTP_PASS=… TRELLIS_SYNC_SMTP_FROM="Example Tasks <no-reply@example.com>"
TRELLIS_SYNC_WEB_DIR=/srv/trellis/web                # serve the app from the same origin
```

- **HTTPS is required.** The account routes refuse plain HTTP except on a loopback address. Behind a TLS proxy that sets
  `X-Forwarded-Proto` (Caddy, nginx with `TRELLIS_SYNC_TRUST_PROXY`), nothing else is needed.
- **Mail.** Without SMTP or Notify, sign-up still answers but no mail goes out (a warning is logged). Mail is sent in the
  background so answers take the same time for known and unknown addresses; at most 5 mails per address per hour.
- **The SaaS key** (`TRELLIS_SYNC_SAAS_SECRET`, else `DATA_DIR/_saas.key`, made on first start) signs links, CSRF values
  and passkey challenges. Rotating it voids open links and signs everyone out; device credentials keep working.
- **Passkeys** use the host of `TRELLIS_SYNC_PUBLIC_URL` as relying-party id; set `TRELLIS_SYNC_SAAS_RP_ID` /
  `TRELLIS_SYNC_SAAS_ORIGIN` when the app lives on another host name of the same site.
- **Closing sign-up**: `TRELLIS_SYNC_SAAS_SIGNUP=0` (existing accounts keep working).
- **Limits**: sign-ups (5 per IP per hour), sign-ins (20 per IP and 10 per address per 15 minutes), resets (5 per IP per
  hour), invitations (50 per account per day), organisations per account (5), seats per organisation (unlimited); see the
  environment table. `GET /health` reports `saas: {…}`.
- **Abuse controls**: with `TRELLIS_SYNC_ABUSE=1` (docs/OPERATIONS.md "Hosted service: status page and abuse controls")
  sign-up, sign-in, reset requests and invitations also pass the shared check: limits per address and network, bans,
  disposable and allow / deny e-mail domain lists, back-off after failed sign-ins (reported to it), and with
  `TRELLIS_SYNC_ABUSE_POW` a proof of work the app's account screen solves by itself. Tests: p-accounts-abuse.test.js.

### Cluster

Every node runs with the same `TRELLIS_SYNC_SAAS_SECRET`. New libraries, sessions, link tokens, passkey handles and the
e-mail lookup key are ordinary entries of the node's secret index, so the routing proxy finds the node that holds an
account by its session cookie, the token in a link, a passkey's user handle, the organisation id in the path or the
e-mail address (unknown addresses go to the node the address hashes to, so concurrent sign-ups of one address meet on
one node). New libraries join the control node's map like libraries added by token. Limitations: an organisation lives on
the node of the account that created it, and members on other nodes can't accept its invitations yet; a passkey challenge
is single-use per node.

## Operator commands

Stop the server first (the commands refuse while `DATA_DIR/_server.lock` names a live process). Every change is written
to the audit log with actor `cli`.

```sh
trellis-sync-server account list [--data-dir DIR]
trellis-sync-server account export someone@example.org --out export.zip
trellis-sync-server account delete someone@example.org            # with the grace period; the server deletes it later
trellis-sync-server account delete someone@example.org --now      # at once (a GDPR erasure request you have verified)
trellis-sync-server account delete owner@example.org --force      # also deletes the organisations it owns
trellis-sync-server account cancel-delete someone@example.org
```

While the server runs, the administrator API offers the same (full admin session): `GET /admin/api/accounts`,
`GET /admin/api/accounts/:id`, `POST /admin/api/accounts/:id/delete {"confirm": true}`,
`POST /admin/api/accounts/:id/delete/cancel`.

## Billing hook points

Billing is a separate package; it plugs into the object `createApp` returns as `accounts` (null when hosted mode is off):

| Hook | Signature | Use |
| --- | --- | --- |
| `accounts.limitsFor(subject)` | `({kind: "account" \| "org", id, plan}) → {storageQuotaBytes, maxDataBytes, maxDevices, spacesMax, spaceMaxMembers, orgsMax, seats}` | the limits in force (server defaults from `quota.js` and the environment, overridden by the provider) |
| `accounts.setLimitsProvider(fn)` | `fn(subject, base) → partial limits \| null` | per plan or per customer overrides; a throwing provider is logged and ignored |
| `accounts.seats(orgOrId)` | `async → {used, members, limit}` (used = members + open invitations; limit 0 = none) | seat counts for invoicing |
| `accounts.onEvent(fn)` | `fn(type, data)`, returns an unsubscribe function | `account.created`, `account.delete-requested`, `account.deleted`, `org.created`, `org.deleted`, `org.seats`, `org.transferred` |
| `plan` | field on `account.json` and `org.json`, default `"free"` | set by billing; shown in the app and passed to `limitsFor` |
| `accounts.list()`, `findByEmail(email)`, `loadAccount(ns)`, `nsOfAccount(id)` | | look-ups |

Enforced today from `limitsFor`: devices per account library (`maxDevices`), organisations per account (`orgsMax`) and
seats per organisation (`seats`). Storage, data size and space limits are still the server-wide values of `quota.js`;
per-plan storage enforcement belongs to the billing package.

## Backups and retention

Hard deletion removes the library folder, its secret index entries, attachments, the spaces it created and its
organisation memberships, and records `account.purge` in the audit log. Backups made earlier still hold the data until
they are rotated: state your backup retention in the privacy policy (for example "deleted data leaves backups within 35
days") and restore a backup only together with the audit log of deletions since, then delete those accounts again
(`account delete --now`). The audit log keeps account ids and actions, not content.

## Before you open sign-up (checklist)

- A domain with TLS, `TRELLIS_SYNC_PUBLIC_URL` set, the app served from the same origin.
- A mail provider with SPF, DKIM and DMARC for the sender domain; a monitored reply or abuse address.
- `TRELLIS_SYNC_SAAS_SECRET` stored in your secret manager (the same on every cluster node) and backed up.
- Privacy policy, terms of service, an imprint where your law asks for one, and a cookie notice (one strictly necessary
  session cookie; no tracking).
- Data processing agreements with your hosting and mail providers; a record of processing activities.
- A backup and retention policy (above) and a way to answer data-subject requests (the export and delete commands).
- Rate limits and quotas fitting your hardware; monitoring of `/health` and the logs.
