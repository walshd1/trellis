# Google Workspace

Trellis can work with your organisation's Google Workspace through your Trellis Sync server. Everything here is optional
and off until you set it up. What already exists keeps working as before: two-way Google Calendar sync and Google Tasks
sync on each device ([google-calendar.md](../google-calendar.md), [google-tasks.md](../google-tasks.md)), Google Drive as a
sync destination ([google-oauth.md](../google-oauth.md)), and Gmail capture inside claude.ai.

What the organisation-grade connection adds:

| Feature | What it does | Scope |
| --- | --- | --- |
| Sign in with Google | Server administrators sign in to `/admin` with their Workspace account, optionally limited to your domain. | `openid email profile` |
| Connection held by the server | One person connects once; the server keeps the tokens and refreshes them. | (the above) |
| Google Drive links | Paste a Drive or Docs address (or use the task menu's **Link a cloud file**); the task gets a link. No Picker, nothing copied. | `drive.file` (non-sensitive) |
| Gmail to tasks | Starred mail (or mail with a label you choose) becomes Inbox tasks, one per conversation, with the sender, date and a link back to Gmail. Nothing in Gmail is changed. | `gmail.metadata` (restricted), or `gmail.readonly` (restricted) |
| Calendar push | Google tells the server when your calendar changes; open Trellis apps then run their own calendar sync at once. | `calendar.events.readonly` (sensitive) |
| Drive push | When a linked Drive file is renamed, its task links follow. | `drive.file` |
| Google Chat notifications | The daily digest and reminders are posted to a Chat space. | none (a webhook address) |

All scopes start with `https://www.googleapis.com/auth/` except `openid email profile`.

**About `drive.file`:** it only covers files the app created or was given access to. Without the Google Picker, Google
often will not tell Trellis the name of a file someone else made. Trellis then keeps the link exactly as pasted, named
"Google Drive file" (you can rename it). Wider Drive scopes (`drive.readonly`, `drive.metadata.readonly`) are restricted and
were left out on purpose.

**About Gmail:** `gmail.metadata` reads labels and headers (subject, sender, date) but never the message body; it is the
smallest scope that can turn a starred mail into a task. Set `TRELLIS_SYNC_GOOGLE_GMAIL_SCOPE=readonly` to use
`gmail.readonly` instead (adds the message preview). Both are **restricted** scopes: see "Verification and CASA" below.

## 1. Google Cloud project

1. In the [Google Cloud console](https://console.cloud.google.com/), create or pick a project for Trellis.
2. **APIs & Services → Library**: enable **Google Drive API**, **Gmail API** and **Google Calendar API** (only those you
   need).

## 2. Consent screen (Google Auth Platform)

1. **Branding:** app name *Trellis*, support and developer e-mail addresses, your home page and privacy policy links.
2. **Audience:**
   - **Internal** if only people in your Workspace organisation will connect. Internal apps need no Google verification,
     even for restricted scopes. This is the right choice for most organisations.
   - **External** if people outside your organisation will connect. While the app is in *Testing*, only listed test users
     can connect and their refresh tokens expire after 7 days, so the connection must be renewed weekly.
3. **Data access:** add the scopes from the table above for the features you want.

## 3. OAuth client

**Credentials → Create credentials → OAuth client ID → Web application.**

- **Authorised redirect URIs:** `https://<your-server>/oauth/ws/callback`, and for admin sign-in also
  `https://<your-server>/admin/oidc/callback`.
- If you already use `TRELLIS_SYNC_GOOGLE_CLIENT_ID` for the web page's calendar sync, add these redirect URIs to that same
  client: the server uses one Google client for both.

## 4. Configure the sync server

| Variable | Value |
| --- | --- |
| `TRELLIS_SYNC_GOOGLE_CLIENT_ID`, `TRELLIS_SYNC_GOOGLE_CLIENT_SECRET` | the Web client's id and secret |
| `TRELLIS_SYNC_GOOGLE_HOSTED_DOMAIN` | optional: your Workspace domain (for example `example.org`); accounts from any other domain, and personal Google accounts, cannot connect |
| `TRELLIS_SYNC_GOOGLE_GMAIL_SCOPE` | optional: `readonly` for `gmail.readonly`; default `gmail.metadata` |
| `TRELLIS_SYNC_PUBLIC_URL` | the server's public `https://` address with a valid certificate (needed for push) |
| `TRELLIS_SYNC_GOOGLE_AUTH_URL`, `TRELLIS_SYNC_GOOGLE_API_URL`, `TRELLIS_SYNC_GOOGLE_TOKEN_URL` | leave unset (tests point them at a local fake) |

Restart the server. Each person opens **Settings → Integrations → Microsoft 365 and Google Workspace**, ticks the
features they want and presses **Connect Google Workspace**. If they untick a permission on Google's consent screen, that
feature stays off.

## 5. Admin sign-in with Google (optional)

| Variable | Value |
| --- | --- |
| `TRELLIS_SYNC_OIDC_ISSUER` | `https://accounts.google.com` |
| `TRELLIS_SYNC_OIDC_CLIENT_ID`, `TRELLIS_SYNC_OIDC_CLIENT_SECRET` | the Web client |
| `TRELLIS_SYNC_OIDC_HOSTED_DOMAIN` | your Workspace domain: sent as `hd` (which only narrows Google's account chooser) **and** required in the ID token's `hd` claim (the real check) |
| `TRELLIS_SYNC_OIDC_ALLOWED` | the administrators' e-mail addresses (Google verifies them) or subject ids |

## 6. Workspace admin settings

- **Trust the app:** Admin console → **Security → Access and data control → API controls → Manage third-party app
  access** → add the OAuth client ID and set it to **Trusted**. Organisations that restrict Google API access need this,
  and Gmail's restricted scopes in particular are often blocked until the app is trusted.
- **Domain-wide delegation is not needed.** Trellis acts only as each person who connects, with their own consent. You
  could instead give a service account domain-wide delegation (Admin console → Security → API controls → Domain-wide
  delegation) so a server reads everyone's mail or calendars without asking them, but that is a much stronger grant than
  Trellis needs, and Trellis does not use it.

## 7. Google Chat notifications

In Google Chat, open the space → **Apps & integrations → Webhooks → Add webhook**, name it *Trellis*, and copy the
address. Paste it in Trellis under **Microsoft Teams and Google Chat**, then turn on the daily digest, reminders, or both.
Only `https://chat.googleapis.com/v1/spaces/…` addresses are accepted, the server checks the address on every post, and
the address is never shown again.

## Verification and CASA (restricted scopes)

Gmail's `gmail.metadata` and `gmail.readonly` are **restricted** scopes; `calendar.events.readonly` is **sensitive**.

- **Internal** apps (your own Workspace organisation only): no verification and no security assessment.
- **External** apps in production: Google must verify the app (brand, privacy policy, a video of the consent flow, a
  justification for each scope). For restricted scopes, the server that stores the data must also pass a yearly
  **CASA** (Cloud Application Security Assessment) by an authorised assessor, which costs money and takes weeks. Because
  this server stores Gmail-derived tokens, CASA applies to whoever runs it for other organisations.
- Without verification, an External app stays in *Testing*: up to 100 test users and refresh tokens that expire after 7
  days.

Drive links (`drive.file`) and sign-in (`openid email profile`) need none of this.

## How it works and what is stored

- The connection uses the authorization code flow with PKCE (S256), a one-use state and a browser-binding cookie set by
  the server's own `/oauth/ws/begin` page; `access_type=offline` and `include_granted_scopes=true`. Tokens are kept in
  `DATA_DIR/<library>/workspace.json` and never returned by the API. Connect and disconnect are written to the audit log.
- Gmail: every 5 minutes (or **Import now**) the 25 newest messages with the label are read with `format=metadata`; each
  conversation becomes one task once.
- Push channels: each has a random id and a 256-bit token. A notification must name a live channel and carry its token
  and resource id; message numbers must go up (replays are ignored). Calendar channels last 7 days and Drive file channels
  one day; each is replaced, and the old one stopped, before it ends. Google requires an `https://` address with a valid
  (not self-signed) certificate.
- Disconnecting stops the channels, revokes the token at Google and forgets it.

## Not tested against the real service

The automated tests use a local fake of Google's OAuth and the Drive, Gmail and Calendar APIs, written from Google's public
documentation. Before relying on it, try one real connection, a Drive link, a starred mail and a calendar push (step 11
of [ACTION-LIST.md](../ACTION-LIST.md)).
