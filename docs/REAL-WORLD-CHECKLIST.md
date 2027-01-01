# Trellis real-world verification checklist

Every integration and native build in Trellis has so far been tested only against local fakes: fake push services, fake
Graph/Jira/Dropbox APIs, a fake microphone, and no Docker daemon. Rows in `docs/benchmarks/FULL-*.md` say "unverified
against the real service". This checklist is for running those flows on your own accounts and devices and reporting the
results back.

Work top to bottom. Do the **15-minute smoke test** first: if it fails, the rest will be noisy. Tick each box as you go,
then fill in the **results table** at the end and paste it back.

---

## 0. Before you start

### 0.1 Placeholders used below

| Placeholder | Meaning |
|---|---|
| `$SYNC` | Your sync server's public address, e.g. `https://sync.example.com` (no trailing slash) |
| `$TOKEN` | A full server token from `TRELLIS_SYNC_TOKENS` |
| **PWA** | The installed web app. Prefer the copy **served by your sync server** at `$SYNC/` (same origin, so no CORS setup). The GitHub Pages copy works too, but then you must add its origin to `TRELLIS_SYNC_CORS_ORIGINS`. |
| **claude.ai page** | The Trellis artifact opened in claude.ai |
| **Desktop / Android / iOS** | The native builds (section 8) |

Settings categories in the app: **General, Appearance, Quick add, Focus & review, Reminders, Time tracking, Calendar,
Sync, Integrations, AI, Data, Keyboard, About**. Menu paths below start from **Settings** (gear icon). If a path is wrong
or a control is missing, that is a finding in itself: report it.

### 0.2 What to report when something fails

For every failure give:

1. **Test ID** (e.g. `S-07`).
2. **Build**: claude.ai page / PWA (which browser, OS and version, and its URL) / Desktop (Windows / macOS / Linux, and the
   installer type) / Android (device, Android version, release or debug APK) / iOS (device, iOS version, how installed).
3. **Trellis version**: Settings → About. **Server version**: `curl -s $SYNC/health` (the `version` field), plus
   `git rev-parse --short HEAD` in your checkout.
4. **Exact error text**, copied rather than paraphrased: toasts, Settings messages, and the provider's own error page or
   JSON.
5. **Screenshot** of the screen showing the error.
6. **Logs**, where they apply:
   - Server: `docker compose logs --tail=200 trellis-sync`, or the Node console. For request-level detail, restart with
     `TRELLIS_SYNC_LOG_REQUESTS=1` and `TRELLIS_SYNC_LOG_LEVEL=debug`. Logs never contain tokens or task text.
   - PWA / browser: DevTools (F12) → Console and Network tabs. Screenshot the red lines and the failing request's response.
   - App debug log: Settings → About → turn on **Debug log** *before* the test, then **Copy log**. It holds no task
     content.
   - Desktop: start it from a terminal (`/Applications/Trellis.app/Contents/MacOS/Trellis`, the AppImage, or `trellis` on
     Linux) and copy the terminal output.
   - Android: `adb logcat | grep -i -E "trellis|capacitor|chromium"`. iOS: Xcode → Devices → Open Console.

### 0.3 Accounts and keys you will need (collect only the ones for the areas you test)

| For | What | Where to create it |
|---|---|---|
| Server | A VPS or home server with a public domain, ports 80/443 open, Node 24 and/or Docker | Any host. DNS A/AAAA record pointing at it |
| Server token | A random string of 20 or more characters | `openssl rand -base64 32 \| tr -d '=+/'` |
| WebDAV | Nextcloud app password | Nextcloud → Settings → Security → Devices & sessions → **Create new app password**. The address is under Files → Settings (bottom left) → WebDAV |
| Google Drive | OAuth client IDs (Desktop / Android / iOS) | Follow `docs/google-oauth.md` (console.cloud.google.com) |
| Dropbox | App key | <https://www.dropbox.com/developers/apps> → Create app → Scoped access → App folder → Permissions: `files.content.read`, `files.content.write` → Settings → **Redirect URIs** (see P-04) |
| Microsoft (OneDrive, Outlook calendar, To Do, Planner, flagged mail) | Application (client) ID | <https://entra.microsoft.com> → App registrations → New registration → "Accounts in any organizational directory and personal Microsoft accounts" → Authentication → add platform **Single-page application** with the PWA URL as redirect URI. API permissions (delegated): `offline_access User.Read Files.ReadWrite.AppFolder Tasks.ReadWrite Mail.ReadWrite Calendars.ReadWrite` |
| GitHub | Fine-grained or classic PAT with Issues read/write | github.com → Settings → Developer settings → Personal access tokens |
| GitLab | PAT with `api` scope | GitLab → Preferences → Access tokens |
| Gitea | Access token (issue read/write) | Gitea → Settings → Applications |
| Redmine | API key (REST API must be enabled by the admin) | Redmine → My account → API access key → Show |
| Jira Cloud | Account e-mail + API token | <https://id.atlassian.com/manage-profile/security/api-tokens> |
| OpenProject | API key | OpenProject → My account → Access tokens → API |
| Azure DevOps | PAT with Work Items read & write | dev.azure.com → User settings → Personal access tokens |
| Linear | Personal API key | Linear → Settings → Security & access → Personal API keys |
| Trello | API key (and the token the sign-in creates) | <https://trello.com/power-ups/admin> → New Power-Up → API key |
| SMTP | Host, port, user and password of a mail account or relay | Your mail provider (e.g. Fastmail or Gmail app password, Mailgun or Postmark SMTP) |
| Zapier / Make / IFTTT / Slack | Free accounts, and a Slack workspace where you can add Incoming Webhooks | zapier.com, make.com, ifttt.com, api.slack.com/apps |
| AI | Anthropic key, OpenAI (or OpenRouter) key, Gemini key | console.anthropic.com, platform.openai.com, aistudio.google.com |
| Unsplash | Access Key | <https://unsplash.com/developers> → New application |
| claude.ai | Connectors: Google Calendar, Google Drive, Atlassian (Jira), and a custom connector "Trellis Sync" | claude.ai → Settings → Connectors |

Use **throwaway test projects, repos and calendars** wherever you can. Several tests close issues or delete events on the
remote side.

---

## 1. 15-minute smoke test

If you only have a few minutes, run these. They cover the riskiest unverified paths.

- [ ] **SM-1 Server up over HTTPS.** Start the server (Docker + Caddy, S-03, or Node behind your own proxy, S-01). Run
  `curl -s $SYNC/health`.
  *Expect:* `{"ok":true,"service":"trellis-sync","version":…}` over a valid certificate (no `-k` needed).
  *Report:* curl output, plus `docker compose logs caddy trellis-sync`.
- [ ] **SM-2 PWA installs from the server.** Open `$SYNC/` in Chrome on desktop and install it (address-bar install icon).
  *Expect:* the app opens in its own window and still opens with Wi-Fi off.
  *Report:* browser and OS, a screenshot, and DevTools → Application → Service workers status.
- [ ] **SM-3 Two devices sync.** In the PWA: Settings → Sync → *Sync with* **Trellis Sync server** → address `$SYNC`,
  token `$TOKEN` → Sync now. The first sync asks for a sync passphrase (end-to-end encryption by default): set one on the
  computer; on the phone choose "This library already has a sync passphrase" and enter it. Add the task "smoke A" on the computer.
  *Expect:* it appears on the phone within about 5 s (live updates) or after Sync now. Complete it on the phone and it
  shows done on the computer.
  *Report:* the Settings → Sync status line on both devices, and the Settings → Data → *Live updates* line.
- [ ] **SM-4 Encryption round trip.** With the passphrase set in SM-3 (or Settings → Sync → Encryption → passphrase →
  **Turn on encryption** on the computer, then the same passphrase on the phone). Add "smoke B".
  *Expect:* it syncs both ways. `curl -s -H "Authorization: Bearer $TOKEN" $SYNC/v1/data | head -c 200` shows
  `"format":"trellis-sync-enc"` and no task titles.
  *Report:* the error text and which device showed it.
- [ ] **SM-5 Web Push with the PWA closed** (Chrome desktop or Android). Settings → Reminders → *Notifications with
  Trellis closed* → **Turn on for this device**. Add a task with a reminder 3 minutes from now, then close the PWA
  window completely.
  *Expect:* a system notification at about the reminder minute (the scheduler ticks every 60 s), with **Complete** and
  **Snooze 10 min** buttons. Complete marks the task done on the server.
  *Report:* the push section's text, browser and version, and the server log around the reminder time.
