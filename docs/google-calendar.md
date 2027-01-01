# Google Calendar two-way sync outside claude.ai

Two-way calendar sync (Settings → Calendar → *Two-way calendar sync*) keeps dated tasks of the projects you pick in step with a
Google calendar: move or rename the event and the task follows; change the task and the event follows; when both changed, the
newest change wins. On claude.ai it runs through your Google Calendar connector. Everywhere else (the plain web page, the
installed web app, the self-hosted web app, the desktop and mobile apps) choose **Calendar: Google Calendar (sign in with
Google)** and sign in with a Google OAuth client of your own. The same sync engine runs either way.

Trellis asks for one scope, `https://www.googleapis.com/auth/calendar.events` (*view and edit events on all your calendars*),
plus `https://www.googleapis.com/auth/tasks` only once you turn on Google Tasks sync (see the end of this page).
It writes with `sendUpdates=none`, so guests are never e-mailed. Tokens stay on the device: in the page's encrypted vault
(browsers) or the system keychain (apps). They never sync.

## 1. Create the OAuth client

Use the Google Cloud project from [google-oauth.md](google-oauth.md) if you already set up Drive sync, or create one the same
way (steps 1 and 2 there), then:

1. **APIs & Services → Library** → **Google Calendar API** → **Enable**.
2. **OAuth consent screen → Data access / Scopes** → add `https://www.googleapis.com/auth/calendar.events`. It is a *sensitive*
   scope: while the app is in *Testing*, add the accounts that will sign in under *Test users* (their sign-ins last 7 days);
   for longer sign-ins publish the app, which for a sensitive scope needs Google's verification unless only your own Workspace
   organisation uses it (user type *Internal*).
3. **Credentials → Create credentials → OAuth client ID**, per platform:

| Where Trellis runs | Application type | Redirect URI to register | Secret |
|---|---|---|---|
| Web page / installed web app / self-hosted web app | **Web application** | The page's own address, exactly as in the address bar without `#…` or `?…` (for example `https://tasks.example.com/` or `https://tasks.example.com/index.html`). One per address you open Trellis from. Add the origin under *Authorized JavaScript origins* too. | Google requires it for the token exchange: keep it on your Trellis Sync server (step 3), never in the page |
| Desktop (Windows, macOS, Linux) | **Desktop app** | none: Trellis listens on `http://127.0.0.1:<random port>/oauth2redirect`, which Desktop clients allow | The desktop client secret from Drive sync (Settings → Sync → Google Drive), kept in the keychain |
| Android | **Android**, package `app.trellis.tasks`, your signing key's SHA-1, *Enable custom URI scheme* on | `app.trellis.tasks:/oauth2redirect` (automatic) | none |
| iPhone / iPad | **iOS**, bundle ID `app.trellis.tasks` | `app.trellis.tasks:/oauth2redirect` (automatic) | none |

The apps use the same client as Google Drive sync; just add the Calendar API and scope to its project.

## 2. Sign in

Settings → Calendar → *Two-way calendar sync* → **Calendar: Google Calendar (sign in with Google)** → paste the client ID (the
apps fall back to the Drive client ID or the one built in) → **Sign in with Google**. Pick the projects that sync, then **Sync
now**. *Calendar ID* empty means your main calendar; another calendar's ID is under its *Settings → Integrate calendar*.

## 3. The web page: let your Trellis Sync server do the token exchange

Google's token endpoint refuses a Web-application client without its secret (`client_secret is missing`), even with PKCE, and
a secret can't be kept in a web page. Your self-hosted Trellis Sync server can hold it and exchange the code for you:

```bash
TRELLIS_SYNC_GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
TRELLIS_SYNC_GOOGLE_CLIENT_SECRET=GOCSPX-…        # from the Web application client
```

Then in Trellis (connected to that server: Settings → Sync → Trellis Sync Server) turn on **Exchange sign-in codes through my
Trellis Sync server** before signing in. The page sends the authorization code and its PKCE verifier (and later the refresh
token) to `POST /v1/oauth/google/token`; the server adds the secret, asks Google, and passes back only the tokens. It keeps no
Google token. Only full sync tokens may use it. `GET /v1/oauth/google` says whether it is set up.

Without a server, use the desktop or mobile app, or a client type Google lets exchange without a secret.

## Troubleshooting

| Message | Fix |
|---|---|
| `redirect_uri_mismatch` | Register this page's exact address (scheme, host, port, path; no `?` or `#`) as a redirect URI of the Web client. |
| `client_secret is missing` | Web page: set the two server variables above and turn on *Exchange sign-in codes through my Trellis Sync server*. Desktop: paste the client secret in Settings → Sync → Google Drive. |
| `access_denied` / *app not verified* | Add your account under *Test users*, or get the app verified. |
| "Google Calendar refused the sign-in" after a week | The consent screen is in *Testing*; sign in again or publish the app. |
| Sign-in works but nothing syncs | Enable the Google Calendar API in the same project, and pick at least one project (or *Tasks without a project*). |

## Google Tasks

Google Tasks two-way sync uses this same sign-in and OAuth client: see [google-tasks.md](google-tasks.md). It adds the scope
`https://www.googleapis.com/auth/tasks` only when you turn it on (Settings → Integrations → *Google Tasks sync* → **Allow
Google Tasks**); a calendar-only sign-in keeps working and is never asked for it otherwise. Every Google sign-in asks with
`include_granted_scopes=true`, so signing in again from the calendar keeps a Tasks permission granted before. The claude.ai
connector path doesn't cover Tasks.

## What is never deleted

- An event that was in the calendar before its task (Turn new events in this calendar into tasks) stays when you complete or
  delete the task.
- An event that belongs to a task Trellis does not know, for example another person's or another workspace's on a shared
  calendar, is left alone. Only the event of a task you deleted for good on this library is cleaned up.
- When three or more events, and more than half of them, are missing at once, or the calendar could not be read for certain,
  your tasks keep their dates and Settings asks: add the events again, or remove the dates.
- Choosing another calendar adds the events there. Those in the old calendar stay; delete them in the calendar app if you
  don't want them.
