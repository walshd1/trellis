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
   invitations) and a plan (`free` by default). Removing a member, or a member leaving, also removes them from the
   organisation's linked spaces (except a space they own), audited as `org.space-member-remove`: in a plain space their
   member tokens are revoked and they leave the roster like a removal by an admin; in an end-to-end encrypted space their
   tokens are revoked at once, the space is marked as needing a re-key (every member's screen says so) and the first
   owner's or admin's device that opens it signs the removal and rotates the key. Only memberships the server can tie
   to the person's account are found: those made from the account's own library (its device credential, or a join the
   app sends with it), a join made while signed in to the account (its session cookie or bearer session), and an
   invite-link membership the app later ties to the library (`POST /v1/spaces/:id/link` with the member token, sent by
   the app's device once it syncs with this server). A member whose device never signed in or synced here is removed
   by a space admin as before. Tokens keep working whether or not they are tied.
5. **Their data.** "Download my data" gives a ZIP with the account record (no passphrase hash), sessions, devices, the
   library's index entries (labels and dates, no hashes), the library's files and attachments, the spaces they created,
   their organisations and the audit entries about them. The ZIP switches to ZIP64 by itself when it passes 4 GB or
   65,535 files (any current unzip tool reads it), and is written as it streams, so its size costs no memory.
   "Delete my account" switches the library off at once and
   deletes everything after the grace period (`TRELLIS_SYNC_SAAS_DELETE_GRACE_DAYS`, 7 days); they can cancel until then.
   Owners of organisations transfer or delete them first.

The app shows the account screen when the server answers `GET /account/api/info` with `{saas: true}`. Served by this
server (same origin), the session is a `SameSite=Strict` cookie.

**The app on another origin** (your own app host, a desktop or mobile shell): list the app's exact origins in
`TRELLIS_SYNC_SAAS_APP_ORIGINS`, comma-separated, for example
`https://app.example.com,capacitor://localhost,tauri://localhost,http://tauri.localhost`. The app then asks the sync
server set in Settings → Sync (its address) for the account screen. For those origins, and only those:

- the account routes answer CORS with that exact origin and never `Access-Control-Allow-Credentials`;
- signing in (passphrase, passkey, verification link, reset) returns the session token in the body instead of a cookie;
  the app keeps it in `sessionStorage` for that server (it is gone when the tab or app closes, and on sign-out) and sends
  it as `Authorization: Bearer tas_…` together with the usual CSRF header;
- a cookie is ignored for a listed origin, and a bearer token is ignored from any other origin (or none), so no page can
  ride a credential the browser adds by itself.

The setting refuses `*`, `null`, paths and `file:`, `data:`, `javascript:` or `blob:` origins; plain `http://` only on a
loopback host (a desktop shell's own server). **Passkeys** work from a listed origin only when it is `https://` (or
loopback `http://`) and its host is the relying-party id or below it: set `TRELLIS_SYNC_SAAS_RP_ID` to the shared parent
domain (for `sync.example.com` and `app.example.com`, `example.com`). A native shell's own scheme (`capacitor://`,
`tauri://`) is never a WebAuthn origin; there `info` says `passkeys: false`, the passkey buttons are hidden and the
server refuses those ceremonies (`passkeys_origin`), so people sign in with the passphrase. **Links in account mails**
(sign-in, verification, invitations, organisation invitations, reset) open the listed origin the request came from
when it is `http(s)://` (an `Origin` header that matches the list exactly); a native shell's own scheme, a request with
no `Origin` or one not on the list gets the public URL (`TRELLIS_SYNC_PUBLIC_URL`) as before. Billing mails, which no
request of the person triggers, use the origin of the account's last sign-in (kept as `linkOrigin` in `account.json`,
only while it is still listed). The link base is never taken from anything else in the request, so a link cannot point
anywhere that is not on the list. Billing sends people back to the app's own origin when it
is `https://`, otherwise to `TRELLIS_SYNC_BILLING_RETURN_URL`. Without the setting, the native apps and other origins
keep using the device-pairing flow. Tests: p-accounts-cross-origin.test.js, app/test/p-accounts.smoke.js PAS-07.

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
  sign-up, sign-in, reset requests, invitations, publishing a page (`POST /v1/publish`) and creating a webhook (a new
  outgoing hook in `PATCH /v1/hooks`, or `POST /v1/hooks/incoming`) also pass the shared check: limits per address and network, bans,
  disposable and allow / deny e-mail domain lists, back-off after failed sign-ins (reported to it), and with
  `TRELLIS_SYNC_ABUSE_POW` a proof of work the app's account screen solves by itself (publishing and webhooks are
  checked without a proof of work, as API clients can't solve one; a refusal is 429 or, when banned, 403 with
  `Retry-After`). In a cluster set the same variables on the control node, which then decides for all nodes
  ([Cluster](#cluster)). Tests: p-accounts-abuse.test.js, p-abuse-publish.test.js, p-saas-cluster.test.js.

### Cluster

Every node runs with the same `TRELLIS_SYNC_SAAS_SECRET`. New libraries, sessions, link tokens, passkey handles and the
e-mail lookup key are ordinary entries of the node's secret index, so the routing proxy finds the node that holds an
account by its session cookie, the token in a link, a passkey's user handle, the organisation id in the path or the
e-mail address (unknown addresses go to the node the address hashes to, so concurrent sign-ups of one address meet on
one node). New libraries join the control node's map like libraries added by token.

The nodes talk to each other with the node token where an account and what it touches live apart
(`server/src/cluster/peer.js`; nothing new is reachable from outside):

- **Organisations.** An organisation lives on the node of the account that created it; members can live anywhere. A
  request about an organisation (its id in the path, or an invitation token) reaches the organisation's node, which asks
  the caller's node to check the session cookie (and the passphrase for a step-up) and to record the member's role in
  their account. The member's own node asks the organisation's node for the account screen's list, the export, the
  "you own organisations" check before a deletion, and leaving or deleting at a purge. So invitations work for an account
  on any node.
- **Passkeys.** A challenge names the node that issued it (inside its signature); the node that verifies it asks that
  node to spend it, so a challenge works once in the whole cluster, also when the account's library moved in between. If
  the issuing node can't be asked, the sign-in is refused; trying again fetches a new challenge.
- **Limits.** The sign-up, sign-in, reset, step-up, invitation and mail limits are counted on the control node, so a
  client spread over the nodes gets one budget. With `TRELLIS_SYNC_ABUSE=1` set **on the control node too** (with the same
  `TRELLIS_SYNC_ABUSE_*` values as the nodes), the control node's abuse controls decide for every node: limits, sign-in
  pauses, bans (administered on the control node's admin page) and spent proof-of-work answers are cluster-wide. If the
  control node does not answer within 2 s, each node counts on its own (the per-node limits, never none) and logs it once a
  minute, and a circuit breaker then skips the control node for `TRELLIS_CLUSTER_CONTROL_BREAKER_MS` (default 5 s) so
  sign-ins don't wait for the time-out. The leader snapshots the shared counts (`_shared-limits.json`), so a control
  fail-over continues from them.
- **Administration.** The admin page on the control node lists the accounts and subscriptions of every node (each row
  names its node) and sends an account's or organisation's actions (details, deletion, comps) to the node holding it.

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

## Billing

Billing is off unless `TRELLIS_SYNC_BILLING=stripe` is set together with `TRELLIS_SYNC_SAAS=1`. It sells plans through
Stripe Checkout, lets people manage their subscription (card, invoices, plan change, cancellation) in the Stripe
Customer Portal, and learns what happened from signed webhooks. The server talks to Stripe's public REST API with
Node's own `https`; there is no Stripe library to install. Every account starts on the built-in `free` plan.

### Plans

`TRELLIS_SYNC_BILLING_PLANS` names a JSON file; the server refuses to start when it is wrong (unknown keys, a price id
used twice, a paid plan without a price, a limit that is not a whole number ≥ 0):

```json
{
  "plans": {
    "free": { "name": "Free", "limits": { "storageQuotaBytes": 104857600, "maxDataBytes": 5242880, "maxDevices": 3,
              "spacesMax": 1, "spaceMaxMembers": 5, "orgsMax": 1, "seats": 3 } },
    "pro":  { "name": "Pro", "for": "account", "description": "More room and devices",
              "prices": { "month": "price_…", "year": "price_…" },
              "limits": { "storageQuotaBytes": 10737418240, "maxDataBytes": 52428800, "maxDevices": 20, "spacesMax": 20 } },
    "team": { "name": "Team", "for": "org", "prices": { "month": "price_…" }, "limits": { "seats": 100 } }
  }
}
```

- `for` is `account` (bought by a person for their own library, the default) or `org` (bought by an organisation's
  owner; the subscription quantity is the seat count and follows it).
- **Seats are billed as members plus open invitations.** An invitation holds a seat from the moment it is sent (it is
  already refused past the plan's `seats`), so it is billed too; revoking it, or its expiry, frees the seat at the next
  change or the hourly sweep. Accepting one turns the invitation into a member and costs nothing extra.
- `prices` maps `month` and / or `year` to Stripe **price ids** (recurring prices you create in the dashboard). The
  app shows one button per plan and interval.
- `limits` keys a plan leaves out keep the server-wide values. `free` may be omitted (it then uses the server-wide
  values) and never has prices.
- Limits enforced per account library: `storageQuotaBytes` (attachments and history; 507 past it),
  `maxDataBytes` (size of `data.json`; 507), `maxDevices`, `spacesMax` (spaces the library creates),
  `spaceMaxMembers` (members of those spaces), `orgsMax` (organisations the person owns). Per organisation: `seats`.
  A lowered limit refuses growth and never deletes data. Plan changes apply at once on the node that made them and
  within a minute on the others.
- **Members' own libraries.** By default an organisation member's personal library follows that person's own plan and
  an organisation plan raises seats only. An org plan may add `memberLimits` (keys `storageQuotaBytes`, `maxDataBytes`,
  `maxDevices`, `spacesMax`, `spaceMaxMembers`): while the organisation is on that plan, each member's own library gets
  at least those values. Per key the more generous of the person's own plan and every organisation plan they are a member
  of wins (`0` for `maxDataBytes` / `maxDevices` means no limit and wins). `orgsMax` and `seats` are never raised this
  way. Leaving the organisation, or the organisation moving to a plan without them, returns the library to the person's
  own plan (nothing is deleted; growth past a lowered limit is refused).
  ```json
  "team": { "name": "Team", "for": "org", "prices": { "month": "price_…" }, "limits": { "seats": 100 },
            "memberLimits": { "storageQuotaBytes": 5368709120, "maxDevices": 10 } }
  ```

### What the owner does in the Stripe dashboard

1. Create (or open) the Stripe account. Work in **test mode** first: its keys start with `sk_test_` and nothing is
   charged.
2. **Products**: create a product per paid plan and a recurring price for each interval you sell (monthly, yearly).
   Copy each price id (`price_…`) into the plans file. Prices for organisation plans should be per unit (per seat).
3. **Developers → API keys**: create a secret key, or better a *restricted key* with write access to Customers,
   Checkout Sessions, Customer Portal sessions and Subscriptions, and read access to Prices. Put it in
   `TRELLIS_SYNC_BILLING_STRIPE_KEY_FILE` (a file readable only by the server) or `TRELLIS_SYNC_BILLING_STRIPE_KEY`.
4. **Developers → Webhooks → Add endpoint**: URL `https://<your host>/billing/stripe/webhook` (your
   `TRELLIS_SYNC_PUBLIC_URL` plus `/billing/stripe/webhook`). Select the events `checkout.session.completed`,
   `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`,
   `invoice.payment_failed` and `invoice.paid`. Copy the endpoint's signing secret (`whsec_…`) into
   `TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET_FILE` (or `…_SECRET`). While rotating the secret, list both, comma-separated.
5. **Settings → Billing → Customer portal**: turn the portal on; allow updating payment methods, viewing invoices,
   cancelling (at the end of the period is the friendliest) and, if you want, switching between your plans' prices
   (add the same products there). Set your business name, terms and privacy links.
6. **Settings → Payments / Checkout**: your public business details, statement descriptor, and the payment methods you
   accept. Turn on Stripe Tax (or set tax rates) and invoice e-mails / receipts if your law asks for them; the server
   does not compute tax itself. With Stripe Tax set up in the dashboard (origin address, registrations), set
   `TRELLIS_SYNC_BILLING_AUTOMATIC_TAX=1`: Checkout then asks Stripe to calculate tax (`automatic_tax`), collects the
   billing address and tax ids, and saves them on the customer; subscriptions made before the setting are switched to
   automatic tax once, at their next webhook (audited `billing.tax`; a refusal is logged and not retried).
7. Set **retries** for failed payments (Settings → Billing → Subscriptions and e-mails) to fit within the grace period
   (`TRELLIS_SYNC_BILLING_GRACE_DAYS`, default 7), and choose what Stripe does after the last retry (cancel the
   subscription, or mark it unpaid). Either way the server moves the payer to free when the grace period ends.
8. Restart the server with billing on, buy a plan in the app with a test card, and check the admin page's Billing
   tab. Then repeat with the live mode's keys, prices and a separate live webhook endpoint (test events are ignored
   by a server holding a live key and the other way round).

`TRELLIS_SYNC_BILLING_RETURN_URL` sets where Checkout and the portal send people back (default the public URL); the app
recognises `#trellis-billing=done` / `=cancel` there. `TRELLIS_SYNC_BILLING_STRIPE_API` exists for tests (a local fake);
leave it unset in production.

### How it behaves

- **Buying.** Settings → Sync → Account shows the plan, its limits and one button per paid plan and interval; an
  organisation's owner sees the same for each organisation they own. A Stripe customer is made on first checkout
  (metadata `trellis_kind`, `trellis_id`), Checkout opens, and the webhooks set the plan. While a subscription runs,
  "Manage billing" opens the portal instead of a second checkout.
- **The plan in force** is, in order: a comp from an administrator; the subscription's plan while it is `active` or
  `trialing`, or `past_due` / `unpaid` within the grace period; otherwise `free`.
- **Failed payment.** `invoice.payment_failed` starts the grace period and e-mails the payer; a later paid invoice ends
  it. When it runs out, the hourly sweep moves the payer to free and e-mails them. A cancelled subscription
  (`customer.subscription.deleted`) moves them to free at once, with an e-mail.
- **Seats.** An organisation subscription's quantity follows its seats, members plus open invitations (each `org.seats`
  change: a member joins or leaves, an invitation is sent or revoked); failed updates are retried hourly and shown on the
  Billing tab.
- **Deletion.** Requesting account deletion sets the subscription to end with the paid period; the purge, or deleting an
  organisation, cancels it at once. If the deletion request is withdrawn, the server resumes the subscription
  (`cancel_at_period_end=false`, audited `billing.resume`) when it was the deletion that set it to end; a cancellation
  the person chose in the portal stays. Stripe customers and their invoices are never deleted (tax records).
- **Comps.** The admin page's Accounts tab (or `POST /admin/api/billing/accounts/:id/plan {"plan": "pro"}`, `…/orgs/:id/plan`)
  gives a plan without payment; `{"plan": null}` ends it. Each comp is audited as `billing.comp`.
- **Webhook safety.** Each event's `Stripe-Signature` is checked (HMAC-SHA256, constant time, timestamp within
  `TRELLIS_SYNC_BILLING_WEBHOOK_TOLERANCE` seconds); each event id is acted on once (ids kept 7 days); objects of
  customers this server did not make are ignored. A failure to act answers 500 so Stripe sends the event again.
- **Audit and logs.** `billing.checkout`, `billing.portal`, `billing.subscribed`, `billing.payment-failed`,
  `billing.seats`, `billing.cancel`, `billing.resume`, `billing.tax`, `billing.downgrade`, `billing.comp`, and `account.plan` / `org.plan` for every
  change of plan. The keys are never logged.
- **Cluster.** Set the billing variables on every node (not the control process). The routing proxy sends each webhook
  to the node holding its customer (`tbc_<customer>` in the cluster index). The admin page's Billing and Accounts
  tabs (on the control node) merge every node's accounts and subscriptions, and comps and deletions go to the node
  holding the account or organisation.

### Hook points

Billing plugs into the object `createApp` returns as `accounts` (null when hosted mode is off); another provider could
use the same hooks:

| Hook | Signature | Use |
| --- | --- | --- |
| `accounts.limitsFor(subject)` | `({kind: "account" \| "org", id, plan, orgPlans?}) → {storageQuotaBytes, maxDataBytes, maxDevices, spacesMax, spaceMaxMembers, orgsMax, seats}` | the limits in force (server defaults from `quota.js` and the environment, overridden by the provider) |
| `accounts.setLimitsProvider(fn)` | `fn(subject, base) → partial limits \| null` (an account subject carries `orgPlans`, the plans of its organisations) | per plan or per customer overrides; a throwing provider is logged and ignored |
| `accounts.nsLimits(ns)` | `async → limits \| null` (null for libraries that are not accounts) | what quota.js, store.js and spaces.js enforce per library (cached 60 s; cleared by `setPlan` and `setLimitsProvider`) |
| `accounts.setPlan(subject, plan, meta)` | `({kind, id \| ns}, "pro", {by, reason}) → async` | writes `plan`, audits `account.plan` / `org.plan`, emits the same event |
| `accounts.onBeforeDelete(fn)` | `async fn(kind, {id, ns})` | awaited before an account is purged or an organisation deleted |
| `accounts.extend(name, {route, info})` | `route(req, res, {part, M, sess, body, send})` under `/account/api/<name>/…` (session and CSRF checked); `info()` merged into `GET /account/api/info` | app-facing routes of a package |
| `accounts.sendMail(to, subject, text, kind)` | | the hosted service's mailer, with its brand |
| `accounts.seats(orgOrId)` | `async → {used, members, limit}` (used = members + open invitations; limit 0 = none) | seat counts for invoicing |
| `accounts.onEvent(fn)` | `fn(type, data)`, returns an unsubscribe function | `account.created`, `account.delete-requested`, `account.delete-cancelled`, `account.deleted`, `account.plan`, `org.created`, `org.deleted`, `org.plan`, `org.seats`, `org.transferred` |
| `plan` | field on `account.json` and `org.json`, default `"free"` | set through `setPlan`; shown in the app and passed to `limitsFor` |
| `accounts.list()`, `findByEmail(email)`, `loadAccount(ns)`, `nsOfAccount(id)` | | look-ups |

Enforced from `limitsFor`: per account library `maxDevices`, `orgsMax`, `storageQuotaBytes` (quota.js),
`maxDataBytes` (store.js), `spacesMax` and `spaceMaxMembers` (spaces.js); per organisation `seats`. Libraries that are
not hosted accounts (configured tokens) keep the server-wide values.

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
- If you charge: the Stripe steps in [Billing](#billing) done in live mode, terms that state prices, renewal,
  cancellation and refunds, tax registration where you sell, and a support address on invoices.