- [ ] **SM-6 Desktop native build launches** (one OS is enough). Install the release build or run `npx tauri build`
  (D-01). Press **Ctrl+Shift+Space** (Cmd+Shift+Space on macOS), type "smoke C tomorrow", and press Enter.
  *Expect:* the task lands in the Inbox with tomorrow's date. Closing the window keeps the tray icon.
  *Report:* OS and version, the installer used, and the terminal output.
- [ ] **SM-7 One issue source.** Settings → Integrations → *Issues and Microsoft 365 tasks* → Source **GitHub issues
  assigned to me** → paste a PAT → Add source → **Sync now**. Use a test repo issue assigned to you.
  *Expect:* the issue appears as a task in project "GitHub". Ticking it closes the issue on GitHub (with "Completing the
  task closes it there" on).
  *Report:* the result line text (e.g. "GitHub: 1 new, …") or the error.
- [ ] **SM-8 AI with your own key.** Settings → AI → **Use my own AI provider** → Anthropic → paste key → **Test
  connection**.
  *Expect:* "Working". Then open any task → *Suggest steps* returns steps.
  *Report:* the exact error, e.g. "The AI provider answered with an error (HTTP 4xx)".

---

## 2. Sync server

### S-01 Install with bare Node
- [ ] **S-01**
- **Prereqs:** Node 24 or later (`node --version`), a checkout of the repo.
- **Steps:**
  ```bash
  cd server
  export TRELLIS_SYNC_TOKENS="$(openssl rand -base64 32 | tr -d '=+/')"; echo "$TRELLIS_SYNC_TOKENS"   # save it
  export TRELLIS_SYNC_DATA_DIR=./data TZ=Europe/London     # your time zone
  (cd .. && npm ci && node scripts/build-web.js pwa)        # optional: the web app served at /
  npm test                                                  # server test suite, no network needed
  npm start                                                 # listens on :8787
  curl localhost:8787/health
  curl -H "Authorization: Bearer $TRELLIS_SYNC_TOKENS" localhost:8787/v1/data
  ```
- **Expected:** `npm test` passes. `/health` returns `ok:true`. `/v1/data` returns an empty snapshot (`"format":"trellis-sync"`).
  Starting without any token configured refuses to start.
- **If it fails:** the failing test names or the start-up error, OS, and `node --version`.

### S-02 Docker image build (never built in development)
- [ ] **S-02**
- **Prereqs:** Docker 24 or later with BuildKit.
- **Steps (from the repository root, not `server/`):**
  ```bash
  docker build -f server/Dockerfile -t trellis-sync .
  docker image ls trellis-sync                      # note the size
  docker run -d --name ts -p 8787:8787 -v trellis-data:/data -e TRELLIS_SYNC_TOKENS="$TOKEN" trellis-sync
  sleep 15; docker inspect --format '{{.State.Health.Status}}' ts     # expect: healthy
  docker exec ts id                                 # expect: uid=1000(node)
  docker exec ts ls /app/web | head                 # expect: index.html, sw.js, manifest…
  curl -s localhost:8787/health; curl -sI localhost:8787/ | head -3
  docker exec ts sh -c 'touch /data/x && rm /data/x && echo writable'
  ```
- **Expected:** both stages build. Stage 1 runs `npm install` for sortablejs, marked and dompurify, then
  `build-web.js pwa`. The container reports *healthy*, runs as `node`, serves the web app at `/` (HTTP 200,
  `text/html`), and `/data` is writable.
- **If it fails:** the full build log from the failing step (`docker build --progress=plain …`), your Docker version, and
  the host CPU architecture (`uname -m`). arm64 hosts are especially interesting.

### S-03 Docker Compose + Caddy with automatic HTTPS
- [ ] **S-03**
- **Prereqs:** a domain pointing at the host, ports 80/443 free.
- **Steps:** `cd server && cp .env.example .env`, then set `TRELLIS_SYNC_DOMAIN` and `TRELLIS_SYNC_TOKENS` (and `TZ`).
  Run `docker compose up -d --build`. Wait about a minute, then `docker compose logs caddy | grep -i certificate`.
- **Expected:** Caddy obtains a Let's Encrypt certificate. `curl -s $SYNC/health` works without `-k`. `$SYNC/` shows
  the Trellis app. The response headers include `Strict-Transport-Security`.
- **If it fails:** `docker compose ps` and `docker compose logs --tail=200`, and whether the domain resolves
  (`dig +short your.domain`).

### S-04 Your own reverse proxy (nginx / Traefik / tailscale serve)
- [ ] **S-04**
- **Steps:** proxy `https://sync.example.com` → `http://127.0.0.1:8787`. For nginx, include:
  ```nginx
  client_max_body_size 60m;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_buffering off;            # live updates (/v1/events) are Server-Sent Events
  proxy_read_timeout 1h;
  ```
- **Expected:** the same results as S-03. Live updates (S-09) also work through the proxy.
- **If it fails:** your proxy config (strip secrets), plus `curl -v $SYNC/health`.

### S-05 TRELLIS_SYNC_PUBLIC_URL and TRELLIS_SYNC_TRUST_PROXY
- [ ] **S-05**
- **Steps:**
  1. With **neither** variable set behind the proxy, run
     `curl -s -X POST -H "Authorization: Bearer $TOKEN" $SYNC/v1/calendar-feed`. Note the URL it returns.
  2. Set `TRELLIS_SYNC_TRUST_PROXY=1`, restart, and repeat.
  3. Set `TRELLIS_SYNC_PUBLIC_URL=$SYNC`, restart, and repeat. Each POST rotates the feed URL.
  4. Rate-limit check (optional): with `TRUST_PROXY=1`, send 31 requests with a wrong token from one machine
     (`for i in $(seq 31); do curl -s -o /dev/null -w '%{http_code}\n' -H 'Authorization: Bearer wrong-token-xxxxxxxxxxxx' $SYNC/v1/data; done`),
     then sync from a *different* network (the phone on mobile data).
- **Expected:** step 1 may return an `http://` or internal host URL, which is the reason for the variables. Steps 2 and 3
  return `https://sync.example.com/calendar/….ics`. In step 4 the 31st request gets `429`, but the phone on another network
  still syncs. Without `TRUST_PROXY`, everyone behind the proxy shares one limit.
- **If it fails:** the three URLs returned, and the env vars as set (`docker compose exec trellis-sync env | grep TRELLIS_SYNC_ | grep -v TOKENS`).

### S-06 Tokens: several namespaces and a bad token
- [ ] **S-06**
- **Steps:** set `TRELLIS_SYNC_TOKENS=tokA,tokB` (each 20+ chars), restart. Sync device 1 with tokA and device 2 with
  tokB. Then try a wrong token in Settings → Sync.
- **Expected:** the two libraries stay completely separate. A wrong token gives a clear "refused / unauthorized" message
  in Settings (not a silent failure). Removing tokB from the list makes device 2 fail with 401.
- **If it fails:** the Settings → Sync message text.

### S-07 API tokens with scopes
- [ ] **S-07**
- **Steps:** Settings → Sync → **API tokens** → name "read-only", scope *read*, expiry 7 days → **Create token** →
  copy it (`tapi_…`). Also create "work-only" with *write* limited to one project.
  ```bash
  curl -s -H "Authorization: Bearer $RO" "$SYNC/v1/tasks?limit=2"                                  # 200
  curl -s -X POST -H "Authorization: Bearer $RO" -H "Content-Type: application/json" -d '{"title":"x"}' $SYNC/v1/tasks   # 403
  curl -s -H "Authorization: Bearer $RO" $SYNC/v1/hooks                                            # 403
  curl -s -X POST -H "Authorization: Bearer $WORK" -H "Content-Type: application/json" -d '{"input":"from api token"}' $SYNC/v1/tasks   # 201, lands in that project
  curl -s -H "Authorization: Bearer $WORK" "$SYNC/v1/tasks?all=1" | grep -c '"id"'                 # only that project's tasks
  ```
  Then **revoke** "read-only" in Settings and repeat the first call.
- **Expected:** as commented. After revoking, the call returns `401`. The token list never shows secrets again.
- **If it fails:** each curl's status and body.

### S-08 Two devices syncing (conflicts, deletes, offline)
- [ ] **S-08**
- **Steps:** with devices A and B on the same server:
  1. Edit the same task's title on both while B is in airplane mode, then bring B back online.
  2. Delete a task on A and edit it on B (offline), then reconnect.
  3. Make 20 quick edits on A, then close the app within 2 seconds.
- **Expected:** (1) the newer edit wins on both devices, and nothing is duplicated. (2) The delete wins if it was the
  newer operation, otherwise the edit wins. (3) All 20 edits arrive on B after A reopens. With clocks more than 5 min
  apart, a clock-skew warning appears.
- **If it fails:** which step, screenshots from both devices, and Settings → Sync → sync history (if shown).

### S-09 Live updates (Server-Sent Events)
- [ ] **S-09**
- **Steps:** open Settings → Data → *Live updates* on both devices. Edit a task on A and watch B without touching it.
  Test in each build you have: PWA, desktop, Android, iOS.
- **Expected:** the line says "Connected: changes from your other devices arrive within seconds." and B updates in
  about 1–5 s. If a build says "Live updates aren't available right now…", it should still sync on its schedule.
- **If it fails:** the status line per build. For desktop and mobile also try adding `tauri://localhost`,
  `http://tauri.localhost`, `capacitor://localhost` and `https://localhost` to `TRELLIS_SYNC_CORS_ORIGINS`, and report
  whether that fixed it.

### S-10 Large attachments (blob store)
- [ ] **S-10**
- **Steps:** attach a 3 MB file and a 30 MB file (a PDF or video) to a task on A. Sync. Open the task on B and open both
  files. Then try a 70 MB file.
- **Expected:** the 3 MB file syncs inside the task. The 30 MB file shows "… syncs through your sync server" on A and
  "… is on your sync server. It downloads when you open it." on B, then opens byte-identical (compare checksums if you
  can). The 70 MB file shows "… is larger than your sync server accepts (…); it stays on this device." The proxy must
  allow 60 MB: a `413` from nginx or Caddy instead of the app's message is a finding.
- **If it fails:** the message shown, the file size, and the server or proxy log line.

### S-11 Backup and restore
- [ ] **S-11**
- **Steps:**
  ```bash
  docker run --rm -v trellis-data:/data -v "$PWD":/backup alpine tar czf /backup/trellis-$(date +%F).tgz -C /data .
  docker compose down; docker volume rm server_trellis-data      # the volume name: docker volume ls
  docker volume create server_trellis-data
  docker run --rm -v server_trellis-data:/data -v "$PWD":/backup alpine tar xzf /backup/trellis-$(date +%F).tgz -C /data
  docker run --rm -v server_trellis-data:/data alpine chown -R 1000:1000 /data
  docker compose up -d
  ```
  Also try the in-app route: Settings → Data → **Export backup (JSON)** and **Export everything (ZIP)**, then restore
  either one on a fresh browser profile.
- **Expected:** after the restore, devices sync with no data loss, and calendar, MCP and email-in URLs still work. The
  ZIP restore brings back attachments.
- **If it fails:** the step that failed, and `ls -la` of the volume contents.

### S-12 claude.ai custom connector "Trellis Sync"
- [ ] **S-12**
- **Steps:** `curl -s -X POST -H "Authorization: Bearer $TOKEN" $SYNC/v1/mcp-url` → copy `mcp.url`. Then claude.ai →
  Settings → Connectors → **Add custom connector** → name exactly `Trellis Sync` → paste the URL. Open the Trellis page
  in claude.ai → Settings → Sync → *Trellis Sync server (via claude.ai connector)* → Sync now.
- **Expected:** the page syncs with the same library as your other devices.
- **If it fails:** the connector error in claude.ai, and the Settings → Sync message.

### S-12b Named MCP secret (Bearer)
- [ ] **S-12b**
- **Steps:** `curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"name":"test","scopes":["read"],"expiresInDays":1}' $SYNC/v1/mcp-keys`
  → copy `token`. Add the server to an MCP client that sends headers (for example `claude mcp add --transport http
  trellis $SYNC/mcp --header "Authorization: Bearer <token>"`), list tasks, then ask it to capture a task.
- **Expected:** the list works; the capture is refused (read scope); the admin audit log shows `mcp.call` lines with the
  name `test` and no task text. After `DELETE /v1/mcp-keys/<id>` the client gets `401`.
- **If it fails:** the client's error, and the `mcp.call` audit lines.

---

## 3. Sync providers (each with end-to-end encryption on)

For each provider: set it up on **two** devices. The first sync asks for a sync passphrase (end-to-end encryption by default
for remote providers): set it on the first device and enter the same one on the second ("This library already has a sync
passphrase"), add a task, and sync again. Also try a **wrong passphrase** on a third device or profile, and once "Continue
without end-to-end encryption" (it asks for confirmation; the sync status then shows "Not end-to-end encrypted").

*Expected for every provider:* tasks flow both ways. After encryption is on, the remote file
(`Trellis Sync/trellis-sync-<device>.json`) contains `trellis-sync-enc` and no readable titles. A wrong passphrase shows
"That passphrase didn't open the sync data. Check it and try again. Nothing was changed."

### P-01 Trellis Sync server
- [ ] **P-01** Covered by SM-3 and SM-4. Additionally confirm: with encryption on, `GET /v1/tasks` returns `409`, and
  e-mail reminders stop (the server can't read the data). Turning encryption off (Settings → Sync → Encryption → **Turn
  off encryption**) makes the server readable again.
  *Report:* the Settings message and any `409` or `428` seen in DevTools.

### P-02 WebDAV (Nextcloud)
- [ ] **P-02**
- **Prereqs:** a Nextcloud app password and the WebDAV address (`https://cloud.example.com/remote.php/dav/files/<user>/`).
- **Steps:** Settings → Sync → *Sync with* **WebDAV / Nextcloud** → address, username, app password → Sync now. Test in
  **Desktop** and **Android/iOS** first (native HTTP, no CORS). Then test in the **PWA**.
- **Expected:** native builds sync and create `Trellis Sync/` in Nextcloud Files. The PWA is *expected to fail* unless
  Nextcloud sends CORS headers. Report the exact message it shows, because the message is the thing to verify.
- **If it fails:** the message, the Nextcloud version, and whether you use a subfolder path.

### P-03 Google Drive
- [ ] **P-03**
- **Prereqs:** OAuth clients from `docs/google-oauth.md` (Desktop: client ID and secret; Android: package `app.trellis.tasks`
  plus the SHA-1 of the **release** keystore; iOS: bundle ID). Add your account under *Test users*, or publish the app.
- **Steps:** Desktop/Android/iOS: Settings → Sync → *Sync with* **Google Drive** → paste the client ID (and the secret on
  desktop) → **Sign in with Google** → Sync now. On the claude.ai page, use *Google Drive (claude.ai connector)*.
- **Expected:** the browser or system sheet opens Google consent and returns to Trellis. A "Trellis Sync" folder appears
  in My Drive with one file per device. The claude.ai page and an app can share the same folder only if you turned on
  *Allow access to all of Drive* (full `drive` scope).
- **If it fails:** the Google error code (`redirect_uri_mismatch`, `invalid_client`, `access_denied` …), the platform, and
  the client type you created. Sign-in still working after 7 days is part of the test: note the date of first sign-in.

### P-04 Dropbox
- [ ] **P-04**
- **Prereqs:** a Dropbox app key. Register the **exact address the app runs at** as the redirect URI, e.g.
  `https://sync.example.com/` for the PWA served by the server (Trellis uses the page's origin + path).
- **Steps:** Settings → Sync → *Sync with* **Dropbox** → App key → **Sign in with Dropbox** → allow → Sync now.
  - **Known risk in native builds:** the redirect address there is `tauri://localhost/…`, `http://tauri.localhost/…` or
    `https://localhost/` / `capacitor://localhost`, which Dropbox may refuse. If sign-in fails, use **Or paste an access
    token** (App Console → Settings → *Generated access token*) and report both results.
- **Expected:** files appear in Dropbox → Apps → *(your app)* → Trellis Sync. The token refreshes on its own after
  4 hours: check again the next day.
- **If it fails:** the Dropbox error page text (e.g. "Invalid redirect_uri"), the build, and whether the pasted token worked.

### P-05 OneDrive
- [ ] **P-05**
- **Prereqs:** a Microsoft app registration (section 0.3) with the PWA URL as a *Single-page application* redirect URI.
- **Steps:** Settings → Integrations → **Microsoft account** → Application (client) ID (tenant optional) → **Sign in with
  Microsoft**. Then Settings → Sync → *Sync with* **OneDrive** → Sync now. Try the native builds too (same redirect risk as
  P-04; the fallback is pasting an access token, for example from Graph Explorer).
- **Expected:** files land in OneDrive → Apps → *(your app)* → Trellis Sync. A personal account and a work/school account
  both work.
- **If it fails:** the AADSTS error code and message, the account type, and the build.

### P-06 Folder sync (desktop only)
- [ ] **P-06** Desktop: Settings → Sync → *Sync with* **Folder** → pick a folder inside Dropbox, iCloud Drive or
  OneDrive. Run on two computers.
  *Expected:* both computers converge. Only `trellis-sync-*.json` files are written there.
  *Report:* the OS, the cloud client, and any "permission" message.

---

## 4. Calendar

### C-01 Google Calendar two-way (claude.ai only)
- [ ] **C-01**
- **Prereqs:** the claude.ai **Google Calendar** connector added and allowed for the Trellis page. Use a *test calendar*
  if you turn on event import.
- **Steps:** on the claude.ai page: Settings → Calendar → *Two-way calendar sync* → Calendar **Google Calendar (claude.ai
  connector)** → Calendar ID (empty means the main calendar) → choose *Projects that sync* → **Sync now**. Then:
  1. Give a task a planned date "wednesday 3pm for 45 min" → Sync now.
  2. Move that event to Thursday 10:00 in Google Calendar → Sync now.
  3. Give a task a date-only planned date → Sync now.
  4. Complete or delete the task → Sync now.
- **Expected:** (1) a 15:00–15:45 event. (2) The task's planned time moves to Thursday 10:00. (3) An all-day event.
  (4) The event is removed. The result line looks like "N added to the calendar, N updated there, …".
- **If it fails:** the result or error line (e.g. "This page isn't allowed to use Google Calendar yet…") and screenshots
  of both sides.

### C-02 Outlook / Microsoft 365 calendar (Graph)
- [ ] **C-02**
- **Prereqs:** Microsoft account signed in (P-05 setup).
- **Steps:** PWA, desktop or mobile: Settings → Calendar → *Two-way calendar sync* → Calendar **Outlook / Microsoft 365
  (apps)** → the same four actions as C-01, checking in Outlook on the web.
- **Expected:** the same as C-01. Times are correct in your time zone (check Settings → Appearance → Language and region →
  Time zone).
- **If it fails:** the error line, the account type, and whether event times are shifted (by how many hours).

### C-03 ICS subscriptions (external calendars shown in Trellis)
- [ ] **C-03**
- **Steps:** Settings → Calendar → *Calendar subscriptions (iCal URL)* → paste the secret iCal address of a Google
  calendar (Settings → your calendar → Integrate calendar → **Secret address in iCal format**), an Outlook published ICS,
  and an iCloud public calendar (`webcal://…`). Do this in the PWA (fetched through `$SYNC/v1/fetch-ics`), desktop and
  mobile.
- **Expected:** events appear in Calendar, Today and Upcoming within a few seconds. Recurring events, all-day events and
  exceptions look right. Feeds refresh every 30 min.
- **If it fails:** the message (e.g. "Your Trellis Sync server couldn't fetch the calendar: …"), which provider, and the
  build. Never paste the secret URL into a report.

### C-04 Server calendar feed (Trellis tasks in your calendar app)
- [ ] **C-04**
- **Steps:** `curl -s -X POST -H "Authorization: Bearer $TOKEN" $SYNC/v1/calendar-feed` → copy the `.ics` URL. Subscribe
  to it in Google Calendar (Other calendars → **From URL**), Apple Calendar (File → New Calendar Subscription) and Outlook
  (Add calendar → Subscribe from web).
- **Expected:** a task with a timed start shows as an event lasting its estimate (30 min by default), and a due date shows
  as an all-day event. Only titles are included. Note that Google refreshes subscribed feeds only every few hours.
- **If it fails:** the client's error, and `curl -sI <feed url>` (status and content type).

### C-05 CalDAV from Apple Reminders / Calendar (macOS, iOS) and Thunderbird
- [ ] **C-05**
- **Steps:**
  - **macOS:** System Settings → Internet Accounts → Add Other Account → **CalDAV account** → Account type *Manual*,
    any user name, password `$TOKEN`, server address `sync.example.com`.
  - **iOS:** Settings → Calendar (or Apps → Calendar) → Accounts → Add Account → Other → **Add CalDAV Account**, with the
    same values.
  - **Thunderbird:** Calendar → New Calendar → *On the Network* → user name anything, location `$SYNC/dav/` → password
    `$TOKEN` → choose the task lists.
  - **Android (optional):** DAVx5 + Tasks.org with the same values.
  Then: create a reminder in Apple Reminders with a due date and alarm, complete a Trellis task from Thunderbird, and add a
  repeating task in Trellis.
- **Expected:** one list per active project plus "Trellis" (no project). Changes appear on the other side after a refresh
  (Trellis syncs, then the client refreshes). Completing a repeating task creates the next occurrence. Events (VEVENT) are
  refused, because this is tasks only.
- **If it fails:** the client and its version, the account error text, and the server log with `TRELLIS_SYNC_LOG_REQUESTS=1`.

---

## 5. Issue and task sources

**Where:** Settings → Integrations → *Issues and Microsoft 365 tasks* → **Source** → fill in → **Add source** → **Sync
now**. Tick *Completing the task closes it there* for write-back. Tick *Sync through my Trellis Sync server* to let the
server fetch (needed in the PWA for hosts without browser CORS, and on the claude.ai page). Worklogs: track time on an
imported task (play button), then Settings → Integrations → *Worklog upload to issues*, or the task drawer → *Worklog on
the issue* → **Upload tracked time**.

**Run each source in two modes:** (a) the **Desktop** app directly (native HTTP, no CORS), and (b) **via the server**
(PWA with *Sync through my Trellis Sync server*). A browser-only CORS failure in the PWA *without* the server option is
expected. Report its message anyway.

For each source, the standard test is:

1. **Import:** an issue assigned to you appears as a task in the source's project, with a link back. The title,
   due date, labels and description are correct.
2. **Remote change:** rename or close the issue remotely, then Sync now. The task updates or completes.
3. **Write-back:** complete a different imported task in Trellis, then Sync now. The issue is closed or moved to done
   remotely. Reopen it in Trellis and it reopens remotely (where supported).
4. **Worklog** (where supported): 10 minutes of tracked time → upload. A worklog entry appears remotely.

*Report on failure:* the result line ("{name}: N new, N updated, N completed, N closed there") or the error (e.g. "Jira
says this token can't do that. Check its scopes."), the mode (a or b), and the build. For server mode also include the
`curl -s -X POST -H "Authorization: Bearer $TOKEN" $SYNC/v1/integrations/sources/sync` output (tokens are never echoed).

| ID | Source | Fields to fill | Write-back | Worklog | Notes |
|---|---|---|---|---|---|
| [ ] **I-01** | **GitHub** | PAT; server address only for GitHub Enterprise (`https://ghe.example.com/api/v3`) | closes the issue | comment "Worked 10m on …" | Pull requests are skipped |
| [ ] **I-02** | **GitLab** | PAT; `https://gitlab.example.com` for self-managed | closes the issue | comment | |
| [ ] **I-03** | **Gitea** | server address + token | closes the issue | comment | Self-hosted on a LAN in server mode needs `TRELLIS_SYNC_SOURCE_ALLOW_HOSTS` |
| [ ] **I-04** | **Redmine** | server address + API key | first closed status | time entry (hours) | REST API must be enabled by the admin |
| [ ] **I-05** | **Jira Cloud** | `https://<team>.atlassian.net`, account e-mail, API token | transition to a *done*-category status; reopen goes back | Jira worklog | Also test the claude.ai page route: Atlassian connector → *Connect Jira* (pick site and projects, *Close in Jira*, *Add comment to Jira*) |
| [ ] **I-06** | **OpenProject** | address + API key | first closed status (uses `lockVersion`) | not supported | Edit the work package remotely just before completing, to test the lock handling |
| [ ] **I-07** | **Azure DevOps** | `https://dev.azure.com/<org>` + PAT | the work item type's *Completed* state | not supported | Test a Bug and a User Story or Task (different state models) |
| [ ] **I-08** | **Linear** | personal API key | team's *completed* state | not supported | |
| [ ] **I-09** | **Microsoft To Do** | Microsoft account (Settings → Integrations → Microsoft account) | completed, plus **two-way**: rename, notes, due, importance, new tasks, deletes | n/a | Server mode needs a Graph access token **and** `refreshToken` + `clientId`, or it stops after about 1 h |
| [ ] **I-10** | **Microsoft Planner** | Microsoft account | 100 %, plus title, due, priority and notes edits (notes both ways) | n/a | Also Settings → Integrations → *Microsoft Planner: new tasks* → choose a plan and bucket → new tasks in that project go to Planner. *Assigned to me* list. Work/school account required |
| [ ] **I-11** | **Flagged Outlook mail** | Microsoft account | clears the flag (marks complete) | n/a | Flag 2 mails, sync, complete one in Trellis |
| [ ] **I-12** | **Trello** | *Not a sync source.* Import only: Settings → Data → *Import by signing in: Trello and Microsoft To Do* → Trello API key → **Sign in with Trello** → Load boards → pick a board | none (state plainly: no write-back) | none | Also the file route: Board menu → Print, export and share → Export as JSON → Settings → Data → More importers → **Trello board (JSON)** |

Additionally:
- [ ] **I-13 Scheduled source sync on the server.**
  `curl -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"sourcesAuto": 30}' $SYNC/v1/integrations`,
  then change an issue remotely and wait 35 min without opening Trellis.
  *Expected:* opening Trellis shows the change at once.
- [ ] **I-14 Token stored write-only.** `curl -s -H "Authorization: Bearer $TOKEN" $SYNC/v1/integrations` shows
  `hasToken:true` and never the token.

---

## 6. Notifications

### N-01 In-app reminders (every build)
- [ ] **N-01** Add a task "rem test in 2 min" with a reminder (task drawer → Reminders). Keep Trellis open in the
  foreground, then in a background tab or window.
  *Expect:* an in-app reminder card with Done / Snooze / Open, plus a system notification if permission was granted.
  Also turn on Settings → Reminders → *Reminders for dates without a time* at a time 2 minutes away, with a date-only due
  date today: it fires at that time.
  *Report:* the build, the permission state, and what showed.

### N-02 Web Push with the PWA closed: Chrome desktop and Android
- [ ] **N-02**
- **Prereqs:** the server over valid HTTPS, the PWA installed from it, and sync connected to that server (with encryption
  **off**; the server can't read encrypted data).
- **Steps:** Settings → Reminders → *Notifications with Trellis closed* → **Turn on for this device** → allow
  notifications → **Send a test** (if offered; the `POST /v1/push/test` route). Then create three tasks:
  (a) an explicit reminder in 3 min, (b) only a **timed due date** in 4 min (no explicit reminder), (c) a timed
  **planned** date in 5 min. Fully close the PWA (Android: swipe it away from recents).
- **Expected:** a notification for each at about its minute (±1 min). **Complete** marks the task done (check on another
  device). **Snooze 10 min** brings it back 10 minutes later. Tapping the body opens Trellis on that task. Case (b) was
  previously missed by the server, so it matters most.
- **If it fails:** which of a/b/c failed, Chrome version, Android version and battery-saver state, the text under
  *Notifications with Trellis closed*, and the server log for the minute.

### N-03 Web Push: Firefox (desktop and Android)
- [ ] **N-03** Same steps as N-02 in Firefox (on desktop, a pinned tab or a normal window, then close it; Firefox
  receives push while the browser runs).
  *Expect:* the same as N-02. The action buttons may be absent on some platforms: report whether they show.
  *Report:* as N-02. Mozilla autopush has never been tested.

### N-04 Web Push: Safari on iOS 16.4+ (installed to the Home Screen)
- [ ] **N-04**
- **Steps:** open `$SYNC/` in Safari → Share → **Add to Home Screen** → open Trellis **from the Home Screen icon** (push
  only works there) → connect sync → Settings → Reminders → **Turn on for this device** → Allow. Repeat a/b/c from N-02,
  then lock the phone.
- **Expected:** notifications arrive. Note whether Complete and Snooze show on long-press (iOS may show no buttons).
  Also test Safari on macOS Sonoma or later (File → Add to Dock).
- **If it fails:** the iOS version, the exact prompt or error, and whether the button did nothing or showed an error.

### N-05 Push device management
- [ ] **N-05** Settings → Reminders → **Show devices** lists each subscribed device. Then **Turn off on this device**
  and confirm no more pushes arrive there.
  *Report:* the list contents and any device still receiving pushes after turning off.

### N-06 E-mail reminders and daily digest (SMTP)
- [ ] **N-06**
- **Prereqs:** `TRELLIS_SYNC_SMTP_HOST`, `_PORT`, `_USER`, `_PASS`, `_FROM` set (port 587 with STARTTLS, or 465 with
  `TRELLIS_SYNC_SMTP_SECURE=1`). Restart the server.
- **Steps:** Settings → Reminders → *E-mail notifications* → **Show my e-mail settings** → address → tick *E-mail me
  reminders when they come due* and the digest → digest time 2–3 minutes ahead (the server's `TZ`) → **Send a test
  e-mail**. Create a task with a reminder in 3 min and one overdue task.
- **Expected:** "Test e-mail sent to …" and the mail arrives (check spam). The reminder mail arrives within a few minutes
  of its time (the documented limit is 2 h). The digest arrives once at the set time and lists overdue and due-today tasks.
  Try Gmail or Outlook.com, and one custom domain.
- **If it fails:** the Settings message (e.g. "Your sync server can't send e-mail yet: set TRELLIS_SYNC_SMTP_HOST…"), the
  server log lines mentioning smtp, the provider, the port and the TLS mode.

### N-07 Native notifications: see D-04 (desktop) and M-03 (mobile).

---

## 7. Automation (`docs/automation.md`)

All of these require a **server token** session (not an API token). Where: Settings → Integrations → *Automation (Zapier,
Make, IFTTT, Slack)*.

### A-01 Outgoing webhook to Zapier
- [ ] **A-01** Zapier → New Zap → **Webhooks by Zapier → Catch Hook** → copy the URL → Trellis: *Webhook address* →
  events *task.created*, *task.completed* → **Add webhook** → copy the signing secret (shown once) → **Send test**.
  Zapier → *Test trigger*. Then create and complete a real task.
  *Expect:* Zapier shows `event`, `task__title`, `task__due` and so on. Real events arrive within seconds. The recent
  deliveries list (`GET /v1/hooks`) shows 2xx.
  *Report:* the delivery status from `curl -s -H "Authorization: Bearer $TOKEN" $SYNC/v1/hooks`, and what Zapier received.

### A-02 Outgoing webhook to Make
- [ ] **A-02** Make → Scenario → **Webhooks → Custom webhook** → copy the address → add it in Trellis → **Send test**.
  Make learns the structure. Add a Router filtered on `event`.
  *Expect:* events route correctly. *Report:* as A-01.

### A-03 Outgoing webhook to IFTTT
- [ ] **A-03** IFTTT → Webhooks service → your key → address
  `https://maker.ifttt.com/trigger/trellis_task/json/with/key/<key>` → add it in Trellis → applet action, e.g. send a
  notification with `{{JsonPayload}}`.
  *Expect:* the applet fires on task events. *Report:* as A-01.

### A-04 Signature verification
- [ ] **A-04** Point a hook at <https://webhook.site> (or your own endpoint). Check `X-Trellis-Signature` with the Node
  snippet in `docs/automation.md`, using the secret shown once.
  *Expect:* the signature verifies. Altering one byte of the body makes it fail.
  *Report:* the headers received (redact the secret).

### A-05 Retries
- [ ] **A-05** Point a hook at a webhook.site URL set to answer 500, complete a task, then after 1 minute switch the
  response to 200.
  *Expect:* the retry arrives after about 1 min (then 5, 30, 120 and 720 min if it still fails), with the same
  `X-Trellis-Delivery` id. *Report:* the timestamps of the attempts.

### A-06 Incoming webhook from IFTTT (and Zapier)
- [ ] **A-06** Trellis: *Incoming webhook name* "IFTTT" → create → copy the URL (shown once). IFTTT applet: trigger e.g.
  *New email in inbox from search* (Gmail) or a button widget → action **Webhooks → Make a web request**: POST,
  `application/json`, body `{"value1": "{{Subject}} tomorrow 9am #email", "value2": "{{BodyPlain}}"}`.
  *Expect:* an Inbox task "Subject" due tomorrow 09:00, tagged #email, with the notes filled in. Sending the same `id`
  twice doesn't duplicate (test with curl: `-d '{"title":"dup test","id":"x1"}'` twice → the second answer has
  `"replayed":true`).
  *Report:* IFTTT's activity log entry and the HTTP status.

### A-07 Slack daily digest
- [ ] **A-07** Slack → api.slack.com/apps → your app → Incoming Webhooks → add to a channel → copy the URL. Trellis:
  *Slack daily digest* → paste → time → turn on → **Post now**.
  *Expect:* "Digest posted to Slack (N overdue, N today)" and a message in the channel. The next day it posts on its own
  at the set time (server `TZ`).
  *Report:* the Trellis message (e.g. "Slack didn't accept the digest (HTTP 4xx)").

### A-08 Private targets are refused
- [ ] **A-08** Try adding `http://192.168.1.10/hook` as a webhook.
  *Expect:* refused unless the host is listed in `TRELLIS_SYNC_HOOK_ALLOW_HOSTS`.
  *Report:* the message shown.

---

## 8. AI

### AI-01 claude.ai built-in model
- [ ] **AI-01** Open the Trellis page in claude.ai. Use *Suggest steps* on a task, Paste list → *Sort it out with AI*,
  the AI writer (Ctrl+J in notes), and AI chat.
  *Expect:* answers arrive with no key configured. Settings → AI shows "Claude, through this page".
  *Report:* any "AI is off for this page…" or "Couldn't get an AI answer this time" message.

### AI-02 Anthropic with your own key
- [ ] **AI-02** PWA: Settings → AI → **Use my own AI provider** → Provider Anthropic → model (e.g. `claude-opus-5-5`,
  or any current model) → key → **Test connection**. Native apps: the same, or Settings → Sync → *AI with your own key*
  (the native apps' own section). Run the same four features as AI-01.
  *Expect:* "Working". The features work. The key shows "Saved on this device (encrypted)" and is not in an exported
  backup (search the JSON for the first 8 characters).
  *Report:* the HTTP status in the error, the build, and the DevTools Network entry for `api.anthropic.com`.

### AI-03 OpenAI-compatible
- [ ] **AI-03** Provider *OpenAI-compatible* → endpoint `https://api.openai.com/v1` (also try OpenRouter
  `https://openrouter.ai/api/v1`, and a local Ollama `http://localhost:11434/v1` with no key) → model → key → Test.
  Optional: tick *This endpoint can generate images* → image model → AI writer → *Generate image*.
  *Expect:* as AI-02. *Report:* as AI-02, plus any CORS error in the console (Ollama needs `OLLAMA_ORIGINS`).

### AI-04 Gemini
- [ ] **AI-04** Provider Gemini → model `gemini-2.5-flash` (or current) → key → Test. Run the same features.
  *Expect / report:* as AI-02.

### AI-05 Ramble voice capture
- [ ] **AI-05** With an OpenAI-compatible provider (speech-to-text model `whisper-1` or `gpt-4o-mini-transcribe`): Quick
  add → **microphone (Ramble: speak several tasks)** → allow the mic → say "Call Ana tomorrow at three, buy stamps on
  Thursday, and book the dentist next week" → stop.
  *Expect:* a transcript, then 3 proposed tasks with dates. The ticked ones go to the Inbox. With Anthropic selected it
  says "Anthropic has no speech-to-text API…".
  Test in Chrome, Safari (iOS records in a different format), Android app and desktop app.
  *Report:* the browser or build, the mic permission state, and the error (e.g. "The microphone or speech service failed").

### AI-06 Gemini speech-to-text
- [ ] **AI-06** Provider Gemini → Settings → AI → *Speech-to-text model* (e.g. `gemini-2.5-flash`) → repeat AI-05. Also
  a task's *Meeting notes and transcript* → **Transcribe** on an attached audio file.
  *Expect:* it works the same way. The audio is sent inside the request (as WAV when the browser records another format).
  *Report:* as AI-05, plus the recording length.

---

## 9. Native builds

**What exists and what doesn't (stated plainly):**
- Desktop (Tauri v2): offline storage, tray icon with Quick capture and Quit, a global quick-capture shortcut, OS
  notifications (**no action buttons**), launch at login, `trellis://` links, an optional local capture endpoint, and the
  keychain for secrets. **No auto-updater** (it only checks GitHub for a newer release). **Not code-signed** unless you
  add the signing secrets.
- Android (Capacitor 9): local notifications with Done / Snooze 10 min / Open, a share target (*text only*), `trellis://`
  links, and Keystore secrets.
- iOS (Capacitor 9): local notifications, `trellis://` links, and Keychain. **No share extension**: use the Apple
  Shortcut in `docs/native.md`.
- **No home-screen widgets on any platform. No Apple Watch or Wear OS app. No iOS share-sheet extension. No Mac App
  Store, Microsoft Store or Play Store packages.**

### D-01 Desktop build commands
- [ ] **D-01**
- **Prereqs:** Node 24, Rust (rustup, 1.77 or later). Linux:
  `sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev`.
  Windows: VS Build Tools (C++) and WebView2. macOS: Xcode Command Line Tools.
- **Steps:**
  ```bash
  npm ci
  cd desktop && npm ci
  npx tauri build                                   # Windows / Linux
  rustup target add aarch64-apple-darwin x86_64-apple-darwin && npx tauri build --target universal-apple-darwin   # macOS
  (cd src-tauri && cargo test --lib)
  ```
  Output: `desktop/src-tauri/target/release/bundle/` (`msi/`, `nsis/`, `dmg/`, `macos/`, `appimage/`, `deb/`, `rpm/`).
  The universal macOS build lands under `target/universal-apple-darwin/release/bundle/`.
- **Expected:** the installers build and install. The app starts and shows your data after a restart.
- **If it fails:** the full build output from the first `error`, the OS, `rustc --version`, and `node --version`.

### D-02 Signing and first launch
- [ ] **D-02** Unsigned: Windows shows *Windows protected your PC* → More info → Run anyway. macOS blocks the first
  launch → System Settings → Privacy & Security → **Open Anyway** (or `xattr -dr com.apple.quarantine /Applications/Trellis.app`).
  If you have certificates: set `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`,
  `APPLE_PASSWORD` and `APPLE_TEAM_ID` as GitHub secrets, push a `v*` tag, and check
  `spctl -a -vv /Applications/Trellis.app` → *accepted, source=Notarized Developer ID*.
  *Report:* the exact OS dialog text and the `spctl` / `codesign -dv` output.

### D-03 Global quick entry and tray
- [ ] **D-03** With the main window **closed** (tray only), press **Ctrl+Shift+Space** (macOS **Cmd+Shift+Space**) →
  type "Call Ana fri 3pm @phone" → Enter. Tray menu → *Quick capture* too. Change the shortcut in Settings and retest.
  Open `trellis://add?text=Hello%20from%20link` from a browser, then pair the browser (Settings → Integrations → URL
  scheme → Link providers → *Bookmarklet* → Pair an app, Ask each time) and open the link again with `&token=<token>`.
  *Expect:* a small always-on-top box. The task lands in the Inbox with the date and context parsed. The first link is
  refused with a notice pointing to Settings; the second opens Trellis, shows the task to confirm and adds it. The tray icon works on Windows, macOS and Linux (GNOME needs the AppIndicator extension).
  *Report:* the OS and desktop environment, whether the shortcut conflicts with something (e.g. the macOS input-source
  switch), and a screenshot of the tray.

### D-04 Desktop notifications, launch at login, local capture endpoint
- [ ] **D-04** Turn on Settings → *App: notifications, capture and more* → **Launch at login**. Create a reminder 3 min
  ahead, close the window (tray only), wait. Reboot and wait for another reminder. Turn on Settings → Quick capture →
  **Local capture endpoint for scripts** and run the shown `curl` command.
  *Expect:* notifications fire on time without the window open, and also after a reboot. The curl adds an Inbox task.
  `GET /health` answers. A request from a web page is refused.
  *Report:* OS notification settings (Focus or Do Not Disturb), and the times expected vs received.

### D-05 Desktop keychain and sync
- [ ] **D-05** Set up WebDAV or server sync, quit, and reopen. *Expect:* no password prompt. The secret is visible in
  Keychain Access, Credential Manager or Seahorse under Trellis. *Report:* the OS and any keychain prompt or error.

### D-06 Check-ins for work outside Trellis
- [ ] **D-06** On Windows and on macOS: Settings → Focus → **Check-ins and rewards**, switch check-ins and **E-mails I
  answer** on. *Expect:* a system dialog asks first; No switches it off again. On macOS allow Screen Recording and start
  Trellis again. Answer an e-mail in Outlook, Apple Mail or Thunderbird, close its window, wait half a minute and go back to
  Trellis. *Expect:* "You answered an e-mail" with its subject, once. Open a private browser window on Gmail. *Expect:*
  nothing. (Automated tests cover the rules and a real X11 window; Windows and macOS are only compiled in CI.)

### D-07 The page's rule for text in the desktop windows
- [ ] **D-07** On Windows, macOS and Linux, in the packaged app: start it, open a task, a page with a diagram and a PDF
  attachment, and quick capture. Everything draws, and the developer console (a debug build) shows no "requires 'Trusted…'"
  message (`app/js/security/no-code.js`; the browsers' engines are tested, the shells' own start-up scripts are not).

### D-08 Signed bookmarks on two computers
- [ ] **D-08** On Windows, macOS and Linux, with two computers that sync one library: add a file and a command bookmark on
  the first. Both open there after a question; on the second they are refused. Link the two (project → bookmarks → Linked
  computers on both): both show the same six digits at the same time, and then the bookmarks open on the second, named after
  the first. Say "Cancel" once and nothing is linked. Remove the first on the second: refused again. Restart both apps: the
  links are kept. On Linux without a secret service, adding says why it can't (`desktop/src-tauri/src/signed_marks.rs`).

### D-09 Pictures from other sites
- [ ] **D-09** On Windows, macOS and Linux: open a note with two pictures from one https site. Both are boxes that name the
  site; a click asks once in a native dialog, then both show, at their own size. Restart: they show without asking. Say "Cancel"
  for another site: its box stays and it does not ask again until the next start. Set an Unsplash cover and a list background
  from Unsplash: both show. Copy the note as Markdown: the real addresses are in it (`js/platform/desktop-images.js`).

### D-10 Passwords the page never sees
- [ ] **D-10** On Windows, macOS and Linux: save a WebDAV address and app password, and an AI key; a sync and an AI request
  work, also after a restart. Change the WebDAV address to another site: a system dialog names both addresses. "Cancel": the
  password is not sent and it does not ask again until the next start. Restart, sync, "OK": it is used there from then on.
  Clear both fields: the keychain (service `app.trellis.held`) no longer lists them (`desktop/src-tauri/src/held_secrets.rs`).

### M-01 Android build
- [ ] **M-01**
- **Prereqs:** JDK 21 and the Android SDK (Android Studio).
- **Steps:**
  ```bash
  npm ci && cd mobile && npm ci
  node scripts/setup-native.js android
  cd android && ./gradlew assembleDebug          # app/build/outputs/apk/debug/app-debug.apk
  # release: export ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD; then ./gradlew assembleRelease
  adb install -r app/build/outputs/apk/debug/app-debug.apk
  ```
- **Expected:** it builds and installs. The app opens offline.
- **If it fails:** the Gradle error, and the Android Studio and JDK versions.

### M-02 iOS build
- [ ] **M-02**
- **Prereqs:** macOS, Xcode, CocoaPods, and an Apple ID (a free one works, but the app expires after 7 days).
- **Steps:** `npm ci && cd mobile && npm ci && node scripts/setup-native.js ios && npx cap open ios` → *App* target →
  Signing & Capabilities → Team → Run on your device. iPad too, if you have one.
- **Expected:** it installs and runs. Check whether it still opens after 7 days with a free account.
- **If it fails:** the Xcode error, plus the Xcode and iOS versions.

### M-03 Mobile notifications
- [ ] **M-03** Allow notifications (Android 13+ asks). Android 12+: Settings → Apps → Trellis → **Alarms & reminders** →
  allow. Create reminders 3 and 6 min ahead, then swipe the app away (and on Android, also try with battery saver on).
  Long-press or expand the notification → **Done** on one and **Snooze 10 min** on the other. Reboot the phone with a
  reminder pending.
  *Expect:* exact-minute delivery. Done completes the task without opening the app. Snooze re-fires 10 min later. The
  reminder survives a reboot (Android).
  *Report:* the device, OS version and battery or vendor kill settings (Samsung, Xiaomi …), and the times expected vs
  received.

### M-04 Share sheet and Shortcuts
- [ ] **M-04** Android: in Chrome, Share → **Trellis** (also from a notes app with plain text). iOS: build the *Add to
  Trellis* Shortcut from `docs/native.md`, then run it from the share sheet and with Siri.
  *Expect:* the text or link becomes an Inbox task. Sharing an image does nothing: images aren't supported, so report
  how that behaves.
  *Report:* the source app and what arrived (title and notes).

### M-05 Mobile sign-ins (Google, Microsoft, Dropbox)
- [ ] **M-05** Repeat P-03, P-04 and P-05 on Android and iOS.
  *Expect:* Google returns to the app through `app.trellis.tasks:/oauth2redirect`. Microsoft and Dropbox may fail to
  return (redirect risk). If so, try the pasted-token fallback.
  *Report:* the provider error page text, and whether the browser sheet returned to Trellis.

### M-06 Release CI (optional)
- [ ] **M-06** Push a `v*` tag on your fork. *Expect:* a draft GitHub Release with the Windows, macOS and Linux
  installers, an APK, and an iOS `.xcarchive` (an IPA if the signing secrets are set). *Report:* the failing job's log
  link and its first error.

### M-07 Android secret store
- [ ] **M-07** On a real Android phone, sign in to a sync server, turn on "Remember on this device" and connect Dropbox. Close the app
  fully, start it again, then reboot the phone and start it once more. Then sign out of Dropbox and restart.
  *Expect:* still signed in after each start, and signed out of Dropbox at the end. *Report:* the phone and Android version.

---

## 10. Imports

Where: **Settings → Data → Import** (Todoist, TickTick, Mindwtr, DGT GTD, backups) and **More importers** (Vikunja,
Trello, WeKan, Planka, Microsoft To Do JSON, Apple Reminders `.ics`/CSV, TaskPaper). Every import shows a preview first
and can be undone (**Undo import**). For each import: compare **counts in the preview** against the source, check 3–5
tasks in detail (dates, repeats, tags/labels, notes, subtasks or checklists, project/section), import the same file again
(expect no duplicates: "already imported"), then **Undo import** and confirm everything is gone.

*Report on failure:* the source app and version, how the export was made, the preview's warnings (screenshot), and one
example of a mis-mapped task (source vs Trellis). Attach a trimmed export file only if it has no private data.

| ID | Source | How to export | Where in Trellis | Status |
|---|---|---|---|---|
| [ ] **IM-01** | Todoist | Web: Settings → Backups → download ZIP; or a project ⋯ → Export as template (CSV) | Import → **Todoist CSV or ZIP** | Exists |
| [ ] **IM-02** | TickTick | Settings → Account → **Generate backup** (CSV) | Import → **TickTick CSV or ZIP** | Exists |
| [ ] **IM-03** | Things 3 | Things has no export file. Select to-dos → Copy (Cmd+C), which gives plain text | **Paste list** (Inbox / quick add) | **No Things importer exists.** Only the paste workaround: report what's lost (dates, areas, checklists). Things users can also route through Apple Reminders → IM-11 |
| [ ] **IM-04** | OmniFocus | Mac: select all in a perspective → Edit → **Copy as TaskPaper** → save as `.taskpaper` | More importers → **TaskPaper file** | Exists (via TaskPaper). @tags become contexts, @flagged becomes a star; there is no direct `.ofocus` import |
| [ ] **IM-05** | Microsoft To Do | (a) sign in: Settings → Data → *Import by signing in* → Microsoft (uses the account from Settings → Integrations); (b) a Graph JSON export | Import by signing in / More importers → **Microsoft To Do (JSON)** | Exists. Test (a) with a real account; it is unverified |
| [ ] **IM-06** | Mindwtr | Mindwtr → export **CSV** | Import → **Mindwtr CSV** | Exists. Also DGT GTD (JSON or ZIP) |
| [ ] **IM-07** | Super Productivity | — | — | **No Super Productivity importer exists.** Only workaround: export SP tasks to CSV (if your version can) and use the CSV import with column mapping. Report how far that gets |
| [ ] **IM-08** | Vikunja | Vikunja → Settings → **Data export** (ZIP by e-mail) | More importers → **Vikunja export (ZIP or JSON)** | Exists (attachments and saved filters included) |
| [ ] **IM-09** | Notion | ⋯ → Export → **Markdown & CSV**, include subpages | Pages → **Import Markdown or a Notion export** (also Settings → Data) | Exists: page tree, links, CSV databases become projects |
| [ ] **IM-10** | Obsidian vault | — (the vault folder) | (a) Settings → Data → Import → **Obsidian** (checkbox tasks); (b) Settings → Integrations → **Obsidian vault (watch and write back)**, Chromium browsers only; (c) Zettelkasten import (IM-12) for notes | Exists. Test (b): tick a checkbox in Obsidian and the task completes, complete in Trellis and it writes back |
| [ ] **IM-11** | Apple Reminders | Reminders on Mac → File → Export (or a calendar `.ics`) | More importers → **Reminders (.ics or CSV)** | Exists |
| [ ] **IM-12** | Zettlr / The Archive (and Obsidian notes) | — (the notes folder) | Settings → General → **Zettelkasten** → *Zettelkasten mode* on → sidebar *Slip box* → **Import Markdown folder** → Choose a folder | Exists. Check IDs from file names (`202011171000 Title.md`) and Zettlr's `@ID:`, `[[links]]` resolved, front-matter tags and aliases. Known gaps: `[[Note#Heading]]` drops the heading, files over 2 MB are skipped |

---

## 11. Unsplash, plug-ins from a URL, link previews

### X-01 Unsplash through the server key
- [ ] **X-01** Set `TRELLIS_SYNC_UNSPLASH_KEY=<Access Key>` on the server, restart, and connect the PWA to it. Open a
  project ⋯ → *Theme and background image* (or a page → cover) → Unsplash search "mountains" → pick one.
  *Expect:* 12 landscape results with photographer credit ("Photo by … on Unsplash"). The picked photo applies and syncs.
  `curl -s -H "Authorization: Bearer $TOKEN" $SYNC/v1/unsplash` → `{"available":true}`.
  *Report:* the message (e.g. "Unsplash search didn't work: …"), and the curl output.

### X-02 Unsplash with your own key (no server key)
- [ ] **X-02** Without the server key: the same dialog → paste your own Access Key → search. Test in the PWA and the
  desktop app.
  *Expect:* it works. A bad key gives "Unsplash refused the access key." On the claude.ai page it says Unsplash needs the
  apps or the installed web app.
  *Report:* as X-01.

### X-03 Plug-in install from a URL
- [ ] **X-03**
- **Prereqs:** a test plug-in hosted at a public https URL (a GitHub repo raw link or a Gist works):
  ```bash
  mkdir hello && cd hello
  printf '%s' '{"manifestVersion":1,"id":"com.example.hello","name":"Hello","version":"1.0.0","main":"plugin.js","minTrellis":"2.0.0","permissions":["tasks.read"]}' > manifest.json
  printf '%s\n' 'trellis.command("hello", "Say hello", async () => { const t = await trellis.tasks.list(); trellis.toast("Hello: " + t.length + " tasks"); });' > plugin.js
  zip ../hello-1.0.0.zip manifest.json plugin.js && cd .. && shasum -a 256 hello-1.0.0.zip
  ```
- **Steps:** Settings → Integrations → *Plugins* → **Allow plugins on this device** → *Install plug-ins* → *Plug-in
  address* → the ZIP URL → install (compare the SHA-256 shown with yours) → run *Say hello*. Then host a catalogue JSON
  (format in `docs/automation.md`) with a **wrong** `sha256` and try installing from it.
  Test in the PWA (downloads through the server) and the desktop app (downloads directly).
- **Expected:** it installs and the toast shows the task count. The wrong hash is refused. On the claude.ai page it says
  it can't download plug-ins.
- **If it fails:** the message (e.g. "This plug-in can't be installed: …") and the build.

### X-04 Link previews
- [ ] **X-04** In a page or task notes (block editor), type `/` → **Link preview** (or paste a link → *Link preview
  card*) with a news article URL, a GitHub repo URL and a YouTube URL. Test in the PWA (through `$SYNC/v1/link-preview`)
  and the desktop and mobile apps (direct). Also try `http://192.168.1.1`.
  *Expect:* cards show title, description, site name and image. The private address shows no preview.
  *Report:* the URL, the build, and `curl -s -H "Authorization: Bearer $TOKEN" "$SYNC/v1/link-preview?url=<url>"`.

---

## 12. Results table (fill in and paste back)

Status: **P** = pass, **F** = fail, **Pa** = partly works, **S** = skipped (say why), **N/A** = not available on that build.
In *Build*, write e.g. `PWA Chrome 131 / macOS 15`, `Android 15 Pixel 8 release APK`, `Desktop Win 11 .msi`.

```
Trellis version: ______   Server version (/health): ______   Commit: ______   Date: ______

| ID    | Status | Build(s) tested | Notes / exact error text |
|-------|--------|-----------------|--------------------------|
| SM-1  |        |                 |                          |
| SM-2  |        |                 |                          |
| SM-3  |        |                 |                          |
| SM-4  |        |                 |                          |
| SM-5  |        |                 |                          |
| SM-6  |        |                 |                          |
| SM-7  |        |                 |                          |
| SM-8  |        |                 |                          |
| S-01  |        |                 |                          |
| S-02  |        |                 |                          |
| S-03  |        |                 |                          |
| S-04  |        |                 |                          |
| S-05  |        |                 |                          |
| S-06  |        |                 |                          |
| S-07  |        |                 |                          |
| S-08  |        |                 |                          |
| S-09  |        |                 |                          |
| S-10  |        |                 |                          |
| S-11  |        |                 |                          |
| S-12  |        |                 |                          |
| P-01  |        |                 |                          |
| P-02  |        |                 |                          |
| P-03  |        |                 |                          |
| P-04  |        |                 |                          |
| P-05  |        |                 |                          |
| P-06  |        |                 |                          |
| C-01  |        |                 |                          |
| C-02  |        |                 |                          |
| C-03  |        |                 |                          |
| C-04  |        |                 |                          |
| C-05  |        |                 |                          |
| I-01  |        | direct / server |                          |
| I-02  |        | direct / server |                          |
| I-03  |        | direct / server |                          |
| I-04  |        | direct / server |                          |
| I-05  |        | direct / server / claude.ai |              |
| I-06  |        | direct / server |                          |
| I-07  |        | direct / server |                          |
| I-08  |        | direct / server |                          |
| I-09  |        | direct / server |                          |
| I-10  |        | direct / server |                          |
| I-11  |        | direct / server |                          |
| I-12  |        |                 |                          |
| I-13  |        |                 |                          |
| I-14  |        |                 |                          |
| N-01  |        |                 |                          |
| N-02  |        | a: b: c:        |                          |
| N-03  |        |                 |                          |
| N-04  |        |                 |                          |
| N-05  |        |                 |                          |
| N-06  |        |                 |                          |
| A-01  |        |                 |                          |
| A-02  |        |                 |                          |
| A-03  |        |                 |                          |
| A-04  |        |                 |                          |
| A-05  |        |                 |                          |
| A-06  |        |                 |                          |
| A-07  |        |                 |                          |
| A-08  |        |                 |                          |
| AI-01 |        |                 |                          |
| AI-02 |        |                 |                          |
| AI-03 |        |                 |                          |
| AI-04 |        |                 |                          |
| AI-05 |        |                 |                          |
| AI-06 |        |                 |                          |
| D-01  |        |                 |                          |
| D-02  |        |                 |                          |
| D-03  |        |                 |                          |
| D-04  |        |                 |                          |
| D-05  |        |                 |                          |
| D-06  |        |                 |                          |
| D-07  |        |                 |                          |
| D-08  |        |                 |                          |
| D-09  |        |                 |                          |
| D-10  |        |                 |                          |
| M-01  |        |                 |                          |
| M-02  |        |                 |                          |
| M-03  |        |                 |                          |
| M-04  |        |                 |                          |
| M-05  |        |                 |                          |
| M-06  |        |                 |                          |
| IM-01 |        |                 |                          |
| IM-02 |        |                 |                          |
| IM-03 |        |                 |                          |
| IM-04 |        |                 |                          |
| IM-05 |        |                 |                          |
| IM-06 |        |                 |                          |
| IM-07 |        |                 |                          |
| IM-08 |        |                 |                          |
| IM-09 |        |                 |                          |
| IM-10 |        |                 |                          |
| IM-11 |        |                 |                          |
| IM-12 |        |                 |                          |
| X-01  |        |                 |                          |
| X-02  |        |                 |                          |
| X-03  |        |                 |                          |
| X-04  |        |                 |                          |

Menu paths that were wrong or missing: ______
Anything not on this list that broke: ______
```
