# Microsoft 365 (Entra ID and Microsoft Graph)

Trellis can work with your organisation's Microsoft 365 through your Trellis Sync server. Everything here is optional and
off until you set it up. The individual pieces that already exist keep working as before: the Microsoft To Do, Outlook
flagged mail and Planner task sources (Settings → Integrations), with a token each person signs in for on their own device.

What the organisation-grade connection adds:

| Feature | What it does | Graph permission (delegated) |
| --- | --- | --- |
| Sign-in with Entra ID | Server administrators sign in to `/admin` with their work account (single sign-on). | `openid`, `profile`, `email` |
| Connection held by the server | One person connects once; the server keeps the tokens and refreshes them. Every device benefits, and tokens never reach a browser. | `offline_access`, `User.Read` |
| Outlook calendar | Tasks with a due date appear as events (category "Trellis", shown as free, no Outlook reminder). Moving or renaming the event in Outlook changes the task; changing the task here changes the event. Done or deleted tasks lose their event. | `Calendars.ReadWrite` |
| OneDrive and SharePoint links | Paste a file's address (or use the task menu's **Link a cloud file**); the task gets a link with the file's name. Nothing is copied. | `Files.Read.All` |
| Push for Microsoft To Do | Graph tells the server when a To Do list changes, so the To Do task source updates within seconds instead of on its next poll. | `Tasks.ReadWrite` |
| Teams notifications | The daily digest and reminders are posted to a Teams channel. | none (a webhook address) |

Planner has no Graph change notifications, so the Planner task source keeps polling.

**Planner notes are two-way**, like Microsoft To Do's. A task's notes are its Planner description
(`plannerTaskDetails.description`, read for the tasks Graph says have one, eight at a time). Remote images in them are
held ("Image from <host> (not loaded)") as for every task source, and the held markup is merged back before a write,
so a sync never rewrites an untouched description. Editing the notes here writes the description with the details'
`If-Match` etag; when Planner answers `412` (someone changed the task meanwhile) the source reads the details again and
retries once, then reports the error and tries at the next sync. New tasks made here get their notes once Planner has
made the task. The first sync after this update keeps the notes a task already has here and leaves its Planner
description as it is, so nothing is lost on either side; later edits on either side sync. No new permission: `Tasks.ReadWrite` already covers the details.

## 1. Register the app in Microsoft Entra

