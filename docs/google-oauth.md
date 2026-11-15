# Google Drive sync: set up your own OAuth client

The desktop and mobile apps sign in to Google with OAuth 2.0 + PKCE and use the Drive API v3 with the
**`drive.file`** scope: Trellis can only see files and folders it created. Google requires every app to
have its own OAuth client, so you (or whoever builds your copy of Trellis) create one once. It's free.

You'll end up with up to three client IDs: one for **Desktop**, one for **Android**, one for **iOS**.
Create only the ones you need.

> The claude.ai artifact doesn't need any of this: there, Drive sync goes through your claude.ai Drive
> connector.

## 1. Create a Google Cloud project

1. Go to <https://console.cloud.google.com/> and sign in.
2. Project picker (top bar) → **New project** → name it *Trellis* → **Create**, then select it.
3. **APIs & Services → Library** → search **Google Drive API** → **Enable**.

## 2. Configure the OAuth consent screen

1. **APIs & Services → OAuth consent screen** (in newer consoles: **Google Auth Platform → Branding**).
2. User type: **External** (or *Internal* if you use Google Workspace and only your organization will
   sign in) → **Create**.
3. App name *Trellis*, your support email and developer contact email. Save.
4. **Data access / Scopes** → **Add or remove scopes** → tick
   `https://www.googleapis.com/auth/drive.file` (*See, edit, create and delete only the specific Google
   Drive files you use with this app*). This is a non-sensitive scope, so no Google verification is needed.
   - Only if you want the apps to read sync files written by the claude.ai Drive connector, also add
     `https://www.googleapis.com/auth/drive` and turn on *Allow access to all of Drive* in Trellis. That
     scope is restricted: while the app is in *Testing* it works for your test users; publishing it
     publicly requires Google's verification.
5. **Audience / Test users** → add the Google accounts that will sign in. In *Testing* mode refresh tokens
   expire after 7 days; click **Publish app** (no verification needed for `drive.file` alone) to stop that.

## 3. Create the clients

**APIs & Services → Credentials → Create credentials → OAuth client ID** (or **Google Auth Platform →
Clients → Create client**), once per platform:

### Desktop (Windows, macOS, Linux)

- Application type: **Desktop app**. Name: *Trellis desktop*.
- Copy the **Client ID** and the **Client secret**. Google calls the desktop secret non-confidential; it's
  still needed for the token exchange. Trellis signs in through a temporary listener on
  `http://127.0.0.1:<random port>/oauth2redirect`, which desktop clients allow automatically.

### Android

- Application type: **Android**. Package name: **`app.trellis.tasks`**.
- **SHA-1 certificate fingerprint** of the key that signs your APK:
  - Release keystore: `keytool -list -v -keystore trellis.keystore -alias trellis`
  - CI debug builds / local debug: `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`
    (CI debug APKs are signed with the runner's debug key, which changes per run; use a release keystore
    for Google sign-in.)
- After creating it, open the client → **Advanced settings** → turn on **Enable custom URI scheme** and
  save. Trellis redirects to `app.trellis.tasks:/oauth2redirect` (the package name, as Google requires).
- Android clients have no secret.

### iOS / iPadOS

- Application type: **iOS**. Bundle ID: **`app.trellis.tasks`**.
- Trellis redirects to `app.trellis.tasks:/oauth2redirect` (the bundle ID scheme, already registered in
  the app). If you prefer Google's reversed-client-ID scheme
  (`com.googleusercontent.apps.<number>-<id>`), set the repository variable `TRELLIS_GOOGLE_IOS_SCHEME` to it
  so `mobile/scripts/setup-native.js` registers it.
- iOS clients have no secret.

## 4. Give the client ID to Trellis

Either per device, or once at build time.

**Per device (no rebuild):** Trellis → Settings → *App: notifications, sync and capture* → **Sync with:
Google Drive** → paste the client ID for this platform. On desktop also paste the client secret (stored in
the system keychain). Then **Sign in with Google**.

**At build time (everyone using your builds gets it):** set repository **variables** (Settings → Secrets
and variables → Actions → *Variables*; client IDs aren't secret):

| Variable | Used by |
|---|---|
| `TRELLIS_GOOGLE_CLIENT_ID_DESKTOP` | Desktop builds |
| `TRELLIS_GOOGLE_CLIENT_ID_ANDROID` | Android builds |
| `TRELLIS_GOOGLE_CLIENT_ID_IOS` | iOS builds |
| `TRELLIS_GOOGLE_CLIENT_ID` | Fallback for any platform without its own variable |

`scripts/build-web.js` reads these environment variables and bakes them into `window.TRELLIS_BUILD`;
`.github/workflows/release.yml` passes them to each platform's build. Locally: `TRELLIS_GOOGLE_CLIENT_ID_DESKTOP=… node scripts/build-web.js desktop`.
The desktop client secret is never baked in; each user enters it in Settings.

## 5. What Trellis stores in Drive

A folder named **Trellis Sync** in My Drive, with one file per device:
`trellis-sync-<device id>.json`. It's the same layout as the claude.ai Drive connector and the folder /
WebDAV options, so devices using different options can share one folder. Sign out in Settings to forget
the refresh token; revoke access entirely at <https://myaccount.google.com/permissions>.

## Troubleshooting

| Message | Fix |
|---|---|
| `redirect_uri_mismatch` | Desktop: you created a *Web* client instead of *Desktop app*. Android: custom URI scheme not enabled, or package name differs. iOS: bundle ID differs. |
| `invalid_client` / `client_secret is missing` | Desktop: paste the client secret in Settings. |
| `access_denied` | Add your account under *Test users*, or publish the app. |
| Sign-in works but expires after a week | The consent screen is still in *Testing*; publish it. |
| Can't see files written by claude.ai | Turn on *Allow access to all of Drive* (needs the `drive` scope on the consent screen) and sign in again. |