1. Open the [Microsoft Entra admin centre](https://entra.microsoft.com) → **Identity → Applications → App registrations →
   New registration**.
2. Name: *Trellis*. **Supported account types:**
   - *Accounts in this organizational directory only* (single tenant) when only your organisation will use this server.
     This is the safer choice.
   - *Accounts in any organizational directory* (multitenant) when people from several organisations use one server. Then
     also set `TRELLIS_SYNC_MS_TENANTS` (and `TRELLIS_SYNC_OIDC_TENANTS` for admin sign-in) to the tenant ids you accept.
3. **Redirect URI:** platform **Web**, `https://<your-server>/oauth/ws/callback`. If you also want admin sign-in, add a
   second Web redirect URI `https://<your-server>/admin/oidc/callback` (Authentication → Add URI).
4. **Certificates & secrets → New client secret.** Copy the *Value* (not the id) at once. Secrets expire (at most two
   years): put the expiry date in your calendar and rotate it before then.
5. **API permissions → Add a permission → Microsoft Graph → Delegated permissions**: `openid`, `profile`, `email`,
   `offline_access`, `User.Read`, and for the features you want `Calendars.ReadWrite`, `Files.Read.All`, `Tasks.ReadWrite`.
6. Note the **Application (client) ID** and the **Directory (tenant) ID** from the Overview page.

## 2. Admin consent

Many organisations stop users from consenting to apps themselves. Then a Global Administrator, Privileged Role
Administrator or Cloud Application Administrator grants consent once for everyone:

- In the app registration: **API permissions → Grant admin consent for <organisation>**, or
- for another organisation using a multitenant registration, send its administrator this address (one line):

  ```
  https://login.microsoftonline.com/<their-tenant-id>/v2.0/adminconsent?client_id=<client-id>&scope=https://graph.microsoft.com/Calendars.ReadWrite https://graph.microsoft.com/Files.Read.All https://graph.microsoft.com/Tasks.ReadWrite https://graph.microsoft.com/User.Read offline_access&redirect_uri=https://<your-server>/oauth/ws/callback
  ```

None of the permissions above is application-level: Trellis only ever acts as the signed-in person, and sees only what
that person can see. Conditional Access policies apply as usual (a policy that needs a compliant device may block the
server's refreshes; exclude the app or use a policy that fits a server-side client).

## 3. Configure the sync server

| Variable | Value |
| --- | --- |
| `TRELLIS_SYNC_MS_CLIENT_ID` | the Application (client) ID |
| `TRELLIS_SYNC_MS_CLIENT_SECRET` | the client secret value |
| `TRELLIS_SYNC_MS_TENANT` | your Directory (tenant) ID for a single-tenant app; `organizations` (the default) for multitenant |
| `TRELLIS_SYNC_MS_TENANTS` | optional, comma-separated tenant ids allowed to connect (checked against the `tid` of the sign-in) |
| `TRELLIS_SYNC_PUBLIC_URL` | the server's public `https://` address (needed for push; Graph must be able to reach it) |
| `TRELLIS_SYNC_MS_AUTHORITY`, `TRELLIS_SYNC_MS_GRAPH_URL` | leave unset (tests point them at a local fake; national clouds could use them) |

Restart the server. Each person then opens **Settings → Integrations → Microsoft 365 and Google Workspace**, ticks the
features they want and presses **Connect Microsoft 365**. The sign-in opens in a new tab and ends on a page saying
"Connected". A To Do task source can use this connection: set its `auth` to `workspace`
(`PATCH /v1/integrations` with `{"sources": [{"type": "mstodo", "auth": "workspace", …}]}`).

## 4. Admin sign-in with Entra ID (optional)

The same app registration works for single sign-on to `/admin` (see server/README.md "Server administration"):

| Variable | Value |
| --- | --- |
| `TRELLIS_SYNC_OIDC_ISSUER` | single tenant: `https://login.microsoftonline.com/<tenant-id>/v2.0`; multitenant: `https://login.microsoftonline.com/organizations/v2.0` |
| `TRELLIS_SYNC_OIDC_CLIENT_ID`, `TRELLIS_SYNC_OIDC_CLIENT_SECRET` | as above |
| `TRELLIS_SYNC_OIDC_TENANTS` | multitenant: the tenant ids whose administrators may sign in |
| `TRELLIS_SYNC_OIDC_ALLOWED` | the administrators' **object ids** (Entra → Users → the user → Object ID). E-mail addresses do not work with Entra, because its `email` claim is not verified. |

How the tenant is checked: for a multitenant issuer Microsoft publishes the issuer as
`https://login.microsoftonline.com/{tenantid}/v2.0`. Trellis accepts that only when it is your configured issuer with its
tenant part replaced, and then every ID token must carry a tenant id (`tid`) and an issuer (`iss`) that is exactly that
address with the token's own `tid` filled in. A token signed for one tenant cannot claim another, and `TRELLIS_SYNC_OIDC_TENANTS`
limits which tenants get in at all. Signature, audience, expiry, nonce and PKCE are checked as for any provider.

## 5. Teams notifications

In Teams, open the channel → **⋯ → Workflows → Post to a channel when a webhook request is received**, finish the steps
and copy the address it shows. (Older "Incoming Webhook" connectors at `*.webhook.office.com` still work while Microsoft
keeps them, but Microsoft is retiring them.) Paste the address in Trellis under **Microsoft Teams and Google Chat**, and
turn on the daily digest, reminders, or both. Trellis posts an Adaptive Card.

The server only accepts Teams addresses (`*.webhook.office.com`, `*.logic.azure.com`, `*.api.powerplatform.com`, https on
port 443), checks the address resolves to a public network on every post, and never shows the address again.

## How it works and what is stored

- The connection uses the authorization code flow with PKCE (S256) and a one-use state, started from the server's own
  `/oauth/ws/begin` page, which binds the sign-in to the browser with a cookie. The server exchanges the code with its
  client secret and keeps the access and refresh tokens in `DATA_DIR/<library>/workspace.json`. They are never returned by
  the API. Connect and disconnect are written to the audit log.
- Outlook calendar: every 5 minutes (or **Sync now**), the server reads changes with a calendar delta query, applies
  Outlook-side moves and renames to linked tasks, then creates, updates or deletes events for tasks changed in Trellis. A
  library with end-to-end encryption cannot be read by the server, so this feature reports that and does nothing.
- Push: one Graph subscription per To Do list (up to 10), each with its own random `clientState`. Graph's validation
  request is answered only while the server is creating a subscription. Notifications with an unknown subscription or a
  wrong `clientState` are refused. Subscriptions last two days and are renewed when less than a day is left.
- Disconnecting deletes the subscriptions and the events Trellis created, and forgets the tokens. To revoke Trellis's
  access completely, remove it under **My Account → Apps** (people) or **Enterprise applications** (administrators).

## Not tested against the real service

The automated tests use a local fake of the Microsoft identity platform and Graph, written from Microsoft's public
documentation. Before relying on it, try one real connection, one calendar round trip and one push (step 11 of
[ACTION-LIST.md](../ACTION-LIST.md)).
