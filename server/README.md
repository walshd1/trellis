# Trellis Sync Server

A small sync backend for the [Trellis](../README.md) task manager that you host yourself. It is one Node 24 process with one small npm package (`jose`, for signed tokens; run `npm ci` once). It stores each account as a JSON file on disk and offers:

- **Delta sync** (`POST /v1/delta`). Devices exchange only the changes since they last synced, by a per-device version vector; the server merges them with the same code as a snapshot upload and keeps a bounded log of changes per sync space (see [Delta sync](#delta-sync)).
- **Snapshot sync** (`GET`/`PUT /v1/data`). The server merges each upload into its own copy with the same merge code the Trellis apps use (`vendor/sync-merge.js`, from app/lib/sync-merge.js). It never overwrites blindly.
- **REST convenience API** for tasks, projects and search. Completing a task follows Trellis's own completion and recurrence rules, and `input` is parsed with the Trellis quick-add parser in the user's quick-add style (the app's Settings → Quick add, synced as `settings.quickAddMode`; default Mindwtr: `@context`, `#tag`, `+Project`). The capture webhook, `trellis_capture` and e-mail-in read the first line / subject the same way (the task stays in the Inbox).
- **Capture webhook** (`POST /v1/capture`), with optional capture-only tokens for watches, Shortcuts and automations.
- **Email-in capture** (`POST /v1/email-in/<secret>`): forward mail to an inbound-mail service (Cloudflare Email Workers, Mailgun, Postmark, SendGrid) and each message becomes an Inbox task.
- **Attachments** stored in each account's namespace, with orphan cleanup.
- **Calendar feed**: a secret read-only `.ics` URL.
- **MCP endpoint**, so the Trellis page on claude.ai can sync through a custom connector named "Trellis Sync".
- **OmniProject broker**: the broker HTTP binding, so OmniProject can use Trellis as a backend.
- **CalDAV tasks** (`/dav/`): one VTODO calendar per project, so Apple Reminders, Thunderbird, DAVx5 / Tasks.org and other CalDAV clients sync with Trellis.
- **E-mail reminders and a daily digest** of overdue and due-today tasks, per account and opt-in, sent over SMTP (no dependencies).
- **Task sources**: the server fetches GitHub / GitLab issues assigned to you and Microsoft To Do tasks, flagged Outlook mail and Planner tasks, and keeps them in sync as Trellis tasks.
- **The Trellis web app at `/`** when a build is present (the Docker image includes one), on the same origin as the API.
- **A local MCP helper** (`src/mcp-stdio.js`, stdio transport) for desktop AI clients, over a sync folder, a backup file or this server.
- **A command-line client and terminal UI** (`trellis`, `src/cli.js`): Taskwarrior-style reports, filters, short ids, add / done / modify / annotate / undo and a full-screen view, over SSH or locally, encrypted sync spaces included. See [Command line](#command-line-trellis).

License: MIT. The design follows the *documented behaviour* of Mindwtr Cloud. No Mindwtr code was used.

```
server/
  src/            server code (server.js entry, app.js routes, merge.js, store.js, mcp.js, broker.js, ics.js, caldav.js, ical.js,
                  integrations.js, smtp.js, webapp.js, mcp-stdio.js, cli.js + cli/ …)
  vendor/         pure Trellis modules copied from ../app/js by `npm run vendor -- ../app` (engine, recur, parse, sync-merge, sources and the other pure modules)
  client/         trellis-sync-http.js: drop-in providers for Trellis apps
  test/           node --test suites
```

## Quick start (bare Node)

```bash
cd server
npm ci --ignore-scripts         # once: the server's one package (jose), from its lockfile
export TRELLIS_SYNC_TOKENS="$(openssl rand -base64 32 | tr -d '=+/')"
export TRELLIS_SYNC_DATA_DIR=./data TZ=Europe/London
npm start                       # listens on :8787
curl localhost:8787/health
curl -H "Authorization: Bearer $TRELLIS_SYNC_TOKENS" localhost:8787/v1/data
npm test                        # node --test suites, no network needed
```

For local development only, `TRELLIS_SYNC_ALLOW_INSECURE_DEV=1` starts the server without configured tokens and accepts the fixed token `dev-insecure-token-change-me-0000`. Without tokens and without this flag, the server refuses to start.

After changing `../js/core/engine.js`, `recur.js`, `parse.js` or `sync.js`, run `npm run vendor` and commit the updated `vendor/` copies. You can pass a different app path as an argument or in `TRELLIS_APP_DIR`.

## Deploy

### Docker + Caddy (automatic HTTPS)

```bash
cp .env.example .env            # set TRELLIS_SYNC_DOMAIN and TRELLIS_SYNC_TOKENS
docker compose up -d            # Caddy gets a Let's Encrypt certificate for the domain
```

The image takes Node from `node:24-alpine` (pinned by digest in `server/Dockerfile`), runs on an empty (scratch) base and runs as the non-root user 1000. Data lives in the `/data` volume, and a healthcheck calls `/health`. The image also holds the Trellis web app (the PWA build, made in a first build stage by `scripts/build-web.js pwa`) and serves it at `https://your-domain/`, so the build context is the **repository root** (Compose already sets this). Without Compose, from the repository root:

```bash
docker build -f server/Dockerfile -t trellis-sync .
docker run -d -p 8787:8787 -v trellis-data:/data -e TRELLIS_SYNC_TOKENS=… trellis-sync
```

Open `https://your-domain/`, then in Trellis choose Settings → Sync → Trellis Sync server with this address and your token.

Put any reverse proxy in front of it (Caddy, nginx, Traefik, `tailscale serve`). Set the proxy's body limit to at least `TRELLIS_SYNC_MAX_BODY` (nginx: `client_max_body_size 60m;`).

### Railway (or Render or Fly)

1. Create a service from this repository. Keep the root directory at the repository root and set the Dockerfile path to `server/Dockerfile` (Railway: variable `RAILWAY_DOCKERFILE_PATH=server/Dockerfile`), because the image builds the web app from `app/`.
2. Add a **volume** mounted at `/data`.
3. Set the variables `TRELLIS_SYNC_TOKENS`, `TRELLIS_SYNC_PUBLIC_URL=https://<your-app>.up.railway.app` and, optionally, `TZ`. Railway provides `PORT` itself.
4. The platform terminates HTTPS. Set `TRELLIS_SYNC_TRUST_PROXY=1` so that rate limiting sees real client IPs.

## Environment variables

On/off switches take `1`, `true`, `yes` or `on` (on) and `0`, `false`, `no` or `off` (off), in any letter case; unset or
empty keeps the default shown. Any other value stops the server at start-up with a message naming the variable. Where a
row below says "`1` turns it on" or "`off` turns it off", any word of the same group does the same.

| Variable | Default | Purpose |
| --- | --- | --- |
| `TRELLIS_SYNC_TOKENS` | none | Comma-separated bearer tokens, each 20–512 characters of `A-Z a-z 0-9 . _ ~ + / = -`. **Each token is a separate namespace** stored under `DATA_DIR/<sha256(token)>/`. Changing a token therefore moves to a new, empty namespace. |
| `TRELLIS_SYNC_TOKENS_FILE` | none | File with tokens, one per line (`#` comments allowed). Useful with Docker secrets. Combined with the variable above. |
| `TRELLIS_SYNC_ALLOW_INSECURE_DEV` | off | Allows starting with no tokens, using a fixed dev token. Development only. |
| `TRELLIS_SYNC_DATA_DIR` | `./data` (`/data` in Docker) | Storage root. |
| `PORT` / `TRELLIS_SYNC_HOST` | `8787` / `0.0.0.0` | Listen address. |
| `TRELLIS_SYNC_PUBLIC_URL` | derived from the request | Base for generated calendar, MCP and broker URLs, e.g. `https://sync.example.com`. Without it the base comes from a trusted proxy (`TRELLIS_SYNC_TRUST_PROXY`), else from the request's Host header only when that names this server (loopback, the listen host, this machine's own name or addresses, or `TRELLIS_SYNC_ALLOWED_HOSTS`); any other Host gives `http://localhost:<port>` links and a warning, so a client cannot point links at another site. Set it on any server reached through a public name. |
| `TRELLIS_SYNC_ALLOWED_HOSTS` | none | Without `TRELLIS_SYNC_PUBLIC_URL`: further host names (comma-separated; `*.example.com` covers subdomains) a request's Host may name for generated links, e.g. a LAN name such as `nas.lan`. |
| `TRELLIS_SYNC_SECURITY_CONTACT` | the project's advisory form | Contact named in `/.well-known/security.txt` (`https:` or `mailto:` only; any other value stops the server at start). `off` serves no file (404). The file also names the disclosure policy in SECURITY.md and expires one year after it is served. |
| `TRELLIS_SYNC_CORS_ORIGINS` | none | Exact browser origins allowed by CORS, e.g. the PWA origin, `capacitor://localhost`, `tauri://localhost`. Use `*` only for testing. |
| `TRELLIS_SYNC_MAX_BODY` | 50 MB | Largest `PUT /v1/data` request. Larger requests get `413 {error, limitBytes}`. |
| `TRELLIS_SYNC_MAX_JSON_BODY` | 2 MB | Largest REST, capture or token request. |
| `TRELLIS_SYNC_MAX_ATTACHMENT_BYTES` | 50 MB | Largest attachment upload. |
| `TRELLIS_SYNC_MULTIPART_MAX_PARTS` | 1000 | Parts one `multipart/form-data` body (capture, e-mail in) or MIME message (e-mail in) may hold; past it `413 {error, code: "multipart_parts", limit}`. A capture form's text fields together are held to `TRELLIS_SYNC_MAX_JSON_BODY`; only the recording may use the attachment limit. |
| `TRELLIS_SYNC_MAX_ITEMS` | 50000 | Largest number of tasks, projects or pages per uploaded snapshot, and the ceiling for the merged library: an upload whose merge would pass it, and records created on the server (REST, capture, e-mail in, webhooks, CalDAV, MCP), get `507`. |
| `TRELLIS_SYNC_DELTA` | on | `off` (or `0`) answers `POST /v1/delta` with `404`, as an older server does: devices use the snapshot exchange. |
| `TRELLIS_SYNC_DELTA_MAX_ENTRIES` | 5000 | Entries the delta log of one sync space keeps (`delta.json`); past it the oldest go, and a device whose version vector needs one of them falls back to the snapshot exchange (`fallback: "truncated"`). |
| `TRELLIS_SYNC_DELTA_MAX_BYTES` | 8 MB | The same bound in bytes of the log's entries. |
| `TRELLIS_SYNC_DELTA_MAX_BODY` | 8 MB | Largest `POST /v1/delta` request (`413` past it). |
| `TRELLIS_SYNC_DELTA_MAX_RESPONSE` | 4 MB | Entries per answer; past it the answer says `more: true` and the device asks again. |
| `TRELLIS_SYNC_DELTA_STALE_DAYS` | 90 | A delta device that has not synced for this many days is dropped from the known nodes, so it no longer holds back the collection of item and block tombstones every known device has seen; when it comes back it gets `fallback: "stale"` and takes the snapshot exchange. At 90 (the age at which tombstones go anyway) no device away for less can bring a collected item back. |
| `TRELLIS_SYNC_DELTA_MAX_NODES` | 200 | Known delta nodes (devices) one sync space's log keeps. Past it (or past `_MAX_NODE_BYTES`) the least recently seen go and take the snapshot exchange when they come back (`fallback: "stale"`), as after `_STALE_DAYS`. A device becomes known only through its snapshot exchange (`PUT /v1/data?delta=`), never by a pull, and a token without the write scope never is one (red team R6-02). |
| `TRELLIS_SYNC_DELTA_MAX_NODE_BYTES` | 256 KB | The same bound on the bytes the known nodes take in `delta.json` (each keeps the vector it acknowledged, trimmed to the nodes the log holds). |
| `TRELLIS_SYNC_DELTA_MAX_LOG_NODES` | 1000 | Distinct nodes with entries or floors in one log. Past it the log starts a new epoch (every device takes the snapshot exchange once): floors cannot be forgotten without risking a missed change. |
| `TRELLIS_SYNC_DELTA_MAX_KEYS` | 1000 | Node keys one sync space's log keeps: each delta device sends a secret of its own, bound to its node id on first use, so no other token or device can push, acknowledge or claim as it (red team R6-01). Past it new nodes stay unbound (an existing binding is never replaced); unused keys expire after four `_STALE_DAYS` windows (at least a year). |
| `TRELLIS_SYNC_RELAY_MAX_BATCHES` | 2000 | Sealed batches the encrypted relay of an end-to-end encrypted sync space keeps. Past half of it (or of the byte bound) the devices are asked to compact (a fresh sealed snapshot with the vector it covers; the covered batches go); past it new batches get `507 relay_full` and the device compacts. |
| `TRELLIS_SYNC_RELAY_MAX_BYTES` | 32 MB | The same bound in bytes. |
| `TRELLIS_SYNC_MAX_MERGE_ITEMS` | 300000 | Per-item merge work one snapshot upload may need: the items and text lines of nested fields merged item by item (checklists, tags, notes, page bodies …), counted in the records both the stored and the uploaded copy hold. Past it the upload gets `413` (the merge runs on the event loop; at the default the worst case takes about 2.5 s). The 10,000-task benchmark library holds about 94,000 per copy. `0` turns the budget off. |
| `TRELLIS_SYNC_MAX_DATA_BYTES` | 100 MB | Size budget per namespace for the synced library (`data.json`), checked on every write (snapshot uploads, encrypted envelopes and all server-side changes). A write that would grow it past the budget gets `507 {maxDataBytes}` and nothing is written; writes that shrink it still work. `0` turns the budget off. Keep it near what devices can open (the app reads up to 50 MB of sync data by default). |
| `TRELLIS_SYNC_AUTH_FAILURE_MAX` | 30 | Failed authentications (bad bearer token or unknown path secret) allowed per IP per window before `429`. |
| `TRELLIS_SYNC_RATE_MAX` / `TRELLIS_SYNC_RATE_WINDOW_MS` | 600 / 60000 | Request limit per IP for the API routes (`/v1`, `/dav`, `/mcp`, `/broker`, `/calendar`, `/push`, `/hooks`; `0` disables it). The web app's static files are exempt, so several devices installing the PWA behind one NAT don't hit `429`. |
| `TRELLIS_SYNC_READ_NOTICE_MB` | 10 | A secret that reads more than this in an hour, and more than five times its busiest hour of the last 30 days, gives the library's devices a notice (`0` turns that notice off). See [Access secrets](#access-secrets). |
| `TRELLIS_SYNC_READ_BUDGET_MB` | 100 | A secret that reads more than this in an hour, or ten times its busiest hour of the last 30 days if that is more, is paused until the owner resumes it (`0`: never). Devices and the library's own key are never paused. |
| `TRELLIS_SYNC_TOKEN_DAYS` | 90 | How many days a new API token or MCP secret lasts when its maker does not say (`0`: for good). `expiresInDays: null` asks for one without an end. |
| `TRELLIS_SYNC_DECOY` | on | The server keeps `_admin-token.txt` in its data directory. **It is a decoy and opens nothing**: no one should ever use it, so its use means that someone is reading the data directory or a backup. You are told, and that address can use no token for a day. `0`: no such file. See [Access secrets](#access-secrets). |
| `TRELLIS_SYNC_SEAL_KEY_FILE` | `DATA_DIR/_imap.key` | The key that seals stored integration credentials, in a file outside the data directory (32 bytes, 64 hex digits or base64; made there when it is missing). Stored values are sealed again once and the old key is deleted. A standby and every cluster node need the same file. See docs/OPERATIONS.md "Sealed integration credentials". |
| `TRELLIS_SYNC_BACKUP_KEY` | none | A public key from `trellis-sync-server backup-key new`: `backup` then writes sealed backups, which this server cannot open again. |
| `TRELLIS_SYNC_AUDIT_HEAD_URL` / `TRELLIS_SYNC_AUDIT_HEAD_TOKEN` | none | Where the audit log's newest hash is sent at start and every hour the log grew: `POST {v: 1, seq, h, at}`, with the token as a bearer token. Check a log against a hash noted there with `trellis-sync-server audit verify --head <seq>:<h>`. |
| `TRELLIS_SYNC_TOKEN_RATE_MAX` | 1200 | Request limit per token (server token, API token or capture token) in the same window, from any address (`0` disables it). |
| `TRELLIS_SYNC_TOKEN_HASHES` | none | Comma-separated sha256 hex digests of tokens, accepted like `TRELLIS_SYNC_TOKENS` without the server configuration holding the token itself. |
| `TRELLIS_SYNC_STORAGE_QUOTA_BYTES` | 2 GB | Storage budget per namespace over all attachments, capture recordings and large-attachment blobs, reserved before each upload (`507` past it). `TRELLIS_SYNC_BLOB_QUOTA_BYTES`, the older blob-only setting, is used when only it is set. |
| `TRELLIS_SYNC_MAX_MCP_BODY` | 4 MB | Largest MCP connector or broker request. |
| `TRELLIS_SYNC_HSTS` | off | Always send `Strict-Transport-Security: max-age=63072000` (two years; it is sent anyway on TLS connections, behind a trusted proxy that reports https, and when `TRELLIS_SYNC_PUBLIC_URL` is `https://…`). |
| `TRELLIS_SYNC_HSTS_PRELOAD` | off | `1` adds `includeSubDomains; preload` to HSTS. **Hard to undo**: once a browser has seen it, every subdomain of the host must serve HTTPS for two years, and once the domain is on the browsers' preload list (submitted at hstspreload.org, which requires these directives on the registrable domain itself), removal takes months to reach users. Turn it on only when every subdomain of the domain is HTTPS-only for good. |
| `TRELLIS_SYNC_ALLOW_HTTP` | off | `1` accepts authenticated requests over plain http from public addresses. Without it they get `426 {code: "https_required"}` before any credential is checked (anything with an `Authorization` header or pairing secret, new pairing requests, admin and account cookies); loopback and private addresses (10/8, 172.16/12, 192.168/16, 100.64/10, link-local, IPv6 ULA) always work, and so does any request a trusted proxy (`TRELLIS_SYNC_TRUST_PROXY`) does not mark `X-Forwarded-Proto: http`. A non-loopback plain-http listener without a trusted proxy or an https public URL logs a warning at start-up either way. Lab use only. |
| `TRELLIS_SYNC_SIG_V1` | off for a new data directory, on for an existing one | Signed answers in the older v1 form for clients that do not ask for v2 (`X-Trellis-Sig-Version: 2`). `off`: such answers go out unsigned (the app and the `trellis` command line always ask for v2; a client that checks signatures refuses an unsigned answer); `on`: v1 for them, as before. Unset, it is decided once per data directory and kept in `DATA_DIR/_transport.json`: off for a new one, on for one that already holds data. |
| `TRELLIS_SYNC_REQUIRE_PROOF` | `enrolled` | Device proofs (docs/SECURITY-MODEL.md "5h"). `enrolled`: a device credential bound to a device key works only with an `X-Trellis-Proof` made by that key; `all`: also refuses full-library credentials without a key (configured token, setup key, phrase sign-in, unbound devices) except to register a device or bind a key, so every device must be paired or bound first, and CalDAV with a password (HTTP Basic, which carries no proof) is refused (`401 proof_required`); `off`: proofs are ignored. API, capture, member and connection tokens are bearer by design under every setting. |
| `TRELLIS_SYNC_PROOF_WINDOW_S` | 120 | How far a proof's time may be from the server's, in seconds (30–900). Each proof's nonce is accepted once inside the window. |
| `TRELLIS_SYNC_SERVER_KEY_FILE` | `DATA_DIR/_server-key.json` | The server's identity key (made on first start, mode 0600). In a cluster or with a warm standby, point every node at one shared copy so devices see one identity; keep it outside the data directory to keep it out of data backups. Required on a cluster node (it refuses to start without it, or when the file is missing): make the file once with `trellis-sync-server key init --file FILE`. |
| `TRELLIS_SYNC_WEB_CSP` | on | `off` serves the web app's pages without their Content-Security-Policy (troubleshooting only; the API's own headers stay). |
| `TRELLIS_SYNC_TRUST_PROXY` | off | Trust `X-Forwarded-For`, `-Proto` and `-Host`. Enable it only when the proxy is the server's only peer. `1` (or `true`): one proxy, the client is the rightmost X-Forwarded-For entry; a number N: N proxies in a row (the N-th entry from the right). Entries left of that are written by the client and ignored. |
| `TRELLIS_SYNC_UPSTREAM_IDS` | off | `1` (with `TRELLIS_SYNC_TRUST_PROXY`): the proxy in front sets its own `X-Request-Id` and trace context, overwriting a client's; its id is logged as `upstream_rid` (16–64 characters of `[A-Za-z0-9_-]` only) and its `traceparent` continued. The request id itself is always the server's own. |
| `TRELLIS_SYNC_BROKER_PSK` | none | Same value as OmniProject's `BROKER_PSK`. Enables PSK envelopes, request-signature checks and response signing. |
| `TRELLIS_SYNC_BROKER_REQUIRE_SIG` | off | Reject unsigned broker calls (OmniProject's `BROKER_REQUIRE_SIG` counterpart). |
| `TZ` | system | Time zone for quick-add dates ("tomorrow 5pm"), recurrence and the completion log. Trellis dates are wall-clock values. |
| `TRELLIS_SYNC_WEB_DIR` | `./web` (Docker), else `../dist/web-pwa` or `../dist/web` | Static Trellis web build served at `/` (API, CalDAV, calendar, MCP and broker routes keep priority). `off` disables it. |
| `TRELLIS_SYNC_SMTP_HOST` / `_PORT` | none / 587 (465 with `_SECURE`) | SMTP server for e-mail reminders and digests. Without a host, e-mail is off and the e-mail routes answer `501`. |
| `TRELLIS_SYNC_SMTP_SECURE` | off | Implicit TLS (port 465). |
| `TRELLIS_SYNC_SMTP_STARTTLS` | `auto` | `auto` upgrades when the server offers STARTTLS, `require` insists, `off` never upgrades. With a user name set, `auto` and `require` never sign in over an unencrypted connection (a server that doesn't offer STARTTLS is refused); only `off` sends the password without TLS, for a relay on the same machine or a trusted network. |
| `TRELLIS_SYNC_SMTP_USER` / `TRELLIS_SYNC_SMTP_PASS` | none | AUTH PLAIN or AUTH LOGIN credentials. |
| `TRELLIS_SYNC_SMTP_FROM` | the user name, else `Trellis <trellis@localhost>` | Sender, e.g. `Trellis <trellis@example.com>`. |
| `TRELLIS_SYNC_SMTP_TLS_REJECT_UNAUTHORIZED` | on | `0` accepts self-signed SMTP certificates (local relays only). |
| `TRELLIS_SYNC_ICS_FETCH` | on | `off` turns off `GET /v1/fetch-ics` (calendar feeds fetched for the web app). |
| `TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS` | (none) | Comma-separated host names or addresses that `/v1/fetch-ics` may reach even though they are private (a calendar on your LAN). Public addresses never need it. |
| `TRELLIS_SYNC_ICS_FETCH_MAX_BYTES` / `TRELLIS_SYNC_ICS_FETCH_TIMEOUT_MS` | 5 MB / 10000 | Size and time limit for one calendar fetch. |
| `TRELLIS_SYNC_LINK_PREVIEW` | on | `off` turns off `GET /v1/link-preview` (title, description and image for the app's link cards; same SSRF rules and allow list as `/v1/fetch-ics`). |
| `TRELLIS_SYNC_PUBLISH` | on | `off` turns off publishing to the web (`/v1/publish`, `/p/<slug>`). |
| `TRELLIS_SYNC_PUBLISH_MAX_BYTES` | 6 MB | Largest published copy (a page with its inlined images, a view, a form). |
| `TRELLIS_SYNC_PUBLISH_MIN_FILL_MS` | 2500 | A public form answer sent sooner than this after the form was served is refused (anti-spam time trap). |
| `TRELLIS_SYNC_PUBLISH_VIEW_MAX` | 300 | Public page views per client IP per minute. |
| `TRELLIS_SYNC_FORM_POST_MAX` / `TRELLIS_SYNC_FORM_POST_FORM_MAX` | 5 / 100 | Form answers per IP per form per 10 minutes / per form per hour. |
| `TRELLIS_SYNC_UNSPLASH_KEY` | (none) | An Unsplash **Access Key**. With it, the app's theme and page-cover dialogs search Unsplash through `/v1/unsplash/…`, so users need no key of their own; the key never leaves the server. |
| `TRELLIS_SYNC_LIBREOFFICE` | (off) | Turns on `POST /v1/convert` (see [Document conversion](#document-conversion-libreoffice)): the absolute path of a `soffice` binary, or `auto` to look for one on `PATH` and in the usual install places. Unset, `off` or a path that is not an executable file: conversion stays off. |
| `TRELLIS_SYNC_CONVERT_MAX_BYTES` / `TRELLIS_SYNC_CONVERT_MAX_OUTPUT_BYTES` | 20 MB / 100 MB | Largest ODF upload (`413` past it) and largest converted file the server returns. |
| `TRELLIS_SYNC_CONVERT_TIMEOUT_MS` | 60000 | Wall-clock limit per conversion; past it the soffice process group is killed and the request gets `504`. |
| `TRELLIS_SYNC_CONVERT_CONCURRENCY` / `TRELLIS_SYNC_CONVERT_QUEUE` | 2 / 8 | soffice runs at once, and requests that may wait for one (`503` with `Retry-After` past that). |
| `TRELLIS_SYNC_CONVERT_RATE_MAX` / `TRELLIS_SYNC_CONVERT_RATE_WINDOW_MS` | 10 / 60000 | Conversions per token per window (`429`); `0` = no limit. |
| `TRELLIS_SYNC_CONVERT_TMP` | the OS temp directory | Where each run's private directory (`trellis-convert-*`, mode 0700) is made; removed after every run, stale ones at start-up. |
| `TRELLIS_SYNC_CONVERT_SANDBOX` | `auto` | The filesystem / network sandbox soffice runs in (see [Document conversion](#document-conversion-libreoffice)): `auto` (bubblewrap, else `unshare`, whichever runs at start-up), `bwrap`, `unshare` or `off`. Linux only. |
| `TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED` | (off) | `1`: when no sandbox works, conversion stays off (an error at start-up) instead of running soffice unsandboxed with a warning. |
| `TRELLIS_SYNC_CONVERT_SANDBOX_BIND` | (none) | Extra read-only paths soffice may see, separated by `:` (absolute only): a LibreOffice installed outside `/usr` and `/opt/…/program` is added by itself; extra fonts under `/srv/fonts`, say. Never `/`, `/tmp` or anything inside the data directory. |
| `TRELLIS_SYNC_AUDIT_MAX_BYTES` / `TRELLIS_SYNC_AUDIT_KEEP` | 10 MB / 5 | `DATA_DIR/_audit.log` is rotated past this size (`_audit.log.1` … `.N`, the oldest dropped); `KEEP` older files are kept (`0` = none). `MAX_BYTES` `0` = no cap. The hash chain goes on across files (see [Audit log](#audit-log)). |
| `TRELLIS_SYNC_ROLE` | `primary` | `standby` runs this process as a warm standby of `TRELLIS_SYNC_REPLICA_FROM`: it copies the primary's data directory, answers clients `503 standby` and runs no background jobs ([Warm standby](#warm-standby)). Unset or `primary`: today's behaviour. |
| `TRELLIS_SYNC_REPLICA_TOKEN` | (none: replication off) | The shared secret of the replication API (`/v1/replica/*`), at least 32 characters, the same on the primary and the standby. Unset on a primary: the API answers 404. |
| `TRELLIS_SYNC_REPLICA_FROM` | (none) | On a standby: the primary's base URL (`https://…`; plain http only to loopback or with `TRELLIS_SYNC_REPLICA_ALLOW_HTTP`). |
| `TRELLIS_SYNC_REPLICA_ALLOW_HTTP` | off | `1` allows the replication API and `TRELLIS_SYNC_REPLICA_FROM` / `TRELLIS_SYNC_PEER` over plain http to a host that is not loopback (a private network without TLS). |
| `TRELLIS_SYNC_PRIMARY_URL` | (none) | On a standby: the public URL of the primary, named in its `503 standby` answers so clients and operators know where to go. |
| `TRELLIS_SYNC_PEER` | (none) | The other server of the pair. A primary checks it at start and every `TRELLIS_SYNC_PEER_CHECK_MS`; when the peer is a primary with a higher epoch, this one fences itself (`503 fenced`). |
| `TRELLIS_SYNC_PEER_CHECK_MS` | 15000 | How often a primary asks its peer's `/v1/health`. |
| `TRELLIS_SYNC_WITNESS_URL` | (none: no arbiter) | The witness (`trellis-sync-server witness`) that grants the pair's write lease; set on both servers. A primary then takes writes only while it holds the lease (else `503 standby`, reason `no_lease`) and a promotion needs the witness's grant ([Witness](../docs/OPERATIONS.md#witness-write-lease)). Unset: the pair as before, without an arbiter. |
| `TRELLIS_SYNC_WITNESS_TOKEN` | (none) | The secret the two servers and the witness share, 32 to 512 characters; required with `TRELLIS_SYNC_WITNESS_URL` and by `trellis-sync-server witness`. |
| `TRELLIS_SYNC_WITNESS_LEASE_MS` | 10000 | The write lease's length (1000 to 120000); renewed every third of it, and counted by the holder for 80 % of it from the request's send time. |
| `TRELLIS_WITNESS_PORT` | 8789 | `trellis-sync-server witness`: its port. |
| `TRELLIS_WITNESS_HOST` | `0.0.0.0` | `trellis-sync-server witness`: its listen address. |
| `TRELLIS_WITNESS_DATA_DIR` | `./witness-data` | `trellis-sync-server witness`: the folder of its lease state (`witness.json`: epoch and holder). |
| `TRELLIS_SYNC_REPLICA_RING` | 10000 | Changes the primary keeps in memory for standbys; a standby further behind does a full resync. |
| `TRELLIS_NODE_ID` | (none: not in a cluster) | Runs this server as a node of a cluster (docs/OPERATIONS.md "Cluster"): its id in the node map (a-z, 0-9, -). Needs `TRELLIS_PROXY_NODE_TOKEN`. |
| `TRELLIS_NODE_CONTROL_URL` | (none) | A node's control node address (map changes, placements, the move protocol's map checks). |
| `TRELLIS_PROXY_NODE_TOKEN` | (none) | The shared secret of proxies, nodes and the control node, 32 to 512 characters; sent as X-Trellis-Node-Token or Bearer, only over TLS or from a private address. |
| `TRELLIS_CLUSTER_PAUSE_MS` | 5000 | A move's write pause on the source: a request waits at most this long, then gets 503 + Retry-After: 1. |
| `TRELLIS_CLUSTER_GRACE_MS` | 86400000 | How long a node keeps the read-only old copy of a library that moved away before deleting it. |
| `TRELLIS_CLUSTER_MAP_POLL_MS` | 5000 | A node's retry delay for the control node's map long poll. |
| `TRELLIS_CLUSTER_CONTROL_BREAKER_MS` | 5000 | After a failed control-node call (shared limits, abuse checks), a node decides locally this long without asking, then lets one call through as a probe (`0` = no circuit breaker). |
| `TRELLIS_CLUSTER_ALLOW_HTTP` | off | `1` accepts the node token over plain http from any address (default: TLS, or a loopback / private address). |
| `TRELLIS_CLUSTER_CA_FILE` | (none) | PEM with the CA of https node, proxy and control addresses inside the cluster. |
| `TRELLIS_CLUSTER_CONTROL_URL` | `http://127.0.0.1:8788` | The control node the `trellis-sync-server cluster …` commands talk to. |
| `TRELLIS_BUS` | `memory` | The [message bus](../docs/OPERATIONS.md#message-bus): `memory` (in-process, no broker; the default), `amqp` (RabbitMQ), `kafka`, or `hybrid` (jobs and broadcasts on RabbitMQ, log events on Kafka). Any other value refuses to start. |
| `TRELLIS_BUS_KEY` | (none) | Needed for any broker mode (or `TRELLIS_BUS_KEY_FILE`): 32 to 512 characters, the same on every process. Signs every message (HMAC-SHA256) and seals jobs (AES-256-GCM). |
| `TRELLIS_BUS_KEY_PREVIOUS` | (none) | The key before a rotation (or `_FILE`): still accepted for verifying and opening, never used to send. |
| `TRELLIS_AMQP_URL` | (none) | RabbitMQ address for `amqp` / `hybrid` (or `TRELLIS_AMQP_URL_FILE`): `amqps://user:pass@host:5671/vhost`; plain `amqp://` only to a loopback address or with `TRELLIS_BUS_ALLOW_PLAINTEXT=1`. |
| `TRELLIS_KAFKA_BROKERS` | (none) | Kafka bootstrap brokers for `kafka` / `hybrid`, `host:port` comma-separated. |
| `TRELLIS_KAFKA_CLIENT_ID` | `trellis-sync` | The client id this process gives Kafka. |
| `TRELLIS_KAFKA_TLS` | TLS unless every broker is loopback | `1` / `0`: TLS to the Kafka brokers. `0` off loopback also needs `TRELLIS_BUS_ALLOW_PLAINTEXT=1`. |
| `TRELLIS_KAFKA_SASL_MECHANISM` | (none) | `plain`, `scram-sha-256` or `scram-sha-512`, with `TRELLIS_KAFKA_SASL_USERNAME` and `TRELLIS_KAFKA_SASL_PASSWORD` (or `_FILE`). PLAIN needs TLS off loopback. |
| `TRELLIS_KAFKA_SASL_USERNAME` | (none) | Kafka SASL user name. |
| `TRELLIS_KAFKA_SASL_PASSWORD` | (none) | Kafka SASL password (or `TRELLIS_KAFKA_SASL_PASSWORD_FILE`); masked in logs. |
| `TRELLIS_BUS_CA_FILE` | (none) | PEM with the CA of the broker's TLS certificate (RabbitMQ and Kafka). |
| `TRELLIS_BUS_ALLOW_PLAINTEXT` | off | `1` allows plain TCP to a broker that is not on a loopback address (a lab only). |
| `TRELLIS_BUS_MAX_MESSAGE_BYTES` | 262144 | Largest message the bus sends or accepts; larger ones are refused before the signature check. |
| `TRELLIS_BUS_MAX_AGE_MS` | 86400000 | A job or broadcast older than this (or more than 5 minutes in the future) is refused as a replay; log events are exempt. |
| `TRELLIS_BUS_RETRY_ATTEMPTS` | 5 | Attempts of a failing handler before the message is dead-lettered (RabbitMQ: the broker's `<queue>.dlq`; Kafka: `<topic>.dlq`; broadcasts are dropped). |
| `TRELLIS_BUS_RETRY_BASE_MS` | 1000 | First retry delay of a failing handler; doubles each time, with ±20 % jitter. |
| `TRELLIS_BUS_RETRY_MAX_MS` | 60000 | Longest retry delay of a failing handler. |
| `TRELLIS_BUS_CONCURRENCY` | 4 | Messages one subscription handles at once (the prefetch). |
| `TRELLIS_BUS_DEDUP_SIZE` | 10000 | Message ids each subscription remembers to drop redeliveries. |
| `TRELLIS_BUS_OUTBOX_MAX_ENTRIES` | 50000 | Messages the outbox (`DATA_DIR/_bus-outbox.log`) holds while the broker is away; when full, requests that queue a job get 503 and events are dropped. |
| `TRELLIS_BUS_OUTBOX_MAX_BYTES` | 67108864 | Bytes the outbox holds while the broker is away (same behaviour when full). |
| `TRELLIS_SYNC_SECRETS_JOURNAL_MIN` | 5000 | From this many secrets on, secret changes are appended to `_secrets.journal` instead of rewriting `_secrets.json`. |
| `TRELLIS_SYNC_LIBRARY_CACHE_MB` | 256 | Memory (MB) for the libraries kept in memory after a write, so the next small write serialises and diffs only the records it changes (data.json is still written whole). A library is charged about twice its data.json size; the least recently used go first; `0` turns it off. |
| `TRELLIS_SYNC_EVENTS_MAX` | 1000 | Open event streams (`GET /v1/events`, live updates) per server process; past it 503. A cluster node sized as in docs/CAPACITY.md takes 10000 or more (raise the open-file limit with it). |
| `UV_THREADPOOL_SIZE` | 16 | Threads for file reads, fsync and crypto (Node default 4, too few for many libraries: docs/CAPACITY.md). |
| `TRELLIS_PROXY_MAP` | (none) | The routing proxy's node map: a JSON file's path, or `control` (fetched from the control node). |
| `TRELLIS_PROXY_CONTROL_URL` | (none) | The control node address(es) for the proxy, comma-separated (the one whose /ready answers 200 leads). |
| `TRELLIS_PROXY_TRUSTED_HOPS` | 0 | How many proxies in front of the routing proxy append to X-Forwarded-For (0: the socket address is the client). |
| `TRELLIS_PROXY_UPSTREAM_IDS` | off | `1` (with `TRELLIS_PROXY_TRUSTED_HOPS`): the proxy in front sets its own `X-Request-Id` and trace context; the routing proxy passes the id to the node as `X-Trellis-Upstream-Id` (logged as `upstream_rid`) and the `traceparent` / `tracestate` on. Off: both are dropped and every request id is the proxy's own. |
| `TRELLIS_PROXY_WITH_CONTROL` | off | `1` runs the control node inside the proxy process (port `TRELLIS_CONTROL_PORT`, loopback). |
| `TRELLIS_PROXY_HOST` | `0.0.0.0` | The proxy's listen address (port: `PORT`, default 8787). |
| `TRELLIS_PROXY_INDEX` | `follow` | `lookup`: the proxy follows no secret index and caches what its lookups answer (less memory). |
| `TRELLIS_PROXY_MAX_BODY` | 67108864 | Largest request body the proxy forwards (413 past it). |
| `TRELLIS_PROXY_UPSTREAM_TIMEOUT_MS` | 60000 | Time a node has to answer through the proxy (event streams are exempt once open). |
| `TRELLIS_PROXY_AUTH_FAIL_MAX` | 50 | Failed sign-ins per client address per window at the proxy, then 429. |
| `TRELLIS_PROXY_UNKNOWN_MAX` | 30 | Tokens no node knows, per client address per window, then 429. |
| `TRELLIS_PROXY_LIMIT_WINDOW_MS` | 900000 | The window of the two proxy limits above. |
| `TRELLIS_PROXY_HEALTH_MS` | 2000 | How often the proxy checks each node's and standby's /ready. |
| `TRELLIS_PROXY_MAP_POLL_MS` | 2000 | The proxy's retry delay for the control node's map long poll. |
| `TRELLIS_PROXY_MAX_SOCKETS` | 1024 | Keep-alive connections per node from one proxy. |
| `TRELLIS_SHUTDOWN_GRACE_MS` | 20000 | On SIGTERM the proxy and the control node finish requests and moves in flight within this time, then exit 0. |
| `TRELLIS_CONTROL_DATA_DIR` | `./control-data` | The control node's folder: map.json, map.log, moves.json, administrators, its audit log, the file lock. |
| `TRELLIS_CONTROL_PORT` | 8788 | The control node's port (`trellis-sync-server control` also takes `PORT`). |
| `TRELLIS_CONTROL_HOST` | `0.0.0.0` | The control node's listen address. |
| `TRELLIS_CONTROL_LOCK` | `file` | Leadership lock: `file` (one folder) or `k8s-lease` (a Kubernetes Lease through the service account). |
| `TRELLIS_CONTROL_LEASE_NAME` | `trellis-control` | The Lease's name with `k8s-lease`. |
| `TRELLIS_CONTROL_LOCK_TTL_MS` | 15000 | The lock's lifetime; renewed every third of it. |
| `TRELLIS_CONTROL_ID` | the host name | This replica's id in the lock (a random suffix is added). |
| `TRELLIS_CONTROL_ADVERTISE_URL` | `http://127.0.0.1:<port>` | The address other control replicas reach this one at (the follower mirror). |
| `TRELLIS_CONTROL_MOVE_GAP_MS` | 2000 | Pause between two moves (moves run one at a time). |
| `TRELLIS_CONTROL_COPY_TIMEOUT_MS` | 3600000 | How long a move's first copy may take before the move is aborted. |
| `TRELLIS_CONTROL_REBALANCE_MIN_MS` | 60000 | At most one `cluster rebalance` per this period. |
| `TRELLIS_CONTROL_HEALTH_MS` | 2000 | How often the control node checks the nodes' /ready. |
| `TRELLIS_CONTROL_LIMITS_SNAPSHOT_MS` | 5000 | How often the control leader writes the shared limit counts and abuse windows to `_shared-limits.json`, so a new leader starts from them (`0` = never). |
| `TRELLIS_K8S_API` / `TRELLIS_K8S_TOKEN_FILE` / `TRELLIS_K8S_CA_FILE` / `TRELLIS_K8S_NAMESPACE_FILE` | the in-cluster API and service account files | Overrides of the Kubernetes API address and the mounted service account files (tests). |
| `KUBERNETES_SERVICE_HOST` / `KUBERNETES_SERVICE_PORT` | set by Kubernetes | The in-cluster API address the Lease lock uses. |
| `HOSTNAME` | set by the system | The default control replica id. |
| `TRELLIS_SYNC_REPLICA_SCAN_MS` | 60000 | How often the primary scans the data directory for changes no writer reported (`0` = never). |
| `TRELLIS_SYNC_REPLICA_RECONCILE_MS` | 1800000 | How often a standby compares its whole copy with the primary's manifest (`0` = only at start). |
| `TRELLIS_SYNC_READY_TIMEOUT_MS` | 2000 | Time the `/ready` probe write may take before the answer is `503 disk`. |
| `TRELLIS_SHUTDOWN_GRACE_MS` | 20000 | How long a `SIGTERM` / `SIGINT` drain waits for open requests before cutting them (at most 600000). `/ready` answers `503 draining` at once, live-update streams get a reconnect hint, background jobs stop; the process exits 0. A second signal exits at once. Keep the orchestrator's grace (Compose `stop_grace_period`, Kubernetes `terminationGracePeriodSeconds`) longer. |
| `TRELLIS_METRICS` | off | `1` starts a Prometheus metrics listener (`GET /metrics`, text format 0.0.4) on its own address, never on the API port. Metric names and labels: [docs/OPERATIONS.md "Metrics"](../docs/OPERATIONS.md#metrics). |
| `TRELLIS_METRICS_ADDR` | `127.0.0.1:9464` | Address of the metrics listener (`host:port`). Anything but loopback needs a metrics token, or the server refuses to start. |
| `TRELLIS_METRICS_TOKEN` | (none) | Bearer token Prometheus must send (at least 16 characters); compared in constant time. Prefer `TRELLIS_METRICS_TOKEN_FILE`. |
| `TRELLIS_METRICS_TOKEN_FILE` | (none) | File holding the metrics token (a Docker / Kubernetes secret). |
| `TRELLIS_METRICS_AUDIT_VERIFY_MS` | 900000 | How often the metrics module verifies the audit log's hash chain (`trellis_audit_chain_ok`). |
| `TRELLIS_OTLP_TRACES_URL` | (none: tracing off) | OTLP/HTTP JSON endpoint for request traces (e.g. `http://otel-collector:4318/v1/traces`); http or https, no credentials in the URL. Spans carry only the method, the route group and the status. |
| `TRELLIS_OTLP_TRACES_SAMPLE` | 0.1 | Share of requests traced (0 to 1). A trusted proxy's `traceparent` keeps its sampling decision. |
| `TRELLIS_OTLP_TRACES_AUTH_FILE` | (none) | File whose content is sent as the `Authorization` header to the trace endpoint. |
| `TRELLIS_HEALTHCHECK_PORT` / `TRELLIS_HEALTHCHECK_PATH` | `PORT` / `/ready` | What the image's health check (`src/healthcheck.js`) asks on 127.0.0.1: 200 is healthy, and so is a standby's `503 standby`. |
| `TRELLIS_SYNC_ADMIN_ALLOW_HTTP` | off | `1` allows administrator sign-in at `/admin` over plain http to a host that is not loopback (a trusted network without TLS). Off: such sign-ins are refused with `https_required`. |
| `TRELLIS_SYNC_ADMIN_ISSUER` | `Trellis sync` | The name authenticator apps show for this server's TOTP entry (also the WebAuthn relying-party name for passkeys). |
| `TRELLIS_SYNC_ADMIN_RP_ID` | the host name of `TRELLIS_SYNC_PUBLIC_URL` (never the request's Host) | The WebAuthn RP id of administrator passkeys: a domain name, never an IP address (open `/admin` by name, or `localhost`). Set it when the page is reached under several names; a passkey works only under its RP id and its subdomains. |
| `TRELLIS_SYNC_ADMIN_ORIGIN` | the public URL's origin (without a public URL: only a loopback address's own, for development; else passkeys are off) | Page origins accepted for passkey ceremonies, comma-separated (e.g. `https://sync.example.org`). |
| `TRELLIS_SYNC_ADMIN_PASSKEY_UV` | `required` | `preferred` also accepts security keys without a PIN or biometrics (user verification missing is recorded); default `required`. |
| `TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT` | off | `1`: administrators must use a passkey or security key: TOTP is refused once they have one, and without one TOTP only opens passkey enrolment. Recovery codes stay a break-glass path (Account tab only, audited). The admin page can also switch this on as a server setting. |
| `TRELLIS_SYNC_OIDC_ISSUER` | none | Single sign-on for administrators: the identity provider's issuer URL (https; discovery at `<issuer>/.well-known/openid-configuration`). Off while unset. |
| `TRELLIS_SYNC_OIDC_CLIENT_ID` | none | The client id registered with the identity provider (required with the issuer). |
| `TRELLIS_SYNC_OIDC_CLIENT_SECRET` | none | The client secret, sent as `client_secret_post`; leave unset for a public client (PKCE protects the code either way). |
| `TRELLIS_SYNC_OIDC_REDIRECT_URL` | `<public URL>/admin/oidc/callback` | The redirect URL registered with the provider. |
| `TRELLIS_SYNC_OIDC_ALLOWED` | none | Subjects (`sub`) or verified e-mail addresses allowed to administer, comma-separated. Empty: nobody can sign in with single sign-on. |
| `TRELLIS_SYNC_OIDC_SCOPES` | `openid email profile` | The scopes asked for. |
| `TRELLIS_SYNC_OIDC_TRUST_MFA` | off | `1`: a single sign-on counts as both factors (your provider enforces MFA). Off: TOTP is still set up and asked after the provider signs you in. |
| `TRELLIS_SYNC_OIDC_REQUIRE_AMR` | none | Authentication methods (`amr`, RFC 8176) the ID token must include one of, comma-separated (e.g. `hwk,swk,phr,phrh`). Unset and `TRELLIS_SYNC_OIDC_REQUIRE_ACR` unset: no check, except that with `TRELLIS_SYNC_OIDC_TRUST_MFA=1` and phishing-resistant MFA required, `amr` must include `hwk`, `swk`, `phr` or `phrh`. |
| `TRELLIS_SYNC_OIDC_REQUIRE_ACR` | none | Accepted `acr` values, comma-separated; also sent to the provider as `acr_values`. |
| `TRELLIS_SYNC_OIDC_PRESET` | none | Fills in what an identity provider expects for administrator sign-in, unless the matching variable is set. Suites: `keycloak`, `nextcloud` or `proconnect` (scopes, required `acr`, claims request; docs/integrations/opendesk-lasuite.md). Government: `govuk-one-login`, `govuk-one-login-integration`, `eu-login`, `eu-login-acceptance`, `franceconnect`, `franceconnect-integration`, `bundid`, `keycloak-broker` or `spid-cie-broker`. See [docs/integrations/government-uk.md](../docs/integrations/government-uk.md) and [government-eu.md](../docs/integrations/government-eu.md). |
| `TRELLIS_SYNC_OIDC_CLAIMS` | none | A JSON claims request (OpenID Connect Core 5.5), sent as the `claims` parameter; at most 2000 characters. |
| `TRELLIS_SYNC_NEXTCLOUD` | on | `0` turns off the Nextcloud / CalDAV accounts, chat notices (Talk, Matrix) and suite checklist routes. Nothing connects until a user adds an account. See docs/integrations/nextcloud.md. |
| `TRELLIS_SYNC_OIDC_CLIENT_AUTH` | from the preset, else `client_secret_post` | How the server authenticates to the provider's token endpoint: `client_secret_post`, `client_secret_basic`, `private_key_jwt` or `none`. |
| `TRELLIS_SYNC_OIDC_PRIVATE_KEY_FILE` | none | PEM file with the RSA or EC P-256 private key for `private_key_jwt` (its public half is published at `/admin/oidc/jwks.json`). |
| `TRELLIS_SYNC_OIDC_PRIVATE_KEY` | none | The same key as PEM text, when a file is not practical. |
| `TRELLIS_SYNC_OIDC_KEY_ID` | the key's RFC 7638 thumbprint | The `kid` of the signing key. |
| `TRELLIS_SYNC_OIDC_VTR` | `Cl.Cm` with a One Login preset | GOV.UK One Login vectors of trust, comma-separated; the ID token's `vot` must be one of them. |
| `TRELLIS_SYNC_OIDC_MIN_LOA` | none | The lowest eIDAS level of assurance accepted: `low`, `substantial` or `high`. |
| `TRELLIS_SYNC_OIDC_LOA_MAP` | none | Extra `acr value=level` pairs, comma-separated (for a broker's own values). |
| `TRELLIS_SYNC_OIDC_USERINFO` | on with a preset | `1` reads the provider's userinfo endpoint after sign-in (e-mail address, name); `0` does not. |
| `TRELLIS_SYNC_OIDC_UI_LOCALES` | none | Sent to the provider as `ui_locales` (e.g. `cy` for Welsh). |
| `TRELLIS_SYNC_OIDC_ALLOW_HOSTS` | none | Identity provider or broker hosts the server may reach although they are on a private network (a Keycloak inside your network). Both sign-in clients refuse a provider on a private address without it, a loopback one included. |
| `TRELLIS_SYNC_NOTIFY_API_KEY_FILE` | none | File holding a GOV.UK Notify API key; reminders, digests and text messages then go through Notify. See [docs/integrations/government-uk.md](../docs/integrations/government-uk.md). |
| `TRELLIS_SYNC_NOTIFY_API_KEY` | none | The GOV.UK Notify API key itself, when a file is not practical. |
| `TRELLIS_SYNC_NOTIFY_EMAIL_TEMPLATE_ID` | none | Notify e-mail template (placeholders `((subject))` and `((body))`); set, e-mail goes through Notify instead of SMTP. |
| `TRELLIS_SYNC_NOTIFY_DIGEST_EMAIL_TEMPLATE_ID` | the e-mail template | A separate Notify template for the daily digest e-mail. |
| `TRELLIS_SYNC_NOTIFY_SMS_TEMPLATE_ID` | none | Notify text message template (placeholder `((body))`); turns on SMS reminders and digests. |
| `TRELLIS_SYNC_NOTIFY_DIGEST_SMS_TEMPLATE_ID` | the SMS template | A separate Notify template for the SMS digest. |
| `TRELLIS_SYNC_NOTIFY_BASE_URL` | `https://api.notifications.service.gov.uk` | The Notify API address (for a local fake in tests). |
| `TRELLIS_SYNC_NOTIFY_ALLOW_HOSTS` | none | Notify hosts the server may reach although private (a fake or proxy on your network). |
| `TRELLIS_SYNC_PUBLIC_API` | off | `1` turns on the public, versioned API at `/api/v1` with personal access tokens. See [docs/api/README.md](../docs/api/README.md). |
| `TRELLIS_SYNC_API_RATE_MAX` | `600` | Public API requests per token per rate window (`0` = only the general per-token limit). |
| `TRELLIS_SYNC_API_CORS_ORIGINS` | none | Browser origins allowed to call `/api/v1`, comma-separated, exact matches (`*` is ignored). |
| `TRELLIS_SYNC_HOOK_DISABLE_AFTER` | `3` | Outgoing webhooks are turned off after this many deliveries in a row gave up (`0` = never). |
| `TRELLIS_SYNC_OUTGOING_HOSTS` | (any public host) | The only hosts this server may contact for a library, separated by commas: `api.github.com`, `*.googleapis.com`. It covers webhooks, integrations, calendar feeds, link previews, mail folders, Web Push and sign-in providers, so list the push services too (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, `*.notify.windows.com`). A private host needs its own allow list as well. The mail relay, message bus and standby named in this table are not limited by it. |
| `TRELLIS_SYNC_HOOK_ALLOW_HOSTS` | (none) | Host names or addresses that outgoing webhooks, the Slack digest and Web Push endpoints may use even when private or plain `http://` (a receiver on your LAN). Every other address must resolve only to public addresses: the server resolves the name when the address is saved and again on every delivery, connects only to the address it checked, and never follows redirects. See [docs/automation.md](../docs/automation.md). |
| `TRELLIS_SYNC_GOOGLE_CLIENT_ID`, `TRELLIS_SYNC_GOOGLE_CLIENT_SECRET` | (none) | A Google OAuth *Web application* client for the web page's Google Calendar and Google Tasks two-way sync. With both set, `POST /v1/oauth/google/token` (full sync tokens only) exchanges the page's authorization code + PKCE verifier, and later its refresh token, adding the secret, which never leaves the server; the server stores no Google token. `TRELLIS_SYNC_GOOGLE_TOKEN_URL` overrides Google's token endpoint (tests). See [docs/google-calendar.md](../docs/google-calendar.md) and [docs/google-tasks.md](../docs/google-tasks.md); the relay passes whatever scopes the page's sign-in asked for (Calendar, and Tasks once the user allows it) and keeps no token. |
| `TRELLIS_SYNC_MS_CLIENT_ID`, `TRELLIS_SYNC_MS_CLIENT_SECRET` | (none) | An Entra ID app registration (Web) for the Microsoft 365 connection the server holds (Outlook calendar, OneDrive / SharePoint links, To Do push); off until both are set. See [docs/integrations/microsoft-365.md](../docs/integrations/microsoft-365.md). |
| `TRELLIS_SYNC_MS_TENANT` | `organizations` | The tenant segment of the Microsoft sign-in: your tenant id for a single-tenant app, `organizations` for a multitenant one. |
| `TRELLIS_SYNC_MS_TENANTS` | (none) | Tenant ids allowed to connect Microsoft 365, comma-separated (checked against the sign-in's `tid`); empty: any tenant the app registration accepts. |
| `TRELLIS_SYNC_MS_AUTHORITY`, `TRELLIS_SYNC_MS_GRAPH_URL` | Microsoft's | Overrides of the Microsoft login and Graph addresses (tests use local fakes). |
| `TRELLIS_SYNC_GOOGLE_AUTH_URL`, `TRELLIS_SYNC_GOOGLE_API_URL` | Google's | Overrides of Google's authorization and API addresses (tests use local fakes). |
| `TRELLIS_SYNC_GOOGLE_GMAIL_SCOPE` | `metadata` | `readonly`: the Google Workspace connection asks for `gmail.readonly` instead of `gmail.metadata` (both restricted scopes). See [docs/integrations/google-workspace.md](../docs/integrations/google-workspace.md). |
| `TRELLIS_SYNC_GOOGLE_HOSTED_DOMAIN` | (none) | Only Google accounts of this Workspace domain may connect Google Workspace (userinfo `hd`). |
| `TRELLIS_SYNC_OIDC_TENANTS` | (none) | Admin sign-in with a multitenant Entra issuer: the tenant ids whose ID tokens are accepted, comma-separated. |
| `TRELLIS_SYNC_OIDC_HOSTED_DOMAIN` | (none) | Admin sign-in with Google: sent as `hd` and required in the ID token's `hd` claim. |
| `TRELLIS_SYNC_SOURCE_ALLOW_HOSTS` | (none) | Host names or addresses that task-source base URLs (a self-hosted Jira, GitLab, Gitea, Redmine, OpenProject …) may use even when they are on a private network. Every other base URL must resolve only to public addresses; it is checked when saved, on every request and on every redirect hop. |
| `TRELLIS_SYNC_VAPID_SUBJECT` | `mailto:trellis@<public host>` | Contact sent to push services in the VAPID token. |
| `TRELLIS_SYNC_VAPID_PUBLIC_KEY` / `TRELLIS_SYNC_VAPID_PRIVATE_KEY` | generated | Web Push key pair (base64url P-256). By default the server makes one on first use and keeps it in `DATA_DIR/_vapid.json`; changing it signs every device out of push. |
| `TRELLIS_SYNC_INTEGRATIONS_TICK_MS` | 60000 | How often the scheduler checks reminders, digests and scheduled source syncs (`0` turns the scheduler off). |
| `TRELLIS_SYNC_SPACES` | off | `1` turns on [shared spaces](#shared-spaces): `/v1/spaces…`, `POST /v1/join` and member tokens. Off, those routes answer as if they did not exist (`404`, or `401` for `/v1/join`) and member tokens are unknown tokens. |
| `TRELLIS_SYNC_SPACE_CREATORS` | every server token | Comma-separated sha256 hex digests of the server tokens that may create spaces. |
| `TRELLIS_SYNC_SPACES_MAX` / `TRELLIS_SYNC_SPACE_MAX_MEMBERS` | 20 / 50 | Spaces one server token may create; members (active and pending) per space. |
| `TRELLIS_SYNC_INVITE_MAX_TTL` / `TRELLIS_SYNC_INVITE_DEFAULT_TTL` | 604800 / 172800 | The longest lifetime of a space invite, and the lifetime when none is asked for (seconds: 7 days / 48 hours). |
| `TRELLIS_SYNC_JOIN_FAILURE_MAX` / `TRELLIS_SYNC_JOIN_FAILURE_SPACE_MAX` | 10 / 50 | Failed `POST /v1/join` attempts per client IP / per space in each `TRELLIS_SYNC_RATE_WINDOW_MS`; past either every join from there (even with a valid secret) is `429`. Failed joins also count toward `TRELLIS_SYNC_AUTH_FAILURE_MAX`. |
| `TRELLIS_SYNC_LIVE` | on with spaces | The [live channel](#live-channel-of-shared-spaces) of shared spaces (`/v1/live`: presence, cursors, "changed" nudges). `0` turns it off (`404`; the apps fall back to their periodic sync). Nothing without `TRELLIS_SYNC_SPACES=1`. |
| `TRELLIS_SYNC_LIVE_MAX_SUBS` / `TRELLIS_SYNC_LIVE_RATE` | 200 / 20 | Open live streams per server process (`503` beyond); live messages per second per member token (a burst of twice that; `429 live_rate` beyond). |
| `TRELLIS_SYNC_LIVE_MAX_SUBS_TENANT` | a quarter of `TRELLIS_SYNC_LIVE_MAX_SUBS`, at least 64 | Open live streams of the spaces one library (server token or account) created (`503 live_tenant_streams` beyond), so one tenant cannot take every stream of a shared server. |
| `TRELLIS_SYNC_CHAT_RATE` / `TRELLIS_SYNC_NOTIFY_RATE` | 30 / 60 | Chat operations / mention notices (each recipient counts) per member token per minute in a shared space (`429 collab_rate` beyond; "Collaboration in shared spaces" below). |
| `TRELLIS_SYNC_LIVE_OP_RATE` | 30 | Live co-editing messages (`op`, `sync`; step S7) per second per member token, a budget of their own next to `TRELLIS_SYNC_LIVE_RATE` (a burst of twice that; `429 live_rate` beyond). The app sends at most one op batch per 50 ms while someone types. |
| `TRELLIS_SYNC_MAX_DEVICES` | 100 | Devices per library ([Devices](#devices); `409` beyond). |
| `TRELLIS_SYNC_LEGACY_TOKEN_DAYS` | 0 (no limit) | Days that tokens tied to no device and made before this version first started (API, capture, calendar, MCP, broker, e-mail-in, hook and connection tokens, linked space memberships) keep working; counted from that first start (`DATA_DIR/_untied-tokens.json`). Settings → Sync → Devices lists them with the date, Keep and Revoke ([Devices](#devices)). 0: they keep working; they are still listed and can be revoked. |
| `TRELLIS_SYNC_PAIR_RATE_MAX` / `TRELLIS_SYNC_PAIR_CLAIM_FAIL_MAX` / `TRELLIS_SYNC_PAIR_TTL_MS` | 10 / 10 / 600000 | New pairing requests per client IP, and wrong pairing codes per library, in each `TRELLIS_SYNC_RATE_WINDOW_MS` (`429` beyond; reaching the wrong-code limit locks the library's pairing, see `TRELLIS_SYNC_PAIR_LOCK_STEPS`; wrong codes also count toward `TRELLIS_SYNC_AUTH_FAILURE_MAX`); how long a pairing request lives (10 minutes). |
| `TRELLIS_SYNC_PAIR_READD_MAX` / `TRELLIS_SYNC_PAIR_PENDING_PER_IP` / `TRELLIS_SYNC_PAIR_MAX_PENDING` | 5 / 5 / 500 | "Add me again" pairing requests (with `prev`) per client IP per hour; open pairing requests per client IP; open pairing requests on the whole server (`503` with `Retry-After` past it). |
| `TRELLIS_SYNC_PAIR_POLL_MAX` / `TRELLIS_SYNC_PAIR_STEP_MAX` / `TRELLIS_SYNC_PAIR_SECRET_FAIL_MAX` | 30 / 10 / 5 | Status reads (one every 2 s) and protocol steps per pairing request and side per minute; wrong `X-Pair-Secret` values that cancel a request. |
| `TRELLIS_SYNC_PAIR_CLAIM_MAX` / `TRELLIS_SYNC_PAIR_PENDING_PER_LIBRARY` / `TRELLIS_SYNC_PAIR_LIBRARY_HOURLY` | 20 / 3 / 20 | Claims (right or wrong codes) per library in each rate window; claimed pairing requests in progress per library; claims per library per hour. |
| `TRELLIS_SYNC_PAIR_LOCK_STEPS` / `TRELLIS_SYNC_PAIR_LIMITER_KEYS` | 60,300,900,3600 / 10000 | How long (seconds) the library's pairing stays locked after the wrong-code limit, escalating with each lock (the last step repeats; back to the first after a day without a lock; the library's devices get a "Several wrong pairing codes were entered" notice); keys kept per pairing limiter (the oldest go past it). Every pairing refusal is `429` with `Retry-After` and one body, `{error, code: "rate_limited", retryAfter}`; `0` turns a count limit off. |
| `TRELLIS_SYNC_LOG_LEVEL` / `TRELLIS_SYNC_LOG_REQUESTS` | `info` / off | Structured JSON logs. By default only failed and slow requests are logged. Logs never contain tokens, path secrets or task content. |
| `TRELLIS_SYNC_SIGNAL` / `TRELLIS_SYNC_SIGNAL_ONLY` / `TRELLIS_SYNC_SIGNAL_RATE` | off / off / 30 | The [signalling relay](#signalling-relay-for-direct-sync) of direct sync between devices (`/v1/signal`). `TRELLIS_SYNC_SIGNAL_ONLY=1` turns it on and every other route off (a small relay that holds no data). Posts per minute per token. |
| `TRELLIS_SYNC_MODELS_DIR` | `DATA_DIR/models` | Folder of speech models served at `/v1/models` to this server's own users (put whisper.cpp `ggml-tiny*.bin` / `ggml-base*.bin` files, or a `manifest.json`, there). `off` (or `0`) turns the route off (`404`). |
| `TRELLIS_SYNC_STATUS_PAGE` | off | `1` serves a public status page (HTML without script, JSON, Atom feed of incidents) with component states, uptime over 24 h / 7 d / 90 d and operator-posted incidents and maintenance; see docs/OPERATIONS.md "Hosted service: status page and abuse controls". |
| `TRELLIS_SYNC_STATUS_PATH` | `/status` | Where the status page is served (`<path>`, `<path>.json`, `<path>/feed.atom`): 1 to 3 segments of `a-z 0-9 _ -`, not a path the server already uses (`/v1`, `/admin`, `/p` …). |
| `TRELLIS_SYNC_STATUS_TITLE` | `Service status` | The status page's heading and feed title (at most 80 characters). |
| `TRELLIS_SYNC_ABUSE` | off | `1` turns on the abuse controls for a hosted service: sliding-window limits per client address and network (IPv4 /24, IPv6 /56) for sign-up, sign-in, password reset, invites, publishing, webhook creation and abuse reports; temporary bans (kept in `DATA_DIR/_abuse-bans.json`, admin API `/admin/api/abuse/bans`); e-mail domain rules. Per node in a cluster. |
| `TRELLIS_SYNC_ABUSE_LIMITS` | built-in | Overrides as `kind:address/network/seconds`, comma-separated (for example `signup:3/10/3600,signin:30/150/600`); kinds `signup`, `signin`, `reset`, `invite`, `publish`, `webhook`, `report`. |
| `TRELLIS_SYNC_ABUSE_POW` / `TRELLIS_SYNC_ABUSE_POW_BITS` / `TRELLIS_SYNC_ABUSE_POW_KINDS` | off / 16 / `signup,reset` | Proof-of-work challenges instead of a third-party CAPTCHA (`GET /v1/abuse/challenge?kind=`): `load` asks only from an address half-way to its limit or while more than 30 challenges a minute are issued, `always` on every such check; the base difficulty in leading zero bits (8 to 24, rising by up to 6 under load); which kinds may ask. |
| `TRELLIS_SYNC_ABUSE_BAN_MINUTES` | 60 | Length of an automatic ban (20 refusals, 30 reported failures or 4 reported abuses from one address in an hour); at most 43200. |
| `TRELLIS_SYNC_ABUSE_DISPOSABLE_FILE` | none | A file of disposable e-mail domains (one per line, `#` comments, at most 200000 lines) refused for sign-ups and invites, in addition to the small built-in list. Nothing is looked up online. |
| `TRELLIS_SYNC_ABUSE_EMAIL_ALLOW` / `TRELLIS_SYNC_ABUSE_EMAIL_DENY` | none / none | E-mail domains (subdomains included) sign-ups and invites must use / may not use. A non-empty allow list refuses every other domain and wins over the disposable list. |
| `TRELLIS_SYNC_ABUSE_REPORTS` | on with `TRELLIS_SYNC_ABUSE` | `1` adds "Report abuse" to published pages (`/p/<slug>/report`, a plain form, rate-limited); reports wait for the operator at `/admin/api/abuse/reports`, who can dismiss them or unpublish the page. `0` turns it off. |
| `TRELLIS_SYNC_SAAS` | off | `1` turns on [hosted accounts](#hosted-accounts): self sign-up with e-mail and passphrase, cookie sessions, organisations, the GDPR export and account deletion (`/account/api`). Libraries then come from sign-ups, so `TRELLIS_SYNC_TOKENS` is optional. Operator guide: [docs/saas.md](../docs/saas.md). |
| `TRELLIS_SYNC_SAAS_SECRET` | `DATA_DIR/_saas.key` | Key (at least 32 characters) that signs account links, session CSRF values and passkey challenges. Unset, the server makes a random one in the data folder; every node of a cluster needs the same value. Changing it voids open links and signs everyone out. |
| `TRELLIS_SYNC_SAAS_SIGNUP` | on | `0` closes self sign-up (existing accounts keep working; invitations to organisations still need an account). |
| `TRELLIS_SYNC_SAAS_NAME` | `Trellis` | The service name in account e-mails and the app's account screen. |
| `TRELLIS_SYNC_SAAS_ALLOW_HTTP` | off | `1` lets the account routes answer over plain HTTP on a non-loopback address (only behind a TLS proxy that does not set `X-Forwarded-Proto`; never on the open internet). |
| `TRELLIS_SYNC_SAAS_SIGNUP_MAX` | 5 | Sign-ups per client IP per hour; `0` turns the limit off. |
| `TRELLIS_SYNC_SAAS_SIGNIN_MAX` | 20 | Sign-in attempts per client IP per 15 minutes (each address also 10 per 15 minutes); `0` turns the limit off. Failed sign-ins also count toward `TRELLIS_SYNC_AUTH_FAILURE_MAX`. |
| `TRELLIS_SYNC_SAAS_RESET_MAX` | 5 | Passphrase reset requests per client IP per hour; `0` turns the limit off. |
| `TRELLIS_SYNC_SAAS_INVITE_MAX` | 50 | Organisation invitations per account per day. |
| `TRELLIS_SYNC_SAAS_DELETE_GRACE_DAYS` | 7 | Days between an account deletion request and the hard delete (cancel possible until then). |
| `TRELLIS_SYNC_SAAS_ORGS_MAX` / `TRELLIS_SYNC_SAAS_ORG_SEATS` | 5 / 0 | Organisations an account may own; seats per organisation on the free plan (members plus open invitations; `0` = unlimited). A billing plug-in can override both per account or organisation (`accounts.setLimitsProvider`). |
| `TRELLIS_SYNC_SAAS_RP_ID` / `TRELLIS_SYNC_SAAS_ORIGIN` | host of `TRELLIS_SYNC_PUBLIC_URL` / its origin | WebAuthn relying-party id and the allowed origins (comma-separated) of passkey sign-in. |
| `TRELLIS_SYNC_SAAS_APP_ORIGINS` | none | Exact origins (comma-separated) of the app served elsewhere or in a native shell, e.g. `https://app.example.com,capacitor://localhost`, that may use the account screen against this server: CORS without credentials and bearer sessions (docs/saas.md). No `*`, paths, `file:`/`data:`; plain `http://` only on a loopback host. Passkeys only from listed https origins under `TRELLIS_SYNC_SAAS_RP_ID`. Links in account mails open the listed `http(s)://` origin the request came from (billing mails: the account's last sign-in origin), otherwise `TRELLIS_SYNC_PUBLIC_URL`. |
| `TRELLIS_SYNC_SAAS_PASSKEY_UV` | `required` | `preferred` accepts passkeys without user verification (PIN or biometrics). |
| `TRELLIS_SYNC_BILLING` | off | `stripe` turns on [billing](#billing) (needs `TRELLIS_SYNC_SAAS=1`): plans, Stripe Checkout and Customer Portal, signed webhooks at `/billing/stripe/webhook`. Any other value refuses to start. Operator guide: [docs/saas.md "Billing"](../docs/saas.md#billing). |
| `TRELLIS_SYNC_BILLING_PLANS` | none (required with billing) | Path of the plans file: `{"plans": {"<id>": {name, for: account \| org, prices: {month, year}, limits: {storageQuotaBytes, maxDataBytes, maxDevices, spacesMax, spaceMaxMembers, orgsMax, seats}, description}}}`. Validated strictly at start (unknown keys, bad or repeated price ids stop the server); `free` is built in. |
| `TRELLIS_SYNC_BILLING_STRIPE_KEY` | none (this or the `_FILE` variant is required with billing) | The Stripe secret key (`sk_test_…` / `sk_live_…`, or a restricted `rk_…` key). Never logged or shown. A test key makes the admin page and the app say "test mode". |
| `TRELLIS_SYNC_BILLING_STRIPE_KEY_FILE` | none | A file holding the Stripe secret key (preferred over the variable; keep it readable only by the server). |
| `TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET` | none (this or the `_FILE` variant is required with billing) | The webhook endpoint's signing secret (`whsec_…`; comma-separated while rotating). |
| `TRELLIS_SYNC_BILLING_STRIPE_WEBHOOK_SECRET_FILE` | none | A file holding the webhook signing secret(s). |
| `TRELLIS_SYNC_BILLING_STRIPE_API` | `https://api.stripe.com` | Stripe API base; plain `http://` only to a loopback address (tests' fake). |
| `TRELLIS_SYNC_BILLING_GRACE_DAYS` | 7 | Days after a failed payment before the plan falls to free (0–90). |
| `TRELLIS_SYNC_BILLING_WEBHOOK_TOLERANCE` | 300 | Seconds a webhook's signed timestamp may differ from the server's clock (30–3600). |
| `TRELLIS_SYNC_BILLING_RETURN_URL` | `TRELLIS_SYNC_PUBLIC_URL` + `/` | Where Checkout and the portal send people back (`#trellis-billing=done` / `=cancel` is appended for Checkout); a listed https app origin (`TRELLIS_SYNC_SAAS_APP_ORIGINS`) the request came from wins. |
| `TRELLIS_SYNC_BILLING_AUTOMATIC_TAX` | off | `1` turns on Stripe Tax: Checkout calculates tax (`automatic_tax`) and collects the billing address and tax ids; existing subscriptions are switched to automatic tax once. Set up Stripe Tax in the dashboard first. |

## API

All `/v1/*` routes require `Authorization: Bearer <token>`. Errors are JSON, `{ "error": "…" }`.

| Route | Notes |
| --- | --- |
| `GET /health` | No auth. `GET /v1/health` with a valid token also lists `capabilities` (`taskVersions`, `reopen`, `restore`, `people`, `sectionCreate`, `sectionRename`, `areaFindOrCreate`, `imapCapture`, `comments`). |
| `GET /v1/data` | The namespace snapshot, or an empty one. Sends a strong `ETag`; `If-None-Match` returns `304`. |
| `PUT /v1/data` | Body: a `trellis-sync` snapshot. The server validates it, **merges** it with the stored copy and writes atomically under a per-namespace lock. Returns `{ok, stats:{tasksAdded, tasksUpdated, tasksDeleted, projectsAdded, projectsUpdated, projectsDeleted, conflicts, conflictIds, futureTimestampClamps, maxClockSkewMs}, clockSkewWarning}` and the new `ETag`. With `If-Match`, the server returns `412` if the stored copy changed. |
| `POST /v1/delta` | Delta sync (see [Delta sync](#delta-sync)): body `{v: 1, node, epoch, vector, entries?, full?, settings?, want?, digest?}`, answer `{ok, epoch, vector, entries, merged, mergedSettings, wanted, more, applied, digest?}`, or `{need}` / `{fallback}`. Needs the read scope; pushing needs write too. Project-limited and capture-only tokens get `403`. |
| `PUT /v1/data?delta=<node>:<seq>` | A delta device falling back to the snapshot exchange: as `PUT /v1/data`, and the answer adds `delta: {epoch, vector}` to continue from (the snapshot carries the device's op-log entries up to `seq`). |
| `PUT /v1/data` (encrypted) | Body: an end-to-end encrypted envelope `{format:"trellis-sync-enc", v:1, kdf, salt, iv, data}` made by a Trellis app with sync encryption on. The server can't read it, so it **stores it as-is without merging**; the devices decrypt, merge locally and upload a new envelope. Once the namespace has data, the upload must carry `If-Match` with the current `ETag` (`428` without it, `412` if stale). `GET /v1/data` returns the envelope unchanged. While the data is encrypted, a plain snapshot is refused with `409 {encrypted:true}` unless it carries a matching `If-Match` (that is how a device turns encryption off), and routes that need task data (tasks, projects, search, capture, calendar feed, attachments cleanup, MCP search/capture, the broker) answer `409`. |
| `GET /v1/models/manifest.json`, `GET /v1/models/<file>` | Speech models for the apps' offline transcription (wave H; `src/models.js`), from `TRELLIS_SYNC_MODELS_DIR`. The folder's own `manifest.json` (64 KB at most), else one listing its `ggml-tiny*.bin` / `ggml-base*.bin` files with SHA-256, size and language (`.en` in the name: `en`, else `multi`); then each file as `application/octet-stream`. GET and HEAD only; regular files only (no sub-paths, dot files or symbolic links). Full tokens and API tokens with read permission; capture-only tokens and shared-space members get `403`. See docs/native.md "Offline speech: hosting a model". |
| `GET /v1/tasks` (round 10) | Also `isFocusedToday=1\|0`. The answer adds `versions: {taskId: "<the ETag of GET /v1/tasks/:id>"}` (the task objects are unchanged), a strong `ETag` for that exact query and `Cache-Control: private, no-cache`; `If-None-Match` (strong, weak, a list or `*`) gives `304`, a malformed one `400`. |
| `GET /v1/tasks` | Query: `query`, `status`, `projectId`, `workspace` (an app workspace id; `default` = records without `workspaceId`), `all=1` (include done), `deleted=1`, `limit` (≤1000), `offset`. Returns `{tasks, total, limit, offset}`. |
| `POST /v1/tasks` | `{title, props}` or `{input: "quick add text", props}`. `props` takes Trellis task fields (`status`, `projectId`, `due`, `priority` 0–5, `tags`, `recurrence` …). The server manages `id`, `createdAt`, `updatedAt`, `completedAt` and `deletedAt` itself. |
| `GET/PATCH/DELETE /v1/tasks/:id` | `GET` sends an `ETag`. `PATCH` accepts `If-Match` (`412` on mismatch) and applies Trellis edit rules. For example, setting a start date moves an Inbox task to Next, and `status:"done"` completes the task. `DELETE` is a soft delete. |
| `POST /v1/tasks/:id/complete` | Completes the task the way Trellis does. A repeating task returns `{task, next}`, where `next` is the new occurrence. Takes `If-Match` (the task's ETag): a stale one gives `412 {error:"task_version_conflict"}` and changes nothing (no next occurrence). Sends the new `ETag`. |
| `POST /v1/tasks/:id/archive` | Takes `If-Match` like complete; sends the new `ETag`. |
| `POST /v1/tasks/:id/reopen` | Optional body `{status}`: `next` (default), `inbox`, `waiting` or `someday`. A done, archived or cancelled task becomes open again with the same id (completion, cancellation and archive markers cleared; board order reset). `409 task_in_trash` for a task in Trash, `409 recurring_terminal` for the finished occurrence of a repeating task whose next one exists. An open task is returned unchanged (`X-Trellis-Unchanged: 1`). Takes `If-Match`. |
| `POST /v1/tasks/:id/restore` | Brings a task back from Trash. |
| `POST /v1/tasks/:id/comments`, `DELETE /v1/tasks/:id/comments/:commentId` | Comments (Taskwarrior annotations; the `trellis` client's `annotate`, `denotate` and `undo`). `POST {text}` (trimmed, 1–10 000 characters, at most 500 comments per task) answers `201 {task, comment}` with the new `ETag`; `DELETE` removes one comment by id (`404` when the task has none with it). Both take `If-Match` like complete. `GET /v1/health` lists the capability `comments`. |
| `GET /v1/people` | `settings.people` (read-only); deleted entries only with `deleted=1`. Not for project-limited API tokens or shared-space members. |
| `GET/POST /v1/projects`, `GET/PATCH/DELETE /v1/projects/:id` | Same pattern as tasks, including `ETag` and `If-Match` on `PATCH`; the list also takes `workspace`. Tasks and projects accept `workspaceId` (the app's workspaces); a task created in a project takes the project's workspace. |
| `GET/POST /v1/areas`, `GET/PATCH/DELETE /v1/areas/:id`; `GET/POST /v1/sections`, `GET/PATCH/DELETE /v1/sections/:id` | Areas (`{name, color, order}`) and project sections (`{projectId, title, notes}`; list takes `projectId`). Lists take `limit`, `offset`, `deleted=1`. Deleting an area leaves a sync tombstone and clears it from projects and tasks; deleting a section moves its tasks to No section. |
| `POST /v1/areas`, `POST /v1/sections` (round 10) | Find-or-create: a live area whose name matches (any case) is returned unchanged with `existing: true` (`200`); a deleted one comes back with the same id (`restored: true`). Sections do the same by title within their project; renaming a section to the title of another live section of the project gives `409 section_name_conflict`. |
| `GET /v1/search?query=` | `{tasks, projects, taskTotal, projectTotal}`. Takes `limit`/`offset` and independent `taskLimit`/`taskOffset`/`projectLimit`/`projectOffset`. |
| `POST /v1/capture` | JSON `{text}` (`transcription` and `title` also work), `text/plain`, or multipart with a `text` field. Creates an Inbox task: the first line becomes the title and the full text the notes. Optional `captureId` (a retry returns `200 {replayed:true}`; with the full token or an API token that may read that task the body also holds the task, otherwise only `{replayed:true, id}`) and `recordedAt`. A multipart `audio` part (m4a, mp4, aac, mp3, wav, ogg or webm, up to the attachment limit) is stored under `/v1/attachments/capture/…` and attached to the new task (no transcription; with no text the title is “Voice note”). Other audio types return `415`. |
| `POST/GET /v1/capture-tokens`, `DELETE /v1/capture-tokens/:id` | Capture-only tokens (`tcap_…`, shown once, at most 20). They work only on `POST /v1/capture` and get `403` everywhere else. |
| `POST/GET /v1/api-tokens`, `DELETE /v1/api-tokens/:id` | Named API tokens (`tapi_…`, shown once, at most 50; the app's Settings → Sync → API tokens). `POST {label, scopes:["read"\|"write"\|"capture"\|"library"…], projects?:[projectId…], expiresAt? \| expiresInDays?}`. **read**: `GET`/`HEAD` on tasks, projects, areas, sections, search, pages, attachments, `/v1/data`, link previews and Unsplash search; **write**: the other methods on those (`PUT /v1/data` also needs read); **capture**: `POST /v1/capture` (write includes it). A token with `projects` sees and changes only those projects and their tasks (`/v1/tasks`, `/v1/projects`, `/v1/search`, `/v1/capture` only; new tasks default to its first project). Expired or revoked tokens get `401`; tokens, secret URLs, capture tokens, integrations and `fetch-ics` stay with the server-config tokens (`403`). `GET` lists API and capture tokens (without secrets); `DELETE` revokes either kind. |
| `GET/PUT/DELETE /v1/recovery` | Recovery-phrase sign-in (wave G; docs/SECURITY-MODEL.md "Recovery phrase as the account"). `PUT {token}` registers the sign-in token the app derives from the 12-word recovery phrase (`trp_` + 43 base64url characters, HKDF of the phrase's 128 bits; stored only as its SHA-256, one per library, replacing an older one); that token then acts as the library's own token while the server-config token it was registered under stays configured. `GET` → `{set, createdAt, via, devices}` (`via`: `token` or `recovery`; `devices`: `[{id, name}]`, the devices the words added, other than the asking one); `PUT` → `201 {ok, createdAt, replaced, dropped}` (or `200` when that token is already registered); `DELETE` → `{ok, removed, dropped, devices}`: turning phrase sign-in off also removes the devices the words added (`how: "recovery"`, reason `phrase-off`, erased per "Erase removed devices"), not the asking device nor devices added by approval or the setup key. Revoking or replacing takes effect on the next request on every route (401), closes the `/v1/events` streams opened with the old token and revokes every secret created through it (API and capture tokens, secret addresses, webhook URLs, member tokens: tagged `viaRecovery` when made; `dropped` counts them). Who: server-config tokens manage it; a request signed in with the recovery token may `GET` and `DELETE` (revoke itself) but gets `403 {code: "recovery_self"}` on `PUT`, so it can't register or re-register words; API and member tokens get `403`. The app never registers one unless the person turns phrase sign-in on. |
| `GET /v1/pages`, `GET /v1/pages/:id` | Document pages (read-only). The list takes `workspace`, `query`, `deleted=1`, `body=1` (include the Markdown), `limit`, `offset`; pages saved by older apps in `settings.pages` are included. |
| `GET /v1/link-preview?url=` (limit) | At most 60 previews a minute per token (`TRELLIS_SYNC_PREVIEW_RATE_MAX`, 0 = off): `429` with `Retry-After` past it. |
| `GET /v1/link-preview?url=` | `{url, title, description, image, siteName}` from a web page's Open Graph / Twitter / `<title>` tags, for the app's link cards. Same SSRF protection as `fetch-ics` (public addresses only, pinned connection, checked redirects, time limit); reads at most 512 KB of an HTML page; `422` when the address isn't a web page. Cached for an hour. |
| `GET /v1/unsplash`, `GET /v1/unsplash/search?query=&page=`, `POST /v1/unsplash/download {url}` | Unsplash through the operator's key (`TRELLIS_SYNC_UNSPLASH_KEY`): `{available}`, a trimmed search result (12 landscape photos, cached 10 minutes), and the download ping Unsplash's guidelines ask for (only `api.unsplash.com/photos/…/download` links). `404` without a key. |
| `GET /v1/convert`, `POST /v1/convert?to=pdf\|docx\|xlsx\|pptx` | Document conversion with LibreOffice, off by default (`TRELLIS_SYNC_LIBREOFFICE`). `GET` → `{available: false}` or `{available: true, formats: {odt: ["pdf", "docx"], ods: ["pdf", "xlsx"], odp: ["pdf", "pptx"]}, maxBytes}` (the app shows "PDF / Word / PowerPoint via LibreOffice" when it is available). `POST` takes the raw ODF file as the body and answers the converted file (`Content-Disposition: attachment; filename="document.<ext>"`). Needs the `read` scope (it stores nothing); project-limited and capture tokens are refused. `404` when off, `413` too large, `415` not a text / spreadsheet / presentation ODF package (or it declares a DTD, a foreign encoding or an aliased / re-bound namespace prefix), `400` bad target, `422` LibreOffice made nothing, `429` per-token limit, `503` busy, `504` timeout. |
| `PUT/GET/HEAD/DELETE /v1/attachments/<path>` | Files inside the namespace. Path segments must match `[A-Za-z0-9][A-Za-z0-9._-]*`, so traversal attempts fail with `400`. Size limit applies. |
| `PUT /v1/attachments/blobs/<sha256>` | Blob store for large attachments (the app uploads files over 5 MB here). The name must be the SHA-256 of the body (`422` otherwise); a blob that exists is not stored again (`200 {dedup:true}`). Per-file limit as above (`413`), per-namespace total `TRELLIS_SYNC_BLOB_QUOTA_BYTES` (default 2 GB, `507`). Read and delete with the ordinary attachment routes. |
| `GET /v1/events` | Server-Sent Events push channel (server-config tokens): `hello {device, presence}`, `changed {by, at, enc}` when the stored data changed (an upload that changes nothing sends none; `by` is the writing device from the `X-Trellis-Device` header or the snapshot's `deviceId`), `presence` when a device starts or stops tracking. `?device=<id>` names the listening device. Ping comment every 25 s; at most 32 streams per namespace. |
| `POST /v1/presence`, `GET /v1/presence` | `{on, taskId, since, deviceName}` with `X-Trellis-Device`: tells the other devices' event streams at once (kept in memory for 18 h). |
| `POST /v1/attachments/orphans` (dry run), `DELETE /v1/attachments/orphans` | Remove files that the snapshot no longer references. Files modified in the last 5 minutes are skipped. |
| `GET/POST/DELETE /v1/calendar-feed` | `POST` creates a new secret URL (`/calendar/<secret>.ics`) and revokes the previous one; `DELETE` revokes it. The URL is shown once. |
| `GET/POST/DELETE /v1/email-in` | `POST` creates the secret capture URL (`/v1/email-in/<secret>`, shown once) and revokes the previous one; `DELETE` revokes it; `GET` says whether one exists. |
| `POST /v1/email-in/<secret>` | No bearer token: the path secret is the credential. Accepts the inbound-mail webhooks below and creates an Inbox task (subject → title with `Fwd:`/`Re:` removed, text body → notes, sender → a `From:` line at the top of the notes; an empty subject uses the first body line). The Message-ID makes webhook retries idempotent (`200 {replayed:true}`). Answers `201 {ok, id}` without task data. |
| `GET /calendar/<secret>.ics` | No auth. Read-only iCalendar. A timed start becomes an event lasting the task's estimate (30 min if none), and a due date becomes an all-day event. Done, archived, reference, cancelled and deleted tasks are left out, as are tasks in projects that are not active. Events carry **titles only**. |
| `GET/POST/DELETE /v1/mcp-url` | Creates, rotates or revokes the MCP connector URL (`/mcp/<secret>`). Legacy: the URL has full scope. See [MCP connector](#mcp-connector-named-secrets). |
| `GET/POST /v1/mcp-keys`, `DELETE /v1/mcp-keys/<id>` | Named MCP secrets (`tmcp_…`, at most 20): `POST {name, scopes?, projects?, expiresAt? or expiresInDays?, pathForm?}` returns the secret once; `GET` lists names, scopes, projects and expiry (never the secret); `DELETE` revokes one. Full-token, personal space only. |
| `POST /mcp` | MCP Streamable HTTP with `Authorization: Bearer tmcp_…` (a named secret or the legacy URL secret). |
| `GET /.well-known/security.txt` | No auth. RFC 9116 contact file (see `TRELLIS_SYNC_SECURITY_CONTACT`). |
| `GET/POST/DELETE /v1/broker-url` | Creates, rotates or revokes the OmniProject broker URL (`/broker/<secret>`). |
| `GET/PATCH /v1/integrations` | Per-account integration settings: `{email:{to, reminders, digest, digestTime:"HH:MM"}, sources:[{id?, type, token?, baseUrl?, projectName?, writeBack?, planId?, bucketId?}], sourcesAuto: minutes}`. Tokens are write-only (`hasToken` comes back); omit `token` to keep the saved one. See [E-mail reminders](#e-mail-reminders-and-daily-digest) and [Task sources](#task-sources-github-gitlab-microsoft-365). |
| `GET/PUT/DELETE /v1/integrations/imap`, `POST /v1/integrations/imap/check` | E-mail capture from an IMAP folder (see [IMAP folder capture](#imap-folder-capture)). Server-config tokens only. |
| `POST /v1/integrations/email/test`, `POST /v1/integrations/email/digest` | Send a test e-mail, or the digest now. `501` without SMTP; `403 mail_unverified` until the address is confirmed. |
| `POST /v1/integrations/email/verify`, `POST /v1/integrations/email/confirm` `{token}` | Mail goes only to a confirmed address. `verify` sends the confirmation (a link `PUBLIC_URL/#trellis-vmail=<token>` and the same code; single use, 24 hours, stored hashed; at most 3 an hour and 5 a day per library, `429 mail_rate`); `confirm` takes the code (`400 verify_invalid` otherwise). A new `email.to` is unconfirmed again; the account's own sign-in address counts as confirmed once verified. `GET /v1/integrations` shows `email.verified` and `email.verifyPending`. An address set before this change gets one confirmation from the scheduler and nothing else until it is confirmed. |
| `POST /v1/integrations/sources/sync` | `{ids?}`. Fetch the saved sources now; returns per-source counts (`created, updated, completed, reopened, closedRemote, reopenedRemote, unchanged, conflicts, error`). |
| `POST /v1/integrations/sources/worklog` | `{id, ref, day: "YYYY-MM-DD", seconds, comment?}` (wave 12). Uploads tracked time of one day as a worklog on the issue of a saved source that takes worklogs (Jira today), with the token stored on the server, through the SSRF-safe fetcher. Web pages use it because Jira answers no browser CORS requests. `424` when the tracker refuses. |
| `GET /v1/fetch-ics?url=` | Fetches a calendar feed (`http(s)://` or `webcal://`) for the web app when the calendar's host blocks browser requests (no CORS). SSRF-safe: full token only; no user:password URLs; ports 80, 443 or ≥ 1024; every address the host resolves to must be public (no loopback, private, link-local/metadata, CGNAT, multicast, ULA, mapped/NAT64 forms) and the connection is pinned to the checked address; at most 3 redirects, each checked; size and time limits; the body must be iCalendar. Returns `text/calendar`, or `{error}` with `400`, `403` (private address), `413`, `422` (not a calendar), `502`, `504`. |
| `/.well-known/caldav`, `/dav/…` | CalDAV (see [CalDAV](#caldav-apple-reminders-thunderbird-davx5-tasksorg)). HTTP Basic with the sync token as the password (any user name), or `Bearer`. |
| `GET /` and other paths | The Trellis web app, when a build is present. |

Snapshot format: `{format:"trellis-sync", version:1, deviceId, deviceName, savedAt, tasks:{id:task}, projects:{id:project}, pages:{id:page}, settings:{…}, settingsMeta, settingsTombstones, tombstones:{id:purgedAtMs}}`. Merge rules come from the app's `js/sync/sync.js`:

- Document pages merge like other records, except that two edited copies of one page are combined block by block (each device's edited blocks are kept; a block rewritten on both devices keeps the newest whole page).

- For each record, the newest operation time (`max(updatedAt, deletedAt, createdAt)`) wins.
- A soft delete beats an older edit.
- Tombstones remove purged records and are kept for 90 days.
- Settings lists merge per item id.
- `log` and `metrics` merge by date, keeping the larger value.

On top of the app's merge, the server clamps timestamps more than 5 minutes in the future to "now" and reports them in `clockSkewWarning`. This covers record times, the snapshot's `savedAt`, tombstones, `settingsMeta` and `settingsTombstones`, on both the uploaded and the stored copy, so a far-future value stored earlier is corrected at the next merge. `savedAt` and tombstone values must be epoch ms (or an ISO date string); anything else is `400`.

## Document conversion (LibreOffice)
The app writes OpenDocument (`.odt`, `.ods`, `.odp`), Word and Excel files itself. With LibreOffice installed next to the
server, it can also offer **PDF via LibreOffice**, **Word via LibreOffice** and **PowerPoint via LibreOffice**: the app sends
the ODF file it made to `POST /v1/convert`, and the server converts it with `soffice --headless`.
Conversion is **off by default**. Turn it on with `TRELLIS_SYNC_LIBREOFFICE=/usr/bin/soffice` (an absolute path), or
`TRELLIS_SYNC_LIBREOFFICE=auto` to let the server find soffice. In Docker, add LibreOffice to the image
(`apt-get install -y --no-install-recommends libreoffice-writer libreoffice-calc libreoffice-impress`) and set the variable.
What the server does for every request (`src/convert.js`):
- **Checks the input.** At most `TRELLIS_SYNC_CONVERT_MAX_BYTES`; a ZIP whose first entry is a stored `mimetype` naming a
  text, spreadsheet or presentation document; entries inflated with count, size and ratio caps (zip bombs), no encrypted
  entries, no absolute / `..` / backslash names.
- **Sanitises it** before LibreOffice sees it (`vendor/odf.js` `clean()`, shared with the app): only `content.xml`,
  `styles.xml`, `meta.xml` and real pictures are kept (`settings.xml` and the old manifest are dropped; a new manifest is
  written); macros (`Basic/`, `Scripts/`), event listeners, embedded objects, forms, DDE links, database fields, linked
  sections, tables, fonts and templates, formulas and every external reference are removed: any `*:href`, background,
  fill, header, bullet and font image, `text:url`, `xml:base`, external cell references, and any attribute carrying a URL
  or an office scheme (`file:`, `vnd.sun.star.*`, `macro:` …); only pictures inside the package survive, and links in the
  text keep http(s) / mailto. It works on resolved XML namespaces, not on the prefixes written in the file: documents that
  bind a known namespace to another prefix (`xmlns:xl="http://www.w3.org/1999/xlink"`), re-bind a standard prefix, use a
  default namespace or a near-miss of a known namespace URI are refused (`415`), as are DTDs, entities and XML encodings
  other than UTF-8; namespaces the app doesn't write are stripped.
- **Runs soffice without a shell**, with fixed file names in a fresh private directory (`input.odt|ods|odp` → `out/`;
  nothing from the request reaches the file system or the command line), an explicit import and export filter, and a fresh
  profile (`-env:UserInstallation`) whose registry disables macros (`DisableMacrosExecution`, `MacroSecurityLevel` 3) and
  active content, never updates links, never recalculates formulas on load, trusts no location, and **removes LibreOffice's
  http, https, WebDAV and CMIS content providers**, so nothing in a document can be fetched from the network (LibreOffice
  has no setting that stops style, background, fill or header images from loading; `BlockUntrustedRefererLinks` only
  covers inline images). The environment is minimal (the server's own variables and tokens are not passed on) and points
  every proxy variable, and LibreOffice's own proxy setting, at a closed local port. Note that none of this covers
  `file://`: local paths never go through a proxy or a network provider. That is what the sandbox is for.
- **Sandboxes it** (Linux): see below.
- **Limits it**: a wall-clock timeout (`TRELLIS_SYNC_CONVERT_TIMEOUT_MS`) after which the whole process group is killed,
  `TRELLIS_SYNC_CONVERT_CONCURRENCY` runs at a time with a bounded queue, and a per-token rate limit.
- **Cleans up**: the run directory (input, profile, output) is deleted after every run, whatever happened, and stale
  `trellis-convert-*` directories are swept at start-up.
**The sandbox.** LibreOffice is a large C++ program parsing documents your users send, and the server's checks only remove
what it knows to be active or external. On Linux the server therefore runs every soffice in a sandbox it detects at
start-up (`TRELLIS_SYNC_CONVERT_SANDBOX=auto`, the default; it runs `true` inside each candidate and takes the first that
works):
- **bubblewrap** (`bwrap`; `apt-get install bubblewrap`, `dnf install bubblewrap`, `apk add bubblewrap`), preferred;
- **unshare** (util-linux) with a private mount namespace the server builds itself (a tmpfs root, read-only bind mounts,
  `chroot`), when bubblewrap is missing. It needs user namespaces when the server is not root.

Either way soffice sees an allow-list, not your machine: `/usr`, `/bin`, `/lib*`, `/sbin` and the few `/etc` files fonts and
the loader need (`/etc/fonts`, `ld.so.cache`, `alternatives`, `libreoffice`, `localtime`), all read-only; the LibreOffice
installation when it lives elsewhere (`/opt/libreoffice…`), read-only; any `TRELLIS_SYNC_CONVERT_SANDBOX_BIND` paths,
read-only; an empty `/tmp`, a minimal `/dev` and its own `/proc`; and its run directory, the only writable place. It gets
**no network** (a new network namespace with only its own loopback) and its own PID namespace (the timeout kills everything
inside). The server's data directory is never visible: it is outside the allow-list, covered with an empty tmpfs if it
sits under one of the read-only paths, and nothing inside it is ever bound. The start-up log says which sandbox is in use
(`document conversion: soffice runs in a bwrap sandbox`). Detection also runs `soffice --version` inside: a LibreOffice that
needs files outside the allow-list is reported (`LibreOffice does not start inside the … sandbox`) and that sandbox is not
used; add its paths with `TRELLIS_SYNC_CONVERT_SANDBOX_BIND` (a distribution package or the official `/opt` build works as
is; a snap or Flatpak does not, as it brings its own confinement).

When no sandbox works (macOS, Windows, a container that forbids namespaces) the server logs a warning at start-up and
converts without one; set `TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED=1` to keep conversion off instead. Inside Docker,
bubblewrap and unshare need namespaces the default seccomp profile may refuse: either run the container with
`--security-opt seccomp=unconfined` (or a profile that allows `unshare`, `mount` and `clone` with namespace flags) and
`--cap-add SYS_ADMIN` for unshare as root, or rely on the container itself as the sandbox: no network
(`--network none`, or a Docker network with `internal: true` for a dedicated converter), an unprivileged user, a
read-only root file system, and a data volume that is not mounted into the converter. Keep LibreOffice up to date either way.
## Publishing to the web (`/p/<slug>`)
The app can publish one page, one project or saved-filter view, or a project's intake form as a public, read-only web page
on this server (Share / "Share and publish…" in the app; Settings → "Published to the web" lists them).
- **What is stored.** The device uploads a separate plain copy of that item only, built by the app: a page's Markdown with
  its own images inlined as `data:` URLs (mentions keep only their label; linked views, sub-pages and other records are left
  out), a view's columns and rows, or a form's fields. The server keeps it in `DATA_DIR/<ns>/published/<id>.json`, apart from
  the synced library, and never reads the library to answer a public request. In an end-to-end encrypted sync space the
  library stays encrypted; the app asks the user to confirm before it uploads the plain copy.
- **Links.** `GET /p/<slug>` with a 192-bit random slug (`DATA_DIR/_published.json` maps `sha256(slug)` to the item).
  Unpublish (`DELETE /v1/publish/<id>`) and a new link (`POST /v1/publish/<id>/rotate`) take effect at once; an optional
  `expiresAt` makes the link answer `410` afterwards. Unknown slugs count as failed authentication attempts (per-IP throttle).
- **Rendering.** The page is rendered on the server with `vendor/doc-render.js` (from `app/lib/doc-render.js`): every
  character of the uploaded text is escaped and only tags the renderer writes itself come out; links are http(s) / mailto
  only (`rel="nofollow noopener noreferrer ugc"`), images `data:image/png|jpeg|gif|webp` only. Headers: `Content-Security-Policy:
  default-src 'none'; style-src 'nonce-…'; img-src data:; form-action 'none'|'self'; base-uri 'none'; frame-ancestors 'none'`
  (plus `sandbox` on read-only pages), `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control:
  no-store`, `X-Frame-Options: DENY`. There is no script on a public page.
- **Intake forms.** `POST /p/<slug>` (`application/x-www-form-urlencoded`, at most 32 KB): a hidden honeypot field, a signed
  time token (HMAC with `DATA_DIR/_publish.key`; at least `TRELLIS_SYNC_PUBLISH_MIN_FILL_MS` and at most a day old), required /
  choice / e-mail checks, per-IP and per-form limits. A plain library gets an Inbox task (status `inbox`, no project,
  `formSource: {pub, title, ref}`, activity `by: "form"`; quick-add syntax is not applied); an encrypted one queues the
  answer (at most 500 per form) for the device: `GET /v1/publish/<id>/submissions`, then `DELETE …/submissions?ids=…`. The
  reply is a fixed thank-you page that shows nothing of the account.
- **API** (`/v1/publish`, bearer token): `GET` list (`read`), `POST {kind, ref, title, doc, expiresAt?}`, `PUT /<id>`,
  `DELETE /<id>`, `POST /<id>/rotate` (`write`). API tokens limited to projects and capture-only tokens are refused. At most
  100 published items per sync space.
## Email-in capture

Create the URL once (`curl -X POST -H "Authorization: Bearer $TOKEN" https://sync.example.com/v1/email-in`) or press **Copy my capture URL** in Trellis (Settings → Integrations, apps with a self-hosted server). Then point an inbound-mail service at it. Field mappings the endpoint understands:

| Service | How to send | Title | Notes | Sender line | Retry key |
|---|---|---|---|---|---|
| Cloudflare Email Workers | An Email Worker that forwards the raw message: `fetch(URL, {method:"POST", headers:{"Content-Type":"message/rfc822"}, body: message.raw})`, or JSON `{subject, text, from}` if you parse the mail in the worker | `Subject` header / `subject` | first `text/plain` part (HTML stripped as a fallback) / `text` | `From` header / `from` | `Message-ID` / `messageId` |
| Mailgun Routes | Route action `forward("URL")` (form-encoded or multipart) | `subject` | `stripped-text`, else `body-plain` | `from`, else `sender` | `Message-Id` in `message-headers` |
| Postmark inbound | Inbound webhook URL (JSON) | `Subject` | `StrippedTextReply`, else `TextBody` | `FromFull` (`Name <Email>`), else `From` | `MessageID` |
| SendGrid Inbound Parse | Destination URL, "POST the raw, full MIME message" off (multipart) | `subject` | `text` | `from` | — |
| Anything else | JSON `{subject, text, from, messageId}` or form fields with those names, or a raw RFC 822 message as `message/rfc822` | | | | |

Attachments are ignored. Bodies up to 10 MB (JSON/raw) or `TRELLIS_SYNC_MAX_ATTACHMENT_BYTES` (multipart) are accepted. Anyone who knows the URL can add Inbox tasks, so treat it like a password; rotate it with `POST` or remove it with `DELETE`.

## IMAP folder capture

Round 10 (`src/imap-watch.js`). The server watches one folder of a mail account and turns each new message into an Inbox
task: the subject without `Re:`, `Fwd:`, `FW:` and similar prefixes (an empty subject: the first body line, 120
characters), and as description `From: <sender>`, a blank line and the plain-text body (`text/plain`, else the HTML with
tags stripped; at most 20,000 characters, `…(truncated)` past that). Attachments are not imported. Nothing in the mailbox
changes: folders are opened with `EXAMINE`, messages fetched with `BODY.PEEK[]`, and the client never sends `STORE`,
`EXPUNGE`, `MOVE`, `COPY` or `DELETE`.

- `PUT /v1/integrations/imap` `{host, port: 993, security?: "tls"|"starttls", user, password, folder: "Trellis", enabled,
  importExisting}` logs in, opens the folder (creating it when missing) and stores the account only when that works:
  `200 {verified: true, …}`, or `400 {error, code}` with `code` one of `auth`, `tls`, `unreachable`, `blocked`, `port`,
  `starttls`, `folder`, `protocol`. A PUT without `password` keeps the stored one for the same account.
- `GET` returns `{configured, host, port, security, user, folder, enabled, importExisting, since, hasPassword, status:
  {lastCheck, lastError, imported}}`, never the password. `DELETE` removes the password and the receipts; imported tasks stay.
- `POST /v1/integrations/imap/check` checks now. Otherwise one watcher per account waits in `IDLE` where the server offers
  it, and checks every 5 minutes where it doesn't (started with the other schedulers, `TRELLIS_SYNC_INTEGRATIONS_TICK_MS`).
- The first enable imports only mail that arrives afterwards, unless `importExisting` is set. Duplicates are prevented by
  the folder's `UIDVALIDITY` and the last UID seen, and by the Message-ID (the last 5,000 are kept); when `UIDVALIDITY`
  changes the watcher falls back to Message-ID matching over the mail since the account was enabled.
- At most 50 messages per check; a message over 5 MB becomes a task with the subject and a note only.
- Storage: `DATA_DIR/<namespace>/imap.json`; the password is sealed with AES-256-GCM under `DATA_DIR/_imap.key` (made on
  first use, mode 0600; back it up with the data directory).
- Network: the host must resolve to public addresses (the same checks as every outgoing request) and the connection is
  pinned to the checked address; ports 993 (TLS) and 143 (STARTTLS, required) only. Certificates are always verified;
  `LOGIN` is never sent before TLS. Operators: `TRELLIS_IMAP_ALLOW_PRIVATE=1` allows a mail server on a private network,
  `TRELLIS_IMAP_ALLOW_PORTS=2993,…` other ports, `TRELLIS_IMAP_CA_FILE` an extra trusted CA.
- Use an app password; Outlook.com and Microsoft 365 no longer allow password IMAP (use [Email-in capture](#email-in-capture)
  or the Microsoft 365 task source). Anyone who can put mail in the folder can add tasks.

## Delta sync

`POST /v1/delta` (src/delta.js; the protocol in app/CONTRACT.md "Delta sync"). A device sends the entries of its op log the
server has not acknowledged and gets back the changes it has not seen; nothing else travels. A one-field edit of the
10,000-task benchmark library is a few hundred bytes each way instead of a 14 MB snapshot.

- **Entries** are the app's op-log entries `{id: hlc, at, node, seq, ops}`: every entry has the device's HLC node id and its
  own sequence number. An op is a record patch from one version to the next (`kind: "patch"`, the fields, checklist items
  and text splice that changed, named by the SHA-256 of the record's JSON before and after), a whole record (`"rec"`), a
  purge (`"purge"`) or `"full"` (the device sends that record whole). Settings keys travel as `settings: {key: {v, m, t}}`.
- **Version vector**: `vector: {node: seq}` = the newest entry of each node the device has; the answer's `vector` is where it
  continues. `epoch` names the server's log: a device without it, or with another one, gets `fallback: "epoch"`.
- **Push**: the server rebuilds each record from its own copy (a patch for a version it does not hold, or a `"full"` op, is
  answered with `need: [{coll, id, why}]` and nothing is changed: the device sends those records whole in `full`), checks
  them like a snapshot upload (shape, `_clk`, depth, record ceiling, merge-work budget) and merges them with the same code
  as `PUT /v1/data`, on just those records and settings keys. `merged` returns records the device holds otherwise than the
  merged copy. Resending a push changes nothing (entries up to the server's `seq` for the node are skipped); entries that
  do not follow on get `fallback: "gap"`.
- **Node ownership** (red team R6-01): a node's `seq` advances only through entries appended under it. `?delta=<node>:<seq>`
  on the snapshot exchange is a claim (the node's `base`), used for that node's own next push only up to the vector the push
  sends, so a claim naming another device's node changes nothing for it. Devices send a node key (`key` in the body, `?dk=`
  on the snapshot exchange); its hash is bound to the node id on first use (`keys` in `delta.json`, kept across epochs,
  `TRELLIS_SYNC_DELTA_MAX_KEYS`). A push or sealed batch under a bound node without its key gets `fallback: "node_key"`; a
  pull without it changes nothing; a claim without it does not make the node known again. Nodes of older clients (no key)
  stay unbound.
- **Log**: `DATA_DIR/<ns>/delta.json`, written before `data.json`. Every write of the sync space is in it: a device's push
  under its node and sequence numbers, everything else (snapshot uploads of older apps, REST, MCP, CalDAV, capture,
  e-mail-in, webhooks) under node `_srv`. Its entries are the server's own patches (from its previous version of a record to
  the new one), so a device holding the server's version applies the next one exactly. Bounded by
  `TRELLIS_SYNC_DELTA_MAX_ENTRIES` / `_MAX_BYTES`; a device whose vector needs a dropped entry gets `fallback: "truncated"`.
  A log whose recorded etag is not `data.json`'s (a crash between the two writes, an edit of `data.json` by hand, a restored
  backup) starts a new epoch, so devices fall back instead of missing a change. The log is created by the first delta
  device and costs nothing until then.
- **Fallbacks** are answers (`200 {fallback, epoch}`), not errors: the device runs the snapshot exchange
  (`PUT /v1/data?delta=<node>:<seq>`, whose answer carries `delta: {epoch, vector}`) and continues by delta from there.
  Errors: `400 invalid_delta` (malformed), `400 too_deep` (nested more than 64 levels), `413 delta_too_large` (more than
  1,000 entries or 5,000 ops, or over `TRELLIS_SYNC_DELTA_MAX_BODY`), `413 merge_budget`, `507 max_items`,
  `409 encrypted` (a plain delta to an end-to-end encrypted sync space), `403` (scopes), `404` (`TRELLIS_SYNC_DELTA=off`).
- **Known nodes and garbage collection**: every device that syncs by delta is a known node with the vector it acknowledged. Item and block tombstones (a removed checklist item, a removed paragraph) are collected from the stored records once every known node has seen them (logged under `_srv`, so devices drop them too), instead of waiting 90 days; a device away longer than `TRELLIS_SYNC_DELTA_STALE_DAYS` is dropped from the known nodes (`fallback: "stale"` when it returns). A device becomes a known node only through its snapshot exchange (`PUT /v1/data?delta=`): a write-capable request from a node the log does not know gets `fallback: "stale"`, and a token without the write scope pulls without ever becoming one (it cannot push, so it cannot bring a collected tombstone back). The known nodes are bounded by `TRELLIS_SYNC_DELTA_MAX_NODES` / `_MAX_NODE_BYTES` (the least recently seen go, as stale ones do), a stored acknowledged vector names only nodes the log holds (at most the log's own position for each), and past `TRELLIS_SYNC_DELTA_MAX_LOG_NODES` distinct nodes with entries the log starts a new epoch, so `delta.json` (parsed on each delta request) stays bounded by `_MAX_BYTES` plus a few hundred KB whatever a token sends (red team R6-02). Nothing is collected while an older client uploads snapshots, and the 90-day / 100-per-field bounds stay as the safety cap.
- **Encrypted relay** (`enc: true`): with end-to-end encryption the server stores and relays the devices' sealed batches (`{format: "trellis-sync-enc", v: 3, kdf, salt, iv, data, node, seq}`) by node and seq without reading or merging them (`409 seq_conflict` for another envelope under a used seq or a seq that does not follow on; the same envelope again changes nothing). A device compacts by uploading a fresh sealed snapshot with `PUT /v1/data?vector=<base64url JSON {node: seq}>`: the batches that vector covers are dropped (never more than the relay holds). Answer: `{ok, enc: true, epoch, vector, batches, more, snap: {etag, vector}, compact, applied}`.
- **Tokens**: the server's own tokens and API tokens with the read scope may pull; pushing needs write too. Capture-only and
  project-limited API tokens are refused (`403`), as for `/v1/data`, so a narrow token cannot read or write other data
  through deltas.

## Devices

Each device of a library signs in with a credential of its own, so a lost device can be removed from another one
(src/devices.js; threat model in docs/SECURITY-MODEL.md "5d. Devices"; capability `devices: true` in `/v1/health`).

**Token roles.**

| Token | What it is | Devices routes |
|---|---|---|
| configured token (`TRELLIS_SYNC_TOKENS` / `_HASHES`) | the library's anchor and setup key: setup, the command line, the first device | everything; retired by a setup-key rotation |
| setup key `tsk_…` | replaces the configured token once rotated | everything |
| device credential `tdv_…` | one device (the app derives it from the sync key and a secret device id; random without encryption) | list, rename, remove, settings, activity, approve pairings, change its own credential |
| phrase sign-in `trp_…` | the recovery words ("Recovery phrase as the account") | as a device, plus `POST /v1/devices` |
| API, capture, member and other tokens | unchanged | `403 devices_forbidden` |

A device credential opens the library's namespace like the configured token (sync, REST, events, CalDAV Basic, MCP): nothing
else changes for API tokens, capture tokens, webhooks, shared-space member tokens, publishing or the CLI. The apps migrate
themselves at their next sync: a device holding the configured token or a phrase sign-in token registers a credential and
forgets the old token.

**Routes.**

- `GET /v1/devices` → `{devices: [{id, name, platform, how: "token" | "paired" | "recovery", createdAt, lastSeenAt, lastIp
  (coarse: /24 or /48), current}], removed: [last 20], settings: {wipe}, you, via}`.
- `POST /v1/devices` `{id (22 base64url), credential (tdv_ + 43), name, platform}` (configured token, setup key or phrase
  sign-in): registers a device; the same id and credential again is a no-op (`200`), a removed id or credential `409 removed`,
  at most `TRELLIS_SYNC_MAX_DEVICES` devices.
- `PATCH /v1/devices/:id` `{name}`: rename. `DELETE /v1/devices/:id`: remove (its own id: sign out, never erased). The old
  credential then gets `401 {error, code: "device_removed", device, wipe, reason}`, its event streams close and the secrets it
  created are revoked.
- Tokens tied to no device (made with the setup key or the configured token, or before devices had keys) stay when a
  device is removed. `GET /v1/devices` lists them as `untied: [{id, kind, label, createdAt, lastUsedAt, legacy, endsAt,
  spaceId?}]` (and `legacyDays`); `DELETE /v1/devices/untied/:id` revokes one, `DELETE /v1/devices/untied` all of them,
  `DELETE /v1/devices/:id?untied=1` removes a device and revokes them too (`untiedRevoked`), `POST
  /v1/devices/untied/:id/keep` keeps a legacy one past `TRELLIS_SYNC_LEGACY_TOKEN_DAYS`. A space member token linked by a
  device (`POST /v1/spaces/:id/link`) is tied to that device.
- `PUT /v1/devices/:id/credential` `{credential, others: "remove"?}` (that device only): a new credential after a key rotation;
  `others: "remove"` removes every other device (reason `rotated`, never erased).
- `GET`/`PATCH /v1/devices/settings` `{wipe}`: "Erase removed devices" (default `true`): a removed device erases its local
  data the next time it connects.
- `GET /v1/devices/activity?since=<ISO>` → `{activity: [{id, at, kind: added | readded | removed | signed-out | renamed |
  rekeyed | pair-locked, device, name, by, byName, wipe, minutes, text}]}` (the last 100; `pair-locked`: wrong pairing codes
  paused pairing for `minutes`). Each entry also goes to the library's `/v1/events`
  streams (event `devices`; not to a removed device's) and, for additions and removals, as a Web Push notice (no names with
  private previews; not to the removed device's subscriptions).
- Pairing, new device (no token; the request's one-time secret in `X-Pair-Secret`): `POST /v1/devices/pair-request`
  `{pub, name, platform, prev?}` → `{id, secret, code (8 digits), expiresAt}`; `GET /v1/devices/pair-request/:id`;
  `POST …/:id` `{step: "commit" | "reveal" | "complete"}`. Approving device (a device or admin token): `POST
  /v1/devices/pair/claim` `{code, pub}`, `GET /v1/devices/pair/:id`, `POST /v1/devices/pair/:id` `{step: "nonce" | "approve"
  (box: {iv, ct}, sealed end to end) | "deny"}`. Requests live in memory for `TRELLIS_SYNC_PAIR_TTL_MS`. Every one of these
  routes is rate limited (the `TRELLIS_SYNC_PAIR_*` settings above; docs/SECURITY-MODEL.md 5d "Pairing limits").
- `GET /v1/setup-key` → `{set, retired}` (configured token or setup key); `POST /v1/setup-key` (configured token or setup key,
  **only while no server administrator has a second factor**) → `201 {key, retired: true}`, the key shown once: a new `tsk_`
  setup key, which replaces an earlier one and retires the configured token for this library (DATA_DIR/_setup.json). Once an
  administrator is enrolled it answers `403 {code: "admin_required"}`: rotate on the administration page instead
  ([Server administration](#server-administration)).

**Device keys** (docs/SECURITY-MODEL.md "5h"). `POST /v1/devices` and the pairing's `complete` step take an optional
`proofKey` (a P-256 public key, SPKI DER in base64url; `400 bad_proof_key` otherwise). `PUT /v1/devices/:id/proof-key`
`{proofKey}` (that device only, proven with the key it registers) binds an existing credential once: the same key again is
`200 {already: true}`, another key `409 key_exists`. A bound credential needs `X-Trellis-Proof` on every request (also
rejected through Basic); `GET /v1/devices` marks each device `bound`, and the admin page lists the devices still
bearer-only. A device that lost its key is removed and paired again.

**Command line.** `trellis devices [--json]` lists the devices. `trellis setup-key rotate [--yes]` makes a new setup key,
prints it once and saves it as the client's token (not when the token came from `TRELLIS_TOKEN`).

## Access secrets

What opens a library without being one of its devices: API and capture tokens, MCP secrets, and the calendar, contacts,
webhook and e-mail addresses (`src/access-watch.js`; docs/SECURITY-MODEL.md "5j. Assumed breach"). All routes need a full
sign-in of the library (a device, the setup key or the configured token); tokens are refused.

- `GET /v1/access` → `{secrets: [{kind, id, name, createdAt, expiresAt, pausedAt, reads, last, n, b, f, nets}], days: 30,
  outgoingPaused}`: `n` requests, `b` bytes read, `f` whole copies and `nets` coarse networks in that time. The counts are in
  `DATA_DIR/<library>/access.json`.
- `POST /v1/access/:kind/:id` `{action: "pause" | "resume" | "revoke"}`. A paused secret is answered `403 {code:
  "secret_paused"}` everywhere. Resuming one that was paused for reading too much lets it read twice as much from then on.
- `POST /v1/access/cut-off` `{devices?: true}` → `{revoked: {<kind>: n}, devices: n}`: revokes them all and stops what the
  server sends out for the library (webhooks, before-write hooks, integrations). With `devices`, every other device is
  signed out as well; none is erased.
- `POST /v1/access/outgoing` `{}`: lets it send out again.
- `POST /v1/access/decoys` `{label}` → `{secret, id, label}`: a decoy (`src/decoy.js`), shown once. It looks like an API token
  and opens nothing. Leave it where only a thief would find and try it; `label` says where. It is listed with `decoy: true` and
  removed with `{action: "revoke"}`. Whoever tries one gets the answer of any wrong token; the devices are told
  (`secret-decoy`), and tokens and secret addresses from that address (IPv6: its /64) are refused for a day. Devices and the
  library's own key go on working from there. `POST /v1/access/decoys/release` `{}` ends the refusal early.

The devices hear of a new secret, a new network, a whole copy, far more read than usual, a pause and a cut-off in the
activity log (`GET /v1/devices/activity`, kinds `secret-made`, `secret-net`, `secret-copy`, `secret-heavy`, `secret-paused`,
`secret-cut`, `secret-decoy`), the event stream and Web Push. Taking the whole library with an API token (`GET /v1/data`, `POST /v1/delta`) needs
the `library` scope with `read`; the command line with an encrypted library uses those routes, so give its token both.

## Hosted accounts

Off unless `TRELLIS_SYNC_SAAS=1` (src/accounts.js, account-orgs.js, account-gdpr.js, account-util.js; operator guide in
[docs/saas.md](../docs/saas.md)). People sign up with an e-mail address and a passphrase, verify the address from a link,
and get one personal library with a random id (never derived from the address). The app shows its account screen
(Settings → Sync → Account, `app/js/sync/account.js`) only when this server serves the page and answers
`GET /account/api/info` with `{saas: true}`; `/health` carries the same object as `saas`.

- **Sessions.** An HttpOnly, `SameSite=Strict` cookie (`__Host-trellis-acct` over HTTPS, `trellis-acct` on a loopback
  address), idle timeout 7 days, at most 30 days. Every state-changing call needs `Content-Type: application/json`, a
  same-origin `Origin` / `Referer` and the `X-Trellis-CSRF` value from the last answer. Bearer tokens never open account routes.
- **E-mail.** Verification, reset, invitation and notice mails go through SMTP (`TRELLIS_SYNC_SMTP_*`) or GOV.UK Notify.
  Links use `TRELLIS_SYNC_PUBLIC_URL` (the request's host only on a loopback address) and the fragment, so the token is
  never sent to a server or logged: `#trellis-verify=`, `#trellis-reset=` (1 hour), `#trellis-invite=` (7 days). Links
  are HMAC-signed, expire and work once. Mails are sent in the background, so answers take the same time whether or not
  the address has an account (sign-up and reset always answer `202`; sign-in answers `401` alike for a wrong passphrase
  and an unknown address).
- **Passphrases** are hashed with scrypt (N=2^15, r=8, p=1), 10–1024 characters. Sensitive calls (export, deletion,
  passphrase change, adding a passkey, deleting or transferring an organisation) ask for it again.
- **Devices.** `POST /account/api/devices {id, credential, name}` registers a device credential (the format of
  [Devices](#devices)) on the account's library; the device then syncs on `/v1` like any other.

| Route (`/account/api/…`) | What it does |
|---|---|
| `GET info` | `{saas, signup, passkeys, name, deleteGraceDays}` |
| `POST signup {email, passphrase}` → `202` | sends the verification link (or an "already registered" notice to the owner) |
| `POST verify {token, passphrase}` → `201` | creates the account and library, signs in |
| `POST signin {email, passphrase}`; `POST signin/passkey/options`, `POST signin/passkey {credential}` | sign in |
| `POST reset-request {email}` → `202`; `POST reset {token, passphrase}` | reset; every session ends |
| `POST signout`; `GET me`; `POST passphrase {current, passphrase}` | |
| `GET sessions`, `DELETE sessions/:id` | the account's browsers |
| `POST passkeys/options {passphrase}`, `POST passkeys {credential, name}`, `DELETE passkeys/:id` | passkeys (discoverable) |
| `GET devices`, `POST devices`, `DELETE devices/:id` | the library's devices |
| `POST export {passphrase}` | the GDPR export, a ZIP: account, sessions, devices, index entries (no hashes), the library's files, the spaces it created, organisations, audit entries |
| `POST delete {passphrase}` → `202`; `POST delete/cancel` | deletion after the grace period (`409 owns_orgs` while it owns organisations); the library is off meanwhile |
| `GET orgs`, `POST orgs {name}`, `POST orgs/accept {token}` | organisations |
| `GET`/`PATCH {name}`/`DELETE {passphrase}` `orgs/:id` | one organisation (non-members: `404`) |
| `GET`/`POST {email, role}` `orgs/:id/invites`, `DELETE orgs/:id/invites/:iid` | invitations (owner, admin; admins invite members only) |
| `PATCH orgs/:id/members/:accountId {role}`, `DELETE orgs/:id/members/:accountId` | roles (owner), removal (owner, admin; anyone may leave; the owner can't) |
| `POST orgs/:id/transfer {to, passphrase}` | ownership to a member; the old owner becomes admin |
| `GET`/`POST {spaceId}`/`DELETE orgs/:id/spaces[/:spaceId]` | link a shared space the caller's library created |

The server administrator sees accounts at `/admin/api/accounts` (list, one, `POST :id/delete {confirm: true}`,
`POST :id/delete/cancel`), on the admin page's Accounts tab, and on the command line: `trellis-sync-server account list |
export <email> [--out FILE] | delete <email> [--now] [--force] | cancel-delete <email>` (server stopped; see docs/saas.md).

## Billing

Off unless `TRELLIS_SYNC_BILLING=stripe` with hosted accounts on (src/billing.js, billing-stripe.js, billing-plans.js,
billing-config.js; operator guide in [docs/saas.md "Billing"](../docs/saas.md#billing); threat model in
[docs/SECURITY-MODEL.md §5g](../docs/SECURITY-MODEL.md)). Node built-ins only: the Stripe API is called over HTTPS with
form-encoded bodies, an `Idempotency-Key` on every POST and one retry.

- **Plans** come from `TRELLIS_SYNC_BILLING_PLANS`. A plan's limits replace the server-wide ones for the payer: per account
  library the storage budget (`storageQuotaBytes`, 507 past it), `data.json`'s size (`maxDataBytes`, 507), spaces created
  (`spacesMax`) and their members (`spaceMaxMembers`), devices (`maxDevices`), organisations owned (`orgsMax`); per
  organisation the seats (`seats`). A plan change applies within a minute (at once on the node that made it); a lowered
  budget refuses growth, never deletes.
- **Who pays.** An account buys plans with `"for": "account"`; an organisation's owner buys plans with `"for": "org"`
  for it, and the subscription's quantity follows the members (`org.seats`; a failed update is retried hourly).
- **The plan in force**: an administrator's comp; else the subscription's plan while it is `active` / `trialing`, or
  `past_due` / `unpaid` within the grace period; else `free`. Changes are audited (`account.plan`, `org.plan`,
  `billing.*`) and mailed (payment failed, moved to free, subscription ended).
- **Webhook** `POST /billing/stripe/webhook`: Stripe-Signature HMAC-SHA256 over `<t>.<raw body>` (constant-time,
  timestamp tolerance), each event id acted on once (7 days), the other mode (test / live) ignored, only customers this
  server made. Handled: `checkout.session.completed`, `customer.subscription.created` / `.updated` / `.deleted`,
  `invoice.payment_failed`, `invoice.paid` / `invoice.payment_succeeded`. Signature failures answer `400`, failures to act
  `500` (Stripe sends again).
- **Deletion.** A deletion request sets the subscription to end with the paid period; the purge (or deleting an
  organisation) cancels it at once. The Stripe customer and its invoices stay in Stripe.

| Route | What it does |
|---|---|
| `GET /account/api/billing` | `{enabled, testMode, plans: [{id, name, for, description, intervals, limits}], account: {plan, status, interval, currentPeriodEnd, cancelAtPeriodEnd, graceUntil, comp, portal}, orgs: [the organisations the caller owns, same fields]}` |
| `POST /account/api/billing/checkout {plan, interval?, org?}` | a Checkout Session → `{url}` (`409 subscribed` while a subscription runs: change it in the portal) |
| `POST /account/api/billing/portal {org?}` | a Customer Portal session → `{url}` (`409 no_customer` before the first checkout) |
| `POST /billing/stripe/webhook` | Stripe's events (no session; the signature authenticates) |
| `GET /admin/api/billing` | mode, grace days, plans with price ids, webhook counters (full admin session) |
| `GET /admin/api/billing/subscriptions` | every payer: plan, billed plan, status, interval, seats, period end, grace, comp, customer id |
| `POST /admin/api/billing/accounts/:id/plan {plan \| null, note?}`, `…/orgs/:id/plan` | comp a plan (or end the comp); audited `billing.comp` |

The account routes take the session cookie and CSRF header of [Hosted accounts](#hosted-accounts); provider failures
answer `502 provider_error` without Stripe's message.

## Server administration

`/admin` is a small page the server serves itself (no web-app folder needed) for the person who runs the server
(src/admin.js, src/admin-page.js, src/totp.js, src/oidc.js; threat model in docs/SECURITY-MODEL.md §4 "Server
administration"). Administrators are server operators, apart from the libraries' tokens and devices. They can:

- see every library (by a 12-character id), its devices and its tokens and secret addresses (never a secret);
- revoke an API, capture, calendar, MCP, broker, e-mail-in, incoming-webhook or Slack token, or a phrase sign-in;
- remove a device (it is signed out at once; erase follows the library's setting, or `?wipe=0|1`);
- rotate a library's setup key (shown once; the configured token is retired);
- see every device of every library, the shared spaces (read-only: members are managed by each space's owner and admins);
- read the audit log with filters and check its hash chain;
- list and revoke admin sessions (each shows how it was signed in), add administrators, make new recovery codes, replace
  their authenticator, add, rename and remove passkeys and security keys, and require phishing-resistant MFA.

Library tokens, device credentials, API, capture and member tokens keep working for sync exactly as before; they never
reach `/admin/api` (`401`).

**Sign-in.** Two steps. Step one: name and password (scrypt, N = 2^15), or single sign-on. Step two: a passkey or
security key (WebAuthn, below), a 6-digit TOTP code (RFC 6238: HMAC-SHA1, 30-second steps, the code of the step before or
after also accepted, each step used once) or one of 10 single-use recovery codes (stored as SHA-256). Wrong passwords count per IP (`TRELLIS_SYNC_AUTH_FAILURE_MAX`) and per
name (10 per 15 minutes); wrong codes count per administrator (5 per 15 minutes, then the code step is locked: `429
mfa_locked` with `Retry-After`) and per IP. The step-one session lasts 5 minutes (15 for enrolment); a full session ends
after 12 hours unused or 7 days after sign-in.

**Sessions.** A random 256-bit token (`tads_…`, kept as SHA-256 in `DATA_DIR/_admin.json`), in an `HttpOnly;
SameSite=Strict` cookie (`__Host-trellis-admin; Secure` over https), or `Authorization: Bearer tads_…` for scripts (sign
in with `{"bearer": true}`). Writes with the cookie need the `X-Trellis-CSRF` header (the session's value, in every
session answer), JSON bodies, and this server's `Origin` when the browser sends one. `/admin` never answers CORS. Sign-in
over plain http is refused except on a loopback host or with `TRELLIS_SYNC_ADMIN_ALLOW_HTTP=1`.

**Bootstrap and the setup key.** While no administrator exists, the page asks for a library's setup key (the configured
token, or a rotated `tsk_` key), a name and a password, and then for TOTP enrolment (QR code and the key as text, a code
to confirm, the 10 recovery codes once). Or on the host: `trellis-sync-server admin create <name>` (the password from a
no-echo prompt or standard input). As soon as one administrator has a second factor, the setup key is **bootstrap-only**:
bootstrap is closed (`409 admin_exists`) and `POST /v1/setup-key` answers `403 admin_required`. Until then everything
works as before and the server logs a warning at start (`admin_not_enrolled`).

**Host command line** (works on the data directory, no network; each change is in the audit log as actor `cli`):

```bash
trellis-sync-server admin create <name>      # a new administrator (enrols TOTP at the first sign-in)
trellis-sync-server admin list
trellis-sync-server admin reset-mfa <name>   # emergency: lost authenticator, passkeys and recovery codes
trellis-sync-server admin passkeys <name>    # list an administrator's passkeys and security keys
trellis-sync-server admin remove-passkey <name> <id|name|all>   # lost key: remove it (sessions ended)
trellis-sync-server admin password <name>    # new password, sessions ended
trellis-sync-server admin delete <name>
trellis-sync-server admin sign-out-all
trellis-sync-server audit verify             # check the audit log's hash chain (exit 1 on a problem)
```

All take `--data-dir DIR` (else `TRELLIS_SYNC_DATA_DIR`, else `./data`).

**Single sign-on (OpenID Connect).** For Authelia, Authentik, Keycloak, Google and other providers: set
`TRELLIS_SYNC_OIDC_ISSUER`, `_CLIENT_ID` (and `_CLIENT_SECRET` for a confidential client), register
`<public URL>/admin/oidc/callback` as the redirect URL, and list who may administer in `TRELLIS_SYNC_OIDC_ALLOWED`
(subjects, or e-mail addresses the provider marks verified). Authorization Code flow with PKCE (S256), state and nonce;
the state is bound to the browser with a short `SameSite=Lax` cookie; the ID token must be RS256 or ES256, signed by a key
from the provider's JWKS, with the right `iss`, `aud` (and `azp`), `exp`, `iat` and `nonce`. The provider must be https
(loopback http is allowed for a provider on the same machine). The first sign-in of an allowed subject creates its
administrator account. By default TOTP is still enrolled and asked after the provider; `TRELLIS_SYNC_OIDC_TRUST_MFA=1`
lets the provider's own sign-in count as both factors (use it only when the provider enforces MFA).

**Routes** (`/admin/api/…`, JSON): `GET state` (public: bootstrap needed, enrolled, SSO on, the current session);
`POST bootstrap` `{setupKey, name, password, bearer?}`; `POST login` `{name, password, bearer?}`; `POST login/mfa`
`{code}` or `{recovery}`; `POST logout`; `POST totp/new` (`{code}` when replacing) → `{secret, uri, qr}`; `POST
totp/confirm` `{code}` → `{recoveryCodes}`; `POST recovery-codes` `{code}`; `GET sessions`, `DELETE sessions/:id`;
`GET`/`POST admins`, `DELETE admins/:id`; `GET audit?action=&actor=&result=&q=&since=&limit=`, `GET audit/verify`;
`GET devices`; `GET spaces`; `GET libraries`, `GET libraries/:ns`, `POST libraries/:ns/setup-key` `{confirm: true}`,
`DELETE libraries/:ns/tokens/:kind/:id`, `DELETE libraries/:ns/devices/:id[?wipe=0|1]` (`:ns`: the full namespace or a
unique prefix of 8+ characters). `GET /admin/oidc/start`, `/admin/oidc/callback`.

**Passkeys and security keys** (src/webauthn.js, package m-webauthn). At first enrolment ("Use a passkey or security key
instead") or on the Account tab, an administrator registers WebAuthn credentials: ES256 (P-256) or RS256 keys, user
verification required (`TRELLIS_SYNC_ADMIN_PASSKEY_UV=preferred` relaxes it), resident key preferred, attestation
"none" (other formats are accepted but their statement is not checked: recorded as "unverified"). The server checks
everything itself with node:crypto: the attestation object (a small CBOR decoder), clientDataJSON's type, challenge (32
random bytes, single use, 3 minutes, bound to the session) and origin, the RP id hash, the user-present and
user-verified flags, and at sign-in the signature over the authenticator data and the client data hash and the signature
counter (a counter that does not go up is refused and audited `admin.passkey-clone-suspected`). The RP id is the host
name the page is opened under (`TRELLIS_SYNC_ADMIN_RP_ID`), so open `/admin` by name, not by IP address. A full session
confirms a new passkey with a current one (or a TOTP code); removing the last second factor is refused. The session
records how step two was done (`amr`: `pwd`/`oidc`, then `otp`, `hwk` (device-bound key), `swk` (synced passkey) or `rec`).

**Requiring phishing-resistant MFA.** `TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT=1`, the Account tab's switch (a
server setting in `_admin.json`, audited `admin.policy`), or the per-administrator box. Then TOTP is refused (`403
phishing_resistant_required`) for an administrator who has a passkey; one without a passkey gets, after password and
TOTP, a 15-minute session that can only add a passkey. Recovery codes stay a break-glass path: allowed, audited as
`admin.recovery-used` with `bypass: "phishing-resistant"`, and the session (30 minutes) is limited to the Account tab
(add a passkey, rename or remove the lost one) under a warning banner; signing in with the new passkey opens the console.
With single sign-on trusted for MFA, the provider must report a phishing-resistant method in `amr` (or what
`TRELLIS_SYNC_OIDC_REQUIRE_AMR` / `_ACR` say); many providers need configuration to send `amr`.

**Passkey routes:** `POST webauthn/register/options` (`{code}` or `{assertion}` from a full session) → `{publicKey}`;
`POST webauthn/register/verify` `{name, credential}`; `POST webauthn/auth/options` → `{publicKey}`; `POST login/passkey`
`{credential}`; `GET passkeys`, `PATCH passkeys/:id` `{name}`, `DELETE passkeys/:id`; `GET`/`PUT settings`
`{requirePhishingResistant}`; `POST admins/:id/policy` `{requirePhishingResistant}`. Byte fields are base64url.

## Audit log

`DATA_DIR/_audit.log` (src/audit-log.js) records security events as JSON lines, mode 0600: administrator sign-in
(success and failure, with how it was done), MFA enrolment and reset, passkeys added, renamed or removed, suspected key
clones, the phishing-resistant policy, recovery-code use, lock-outs, sessions revoked, administrators created or
removed; setup-key use and rotation; token and secret-address creation and revocation; devices added, removed (with or
without erase), renamed settings, key rotations and pairing locks; shared-space creation, deletion and membership changes;
configuration changes through the API (`config.change`, the area only). Each line has `seq`, `t`, `event`, `actor`
(`admin:<id>`, `device:<id>`, `token:<ns prefix>`, `setup:<ns prefix>`, `api:<id>`, `cli` …, never a secret), `ip`
(coarse: IPv4 /24, IPv6 /48), `ua`, `result` (`ok` / `fail`), `target` and the event's fields. Strings pass the log
scrubber (src/log.js), so a secret passed by mistake is masked.

**Tamper evidence.** Each line carries `prev` (the previous line's hash) and `h` = SHA-256 of `prev` and the line;
`DATA_DIR/_audit.head` keeps the newest `{seq, h}`. `trellis-sync-server audit verify` (and the admin page's "Check the
chain", `GET /admin/api/audit/verify`) recomputes the chain and reports edited, deleted, inserted or moved lines and lines
cut from the end. Rotation (`TRELLIS_SYNC_AUDIT_MAX_BYTES`, `TRELLIS_SYNC_AUDIT_KEEP`) carries the chain into the next file;
once old files are rotated away the chain is checked from the oldest file kept. Lines written by servers before 2.0.0-beta.1
(no hash) are counted, not checked. Someone with write access to the data directory can still rewrite the whole log and its
head consistently: for stronger evidence copy the log (or just `_audit.head`) somewhere else regularly.

The backup tool copies the audit files and `_admin.json`; `trellis-sync-server verify <backup>` also checks the backup's
audit chain (exit 1 when broken; a restore warns but still restores).

## Shared spaces

Off unless `TRELLIS_SYNC_SPACES=1` (src/spaces.js, src/space-authz.js; design in docs/P2P-MULTIUSER-PLAN.md Feature 2;
contract in app/CONTRACT.md "Shared spaces"). A space is a library several people share. It is a namespace of its own,
`sha256("space:" + spaceId)`, so its data, attachments, blobs, storage quota, delta log, node keys and encrypted relay are
separate from every personal library and every other space. A space namespace is never a configured one: calendar feeds,
MCP, the broker, e-mail in, webhooks, CalDAV and every server-token route can never reach it.

People reach a space with **member tokens** (`tmem_…`, 256 bits, stored as sha256, shown once): one per member and device.
The member's role (`owner`, `admin`, `editor`, `commenter`, `viewer`, or `pending` before approval) is read from
`DATA_DIR/<ns>/space.json` on every request.

| Route | Who | Notes |
| --- | --- | --- |
| `POST /v1/spaces` | server token (`TRELLIS_SYNC_SPACE_CREATORS`) | `{name, node, memberName?, e2e?, signPub?, dhPub?}` → `201 {spaceId, memberId, token, role: "owner", name, e2e}`. `node` is the creating device's HLC node id for the space. `409 spaces_max` past `TRELLIS_SYNC_SPACES_MAX`. |
| `GET /v1/spaces` | server token | The spaces this token created: `{spaces: [{id, name, createdAt, e2e, members}]}`. |
| `GET /v1/spaces/:id` | member (pending too) | `{id, name, e2e, createdAt, keyEpoch, myId, myRole, status, settingsAllow, members: [{id, name, role, nodes}], pending?, rekey?}` (`pending` for admins; `rekey {kids, since, epoch}` in an e2e space an organisation removal left due a new key, until an admin's device has removed those keys and rotated); a pending member gets only its own status. |
| `POST /v1/spaces/:id/link` | server token (device credential) | `{memberToken}` of a member of this space: ties that membership to the caller's library so an organisation removal of the account finds it (hosted accounts). `200 {ok, spaceId, memberId, linked}`, idempotent; `404 member_unknown` (no such member of this space), `409 member_linked` (tied to another library). The member token keeps working as before; audited `member.link`. |
| `DELETE /v1/spaces/:id` | owner | Revokes every member token and deletes the space's namespace directory. |
| `PATCH /v1/spaces/:id` | admin+ | `{name?, settingsAllow?}`. `settingsAllow` (synced settings keys editors may change) never takes `syncedPlugins` or `workspaces`. |
| `POST /v1/spaces/:id/invites` | admin+ | `{role, mode: "approve" \| "link", expiresIn (seconds, 60…TRELLIS_SYNC_INVITE_MAX_TTL), maxUses (1–100, default 1), keyWrap?}` → `201 {inviteId, secret, role, mode, maxUses, expiresAt}`. The 128-bit secret is shown once; the space keeps its sha256. Admins may invite editors, commenters and viewers; only the owner invites admins (`403 role_not_grantable`). Default mode `approve`. |
| `GET /v1/spaces/:id/invites`, `DELETE /v1/spaces/:id/invites/:inviteId` | admin+ | List (`state`: active, expired, used, revoked; no secrets) and revoke. |
| `POST /v1/join` | no token | `{spaceId, secret, name, node, signPub?, dhPub?}` → `201 {spaceId, name, memberId, token, role, status: "active" \| "pending", keyWrap?}` (link mode: active; approve mode: pending until approved). `{…, preview: true}` → `{spaceId, name, role, mode, expiresAt}` without using the invite. `404 invite_invalid`, `410 invite_expired` / `invite_used` / `invite_revoked`, `409 node_taken` / `members_max`, `429` past the join limits. The app's invite link is `#join=<host>/<spaceId>.<secret>`: the secret stays in the URL fragment. |
| `POST /v1/spaces/:id/members/:memberId` | admin+ | `{approve: true}` (a pending member becomes active with its invite's role) or `{role}`. Admins manage editors, commenters, viewers and pending members and never grant admin; the owner manages everyone else; nobody changes their own role; ownership moves only by transfer. |
| `DELETE /v1/spaces/:id/members/:memberId` | yourself, admin+ | Leave (not the owner: `409 owner_leaves`) or remove (admins: editors and below and pending members; the owner: anyone else). At once: the member's next and in-flight requests get `403`, its token is revoked, and its nodes and node keys leave the delta log. Its node ids stay reserved in the space. |
| `POST /v1/spaces/:id/transfer` | owner | `{to}`: an active member becomes the owner, the owner an admin. |
| `POST /v1/spaces/:id/comments` | commenter+ | `{coll: "tasks" \| "projects" \| "pages", id, op: "add" \| "edit" \| "delete", comment: {id?, text, parent?, bid?, start?, end?, quote?, resolved?}}`. The server writes the record's `comments` with `by` = the member: add, and edit or delete only your own (`403 own_comment`; admins and the owner delete any). Stamped with the member's node when the record has current clocks, so concurrent comments merge item by item. |
| `GET`/`POST /v1/spaces/:id/roster` | viewer+ (e2e spaces) | Step S8: `GET` → `{genesis, ops, epoch, heads}`, the signed roster. `POST {ops: [1-16 signed ops]}`: each signed by the poster's own key (`403 roster_signer`), verified with the vendored `lib/roster.js` and stored only if the roster applies it without undoing an earlier op (`403 roster_refused`, `409 roster_parents` / `roster_conflict` / `roster_genesis` / `roster_unknown_member` / `roster_node`); `space.json` follows (add lets a pending member in, remove revokes at once, rotate sets `keyEpoch`). In an e2e space plain approve, role change, removal of another active member and transfer answer `409 e2e_roster`. |
| `GET /v1/spaces/:id/keys/mine` | viewer+ (e2e spaces) | `{kid, epoch, wraps: {epoch: wrap}}`: the space key wraps the signed roster holds for the caller's device key. |
| `GET /v1/spaces/:id/comments?since=n`, `POST …/comments {sealed}` | viewer+ / commenter+ (e2e spaces) | Sealed, signed comment operations, stored as they are (the last 2,000) and applied by the members' devices; `POST` only with the poster's own key; a plain comment body answers `400 e2e_sealed`. |
| `GET /v1/spaces/:id/audit` | admin+ | The last 500 membership events (create, patch, invites, joins, approvals, role changes, removals, leaving, transfer). Every one of them, failed joins and deletion also go to `DATA_DIR/_audit.log`, never with a secret or token. |

**The role gate.** Before any `/v1` route runs, a member token's method and path must match an entry of `POLICY` in
src/space-authz.js that names a role the member has; anything else is `403 {code: "space_forbidden"}` (default deny).
Viewers read (`GET /v1/data`, tasks, projects, areas, sections, pages, search, attachments) and pull by delta (never as a
known node); editors also write (`PUT /v1/data`, delta pushes and sealed batches, REST writes, attachments and blobs);
commenters also add, edit and delete their own comments (`POST /v1/spaces/:id/comments`); admins also clean up orphaned
attachments, publish the space's items and manage invites and members below admin; the owner also manages admins,
transfers and deletes the space. Every member opens the live channel and sends presence and cursors on it (`GET` /
`POST /v1/live`); its edit messages need editor. Capture, `/v1/events`, `/v1/presence`, tokens, secret
addresses, integrations, push, webhooks, plug-in fetch, `fetch-ics`, link previews and Unsplash are refused to members. A
member's delta requests and `?delta=` claims must name one of its own nodes (`403 node_not_member`). Every write and delta
request re-checks the member's role under the namespace lock, so one already waiting when the member is removed or demoted
is refused too (`403 member_removed` / `space_forbidden`).

**Content rules (plain spaces).** On top of the gate, every write of a member (delta pushes, `PUT /v1/data`, REST) is
checked by src/space-content.js: settings only from the space's `settingsAllow` (`403 setting_not_allowed`), `createdBy`
on a new record must be the member's own id and never changes (`403 created_by`; REST creates get it), nothing a clock
of another member names may win the merge or land in the stored copy (pushed clocks the server does not already hold
must be the member's own, except entries the merge settles in the server's favour, checked again on the merged result;
values are bound to their clocks; a purge of a record the space never held or another member wrote last must name one
of the member's devices), a record with current clocks cannot be replaced by one without (`403 forged_clock`; such a copy
names only the member in `modifiedBy`, `403 modified_by`), and no encrypted data (`403 encrypted_not_allowed`). The
space remembers, server-side only, the records it purged and the clock entries it let go of (`DATA_DIR/<ns>/grave.json`, `seen.json`,
bounded), so a device that had not seen a purge can still revive the record with its own edit (app/CONTRACT.md "Shared
spaces"). Publishing a space's
items (`/v1/publish…`) is for its admins and owner. A server-token publish naming a space's workspace is refused
(`403 space_content`); so is one whose ref names a live record of a space created with the same token. That ref check
is best-effort (only the caller's own spaces, from an in-memory index); the app enforces the rule.

**The space's workspace.** Every record the server merges or writes into a space's namespace gets `workspaceId` =
`"sp" + spaceId`, the workspace id every member's app uses for the space, so a record created over REST (or pushed with
another workspace) is the space's like the rest and members' copies stay identical to the server's.

**The app** (app/CONTRACT.md "Shared spaces on the device"): Settings → Sync → Shared spaces (Labs) creates a space on the
device's own sync server, makes invite links (`https://<app>/#join=<host>/<spaceId>.<secret>`) and manages members; a
joined space is a workspace of its own that syncs by delta with the member token, next to the personal library and never
mixed with it. For a browser app on another origin, add that origin to `TRELLIS_SYNC_CORS_ORIGINS`.

**Adding a route.** A `/v1` route takes three steps. Declare it in `src/inbound-routes.js` (its methods, path, query
and body). Register its handler under that entry's id in a family of `src/handlers/`, wired in `src/app.js`, either
by id or for a whole path tree (`trees`, which answers its own 404); the server will not start with an authenticated
entry that has no handler (`src/route-handlers.js` `assertServed`), and a handler for an id the gate does not declare
stops it too. Give its family a `POLICY` entry in `src/space-authz.js`: a role, or `{deny: "reason"}` (an exemption,
with its reason). test/space-authz.test.js fails for a family without one, found both in the gate's table (SA-06) and
in every src/*.js file (`seg[0] === "x"`, `"/v1/x"`, `\/v1\/x`, `Object.hasOwn(TABLE, seg[0])`, SA-01); it also checks
every family × path × method × role against its own expectation table, so granting members a new capability needs that
table changed as well.

### Collaboration in shared spaces

`src/space-collab.js`, behind the same default-deny role gate (`src/space-authz.js`), member tokens only:

| Route | Role | What |
|---|---|---|
| `GET /v1/spaces/:id/chat?since=n` | viewer+ | The space's chat operations after `n` (`{seq, floor, ops, more}`, at most 500 a page; the last 5,000 are kept). |
| `POST /v1/spaces/:id/chat` | commenter+ | One operation: `{op: "msg", id, text, reply?, ref?: {coll, id}}`, `{op: "edit", id, text}` (own messages, `403 own_message`), `{op: "del", id}` (own; admins and the owner any), `{op: "react", id, emoji, on}`. |
| `POST /v1/spaces/:id/notify` | commenter+ | A mention notice `{to: [memberId ≤ 20], kind: "mention", coll?, id?, title?, chat?, where?, excerpt?}` to active members other than the sender (`404 not_member`); a notice about an item (with its title, ≤ 120 characters) reaches only the recipients who may see that item. |
| `GET /v1/spaces/:id/inbox?since=n` | viewer+ | The caller's own notices after `n` (300 kept per member). |
| `GET` / `POST` / `DELETE /v1/spaces/:id/push` | viewer+ | The server's VAPID key; register (`{subscription, private, labels}`, https push services only, 4 per member) or remove the caller's own push subscriptions. A notice is pushed with the sender's name and excerpt, or with generic words when the device asked for private previews (app lock) and always in an end-to-end space. |

In an end-to-end encrypted space chat operations and notices are signed sealed boxes (`{sealed: {format: "trellis-space-box", v: 1, k: "chat" | "note", ch, epoch, kid, ctr, iv, data, sig}}`) of the member's own key (`403 roster_signer`; an epoch past the roster's `409 e2e_epoch`); plain bodies answer `400 e2e_sealed`, and plain spaces refuse sealed ones (`400 e2e_only`). The live channel announces `chat {n, by, at}` to every member and `notify {n, at}` to the recipient only. Tests: `test/space-collab.test.js`.

### Live channel of shared spaces

src/live.js (plan 2.7, step S6; app/CONTRACT.md "Live channel"). With spaces on and `TRELLIS_SYNC_LIVE` not `0`, a member
token opens a Server-Sent Events stream for its space and posts short-lived messages to the space's other members. It is
how the apps show who is on the same page or task, where their carets and selections are, and how an edit reaches the
others within about a second.

| Route | Who | Notes |
| --- | --- | --- |
| `GET /v1/live?tab=<id>` | member (viewer+) | SSE: `hello {me, tab, e2e, peers, cursors, at}` (what the others sent in the last 30 s), then `changed {by, at}` (the space's data changed; `by` = the writing member), `presence`, `cursor`, `op`, `member {member, event}` (roster changed: read the space again), `leave {member, tab?}`, `bye {reason}` (the stream ends: `removed`, `left`, `deleted`), `: ping` every 25 s. At most 4 streams per member, 64 per space, `TRELLIS_SYNC_LIVE_MAX_SUBS` in all. A server token gets `404` (personal libraries use `/v1/events`). |
| `POST /v1/live` | member (viewer+) | One message ≤ 4 KB, nesting ≤ 8: `{kind: "presence", tab, view, rec?: {coll, id}, on?}`, `{kind: "cursor", tab, rec, field, seg, a, h}` (block-editor positions `{b, n, i, o, pre?}`) or `{kind: "cursor", tab, rec, canvas: {x, y}, sel}` (whiteboard), `{kind: "op", tab, rec, field, seg, block, base, q, ops}` (step S7: at most 200 ops of one block's live session, each a Yjs update of the block's text, checked with the vendored `lib/live-text.js`), `{kind: "sync", tab, rec, field, seg, block, base, want: true}` (ask for a live session's state) and `{kind: "sync", …, to, toTab, nonce, part, parts, state}` (one piece, at most 3,600 characters and 64 pieces, of the answer; delivered only to member `to`, tab `toTab`), and `{kind: "changed"}` (`op`, `sync` and `changed`: editor+, else `403 live_forbidden`) → `202 {ok, delivered}`. Ops are relayed, never stored or applied. The message is rebuilt from the known fields only and stamped with the sender's member id and name from `space.json`; it reaches the space's other members only. `400 live_bad_message`, `413 live_too_large`, `429 live_rate`; end-to-end spaces take only `changed` and `{kind: "sealed", tab, w, epoch, kid, ctr, iv, data, sig?, to?, toTab?}` (step S8: every other message sealed by the members; `w` marks op / sync and needs editor; `to` delivers to one member; nothing kept; `403 live_e2e` for other kinds there, `400` for `sealed` in a plain space). |

Nothing is stored: messages live in memory (the last presence and cursor of each member's tab for 30 s) and never touch
`DATA_DIR`. Removing a member or deleting the space closes its streams at once (`bye`), and every ping re-checks that the
member is still in the space. A subscriber that stops reading misses messages (64 KB buffered) and is closed past 256 KB.
POST /v1/live of a member counts toward its own live rate instead of the per-IP and per-token request limits (cursors move
at typing speed).

**One process only.** Streams, the 30 s memory and the rate counters are per server process, like the other rate limits.
Several processes behind one address would split a space's members between them and each would see only its own; that
needs a shared bus (for example Redis pub/sub between the processes), which is out of scope. Run one process per data
directory (the supported setup).

## Signalling relay for direct sync

src/signal.js (plan 1.2, step P6; app/CONTRACT.md "Signalling"). Off unless `TRELLIS_SYNC_SIGNAL=1` (or
`TRELLIS_SYNC_SIGNAL_ONLY=1`, which also turns every other route off). Devices that are already paired in a direct-sync
group (Settings → Sync → "Sync directly between devices (Labs)", "Find my devices through my sync server") use it to
exchange WebRTC offers and answers without a code pair; their data never passes through it.

| Route | Who | Notes |
| --- | --- | --- |
| `POST /v1/signal` | server token | Exactly `{room, blob}`: a 43-character rendezvous id (derived on the devices from the group key, per key epoch and per day) and a sealed blob (base64url of version byte 1, a 12-byte IV and AES-GCM ciphertext, 541 to 16,384 bytes) → `202 {ok, id}`. Anything else is `400 signal_bad`; the same blob twice within 2 minutes `409 signal_replay`; `TRELLIS_SYNC_SIGNAL_RATE` posts a minute per token, then `429 signal_rate`; 100 rooms per token (`429 signal_rooms`), 64 blobs per room (the oldest go). |
| `GET /v1/signal?rooms=<id>[,<id>…]&after=<cursor>&wait=<s>` | server token | The rooms' blobs after the cursor (`{msgs: [{id, room, blob, at}], cursor}`); with `wait` (≤ 25 s) and nothing new, the request waits for the next blob. At most 4 rooms per read, 120 reads a minute and 8 waiting reads per token. |

API, capture and member tokens get `403`. Rooms belong to the token that wrote them. Blobs are kept in memory for 2 minutes
and never written to `DATA_DIR`; one process only. The relay sees which room a blob went to, its size and when; it cannot
read who sent it, to whom, or the connection details, and cannot forge one (the devices check the seal, the sender's
signature against their signed roster, the time and a nonce).

## Connecting Trellis apps

`client/trellis-sync-http.js` has no dependencies and works in the browser and in Node:

```js
const p = TrellisSyncHttp.createSelfHostedProvider({ baseUrl: "https://sync.example.com", token });
const { snapshot, etag } = await p.pull();
const merged = TrellisSync.mergeSnapshots(local, snapshot).snapshot;   // merge locally
await p.push(merged, { ifMatch: etag });   // on 412: pull again and repeat
```

In each app, open Settings → Sync → Self-hosted and enter the server URL and token. For the PWA or native webviews, add their origin to `TRELLIS_SYNC_CORS_ORIGINS`.

## Adding an integration

An integration (a module that talks to an outside service for a library: `src/integrations.js`, `int-*.js`,
`push-hooks.js`, `imap-watch.js`) is a factory, `createX({store, service, config, clock, logger, audit, ...})`, wired in
`src/compose.js`. It returns an object with these parts; only `route` is required.

| Part | What it is | Shared helper |
|---|---|---|
| `route(req, res, ctx)` | The authenticated `/v1/x` routes. Declare each in `src/inbound-routes.js` and register a tree in `src/handlers/integrations.js` (see "Adding a route" above); `ctx` gives `seg`, `M`, `ns`, `readJson` and `send`. The module answers its own 404. | `src/route-handlers.js` |
| `load(ns)`, `update(ns, fn)` | The library's state file. A missing file gives the defaults; a damaged one is refused. List credentials (tokens, passwords, webhook secrets) as sealed fields. | `src/ns-state.js` `createNsState` |
| `tick(now)`, `start(ms)`, `stop()` | Optional background work, a pass over the libraries this node serves, each on its own. `src/server.js` runs it on the primary only: add it to `startJobs` (`nm.startJob` counts runs for `/metrics`) and to `stopJobs`. | `src/ns-jobs.js` `createNsJob` |
| outgoing requests | Every request to an outside address goes through `safeFetch` with a named profile (allow-list, redirect rule, time and size limits). Add a profile; never call `createSafeFetch` in the module (`test/fetch-profiles.test.js` FP-01). | `src/fetch-profiles.js` |
| `publicRoute(req, res, p, ctx)` | Optional unauthenticated paths: incoming webhooks, OAuth return pages. Add its prefix to the public stage of `src/request-stages.js`, declare the paths in the gate, check the signature in constant time and use the `throttled` and `authFailed` callbacks it passes. | `src/request-stages.js` |

Test it against local fakes of the outside service (as `test/nextcloud.test.js` and `test/omniproject.test.js`
do); a test never calls a real provider.

## Connecting a new provider

`POST /v1/connect/:provider/:operation` lets an outside service create and update records. Each provider is a
declarative **manifest** (`src/connect-providers.js`), so connecting one needs no new endpoint code. The endpoint is off
for every library until its owner turns it on, and every call passes the inbound gate first (docs/SECURITY-MODEL.md,
"Connect endpoint").

**Turning it on and making a connection** (the library's own token; API tokens and member tokens get `403`):

| Route | Notes |
| --- | --- |
| `GET /v1/connectors` | `{enabled, changedAt, providers, connections}`. |
| `PUT /v1/connectors` | `{enabled: true \| false}`. When off, every call answers `403 connect_disabled`. Connections are kept. |
| `GET /v1/connectors/connections` | The connections: `id, label, provider, scope ("connect:<provider>"), projects, expiresAt, expired, signing, createdAt, lastUsedAt, rotatedAt` (custom connections also return their `custom` definition). Secrets are never listed. |
| `POST /v1/connectors/connections` | `{provider, label, expiresAt \| expiresInDays (required, 1–365), projects?, signing?, custom?}` → `201` with `token` (`tcon_…`) and, when signing, `signingSecret` (`tsig_…`). Both are **shown once**. The token is stored as its SHA-256; the signing secret stays in `DATA_DIR/_secrets.json` (0600) because the server must verify with it. At most 20 connections per library. `projects` limits the connection to those projects: new tasks land in the first one. |
| `POST /v1/connectors/connections/:id/rotate` | `{signing?}` → a new `token` (and a new `signingSecret` if the connection signs). The old token stops working at once. The connection keeps its id, so it keeps the records it created. |
| `DELETE /v1/connectors/connections/:id` | Revokes the connection. Its records stay. |

**A call.** Send `Authorization: Bearer tcon_…` and `Content-Type: application/json`, with a body of at most 64 KB. The
operations are `task.create`, `task.update-own`, `comment.create` and `ping`. Each manifest allows only some of them, and
others answer `400 operation_not_allowed`. An unknown provider is `404 provider_unknown`; an operation outside that set is
a `404` from the gate.

- **Signed calls.** If the connection has a signing secret, or the manifest says `hmac: "required"`, also send these headers:
  - `X-Trellis-Timestamp`: Unix seconds, within ±5 minutes of the server's clock;
  - `X-Trellis-Nonce`: 16 to 128 characters of `A-Z a-z 0-9 _ -`, single use for 10 minutes;
  - `X-Trellis-Signature: sha256=<hex>`: HMAC-SHA256 of `<ts>.<nonce>.POST.<path>.<raw body>` with the signing secret.

  A missing, invalid or stale signature is `401` (`signature_required`, `signature_invalid`, `signature_stale`); a reused
  nonce is `409 signature_replayed`.
- **Input.** The body must match the operation's input exactly. An unknown key, a wrong type, a length, range or enum
  violation, a control character, a prototype key or bad JSON is `400 input_invalid {reason, field}`, and nothing has run.
- **Idempotency.** An `Idempotency-Key` header makes a retry replay the first answer, with `Idempotent-Replayed: true`, for
  24 hours on the same connection. The same key with another body is `422`. Keys live in the server process's memory.
- **Rate limit.** Each connection has its own limit (the manifest's `rate`, at most 120 calls a minute). Over it, the answer
  is `429` with `Retry-After`.
- **Which records.** `task.update-own` and `comment.create` reach only tasks this connection created. Other tasks are `404`.
  If the manifest says `records: "project"` and the connection is limited to projects, they can also reach tasks in those
  projects. A project-limited connection never reaches outside its projects.
- **Provenance and audit.**
  - New tasks carry `activity[0].by: "connector"` (with `provider`) and `ext: {system: "connector", provider, connection}`.
    Updates are logged with `by: "connector"`.
  - Every call is audited as `connect.call` (provider, operation, connection, status). Connection changes are audited as
    `connect.enable`, `connect.disable` and `connect.connection.create`, `connect.connection.rotate` and
    `connect.connection.revoke`. No bodies or secrets are logged.
- `GET /v1/connect/openapi.json` (public) is an OpenAPI 3.1 description of the call. It gives each provider's input per
  operation as `components.schemas["<provider>.<operation>"]`.

**A manifest.** A manifest is data, never code. To add a provider, pass its manifest to `createConnect` (the server loads
the built-in list in `src/connect-providers.js` `BUILTIN`; tests pass `opts.connectProviders`). A manifest that does not
pass `validateManifest` stops the server at start-up.

```js
{
  id: "acme-desk", name: "Acme Desk",
  auth: { hmac: "required" },                 // "off" | "optional" | "required"; the connection token is always needed
  rate: { max: 60, windowSec: 60 },           // per connection
  operations: {
    "task.create": {
      input: { fields: {
        summary:  { type: "string", max: 300, required: true },
        details:  { type: "string", max: 5000 },
        labels:   { type: "string-array", max: 40, maxItems: 10 },
        severity: { type: "integer", min: 0, max: 5 } } },
      map: { title: { from: "summary" }, notes: { from: "details" }, tags: { from: "labels" }, priority: { from: "severity" } } },
    "comment.create": {
      input: { fields: { ticket: { type: "string", max: 80, required: true }, text: { type: "string", max: 2000, required: true } } },
      target: "ticket",                       // the input field that holds the task id
      map: { text: { from: "text" } } },
    "ping": {}
  }
}
```

- **Field types:** `string` (`max`, `min`, `enum`), `integer` and `number` (`min`, `max`), `boolean`, and `string-array`
  (`max` per item, `maxItems`).
- **Map targets:** `title`, `notes`, `due`, `start`, `priority` (0–5), `tags` and `status` (`inbox`, `next`, `waiting`,
  `someday`) for tasks; `text` for comments. `projectId` is never mapped: it comes from the connection.
- **Map values:** each is exactly `{from: "<declared input field>"}` or `{const: <literal>}`. There are no paths,
  expressions or templates. A literal that looks like a template (`${…}`, `{{…}}`, `<%…%>`, backticks) is refused.
  Values also pass the same task-field checks as `POST /v1/tasks`.

**The `custom` provider** has no operations of its own. Each custom connection supplies them as data in
`custom: {operations: {…}}`, the `operations` part of a manifest. It is checked by the same rules when the connection is
made, and an invalid one answers `400 manifest_invalid`.

## claude.ai custom connector ("Trellis Sync")

The Trellis page published on claude.ai can sync through an MCP connector:

1. Create the connector URL with your full token:
   `curl -X POST -H "Authorization: Bearer $TOKEN" https://sync.example.com/v1/mcp-url`
   The response contains `{"mcp":{"url":"https://sync.example.com/mcp/tmcp_…"}}`. Copy the URL now, because it is shown only once.
2. In claude.ai, open **Settings → Connectors → Add custom connector**. Name it **`Trellis Sync`** (use exactly this name: the page calls tools on the server named "Trellis Sync") and paste the URL. No OAuth is needed, because the secret in the path is the credential.
3. Enable the connector for the Trellis page. The page uses `createConnectorProvider(mcp, "Trellis Sync")`, which calls the tools below.

The endpoint uses MCP Streamable HTTP (protocol `2025-06-18`, also `2025-03-26` and `2024-11-05`) and returns JSON responses with no SSE stream. It supports `initialize`, `ping`, `tools/list` and `tools/call`, and returns an `Mcp-Session-Id` on initialize. The tools are:

- `trellis_get_data`: returns the snapshot and `etag`, both as text and as `structuredContent`.
- `trellis_put_data`: takes `{snapshot, ifMatch?}`, merges it, and returns stats.
- `trellis_capture`: takes `{text}`.
- `trellis_search`: takes `{query, limit?}`.
- `trellis_notifications`: takes `{email?: {to, reminders, digest, digestTime}, test?, digest?}`; reads or changes the account's [e-mail notifications](#e-mail-reminders-and-daily-digest) (the app's Settings → Reminders → E-mail notifications uses it on claude.ai).
- `trellis_sync_sources`: takes `{sources?, ids?}`; fetches the configured [task sources](#task-sources-github-gitlab-microsoft-365) on the server and returns per-source counts (tokens are never echoed).

To revoke the connector, call `DELETE /v1/mcp-url`; `POST` issues a new URL. Requests that carry an `Origin` header must come from claude.ai or claude.com, or from an origin in `TRELLIS_SYNC_CORS_ORIGINS`.

The secret-in-the-path form above is **legacy**. It keeps working with full scope (read, capture and write) so existing connectors do not break, but a URL ends up in logs, history and screenshots more easily than a header. For new clients use a named secret (next section).

## MCP connector (named secrets)

A named secret is sent as `Authorization: Bearer tmcp_…` to `POST /mcp`. Each one has a name, scopes, an optional project limit and an optional expiry, so you can give each AI client only what it needs and revoke it alone.

```sh
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"laptop assistant","scopes":["read"],"expiresInDays":90}' \
  https://sync.example.com/v1/mcp-keys
```

The answer carries the secret once (`token`) and the `url` to use (`https://sync.example.com/mcp`). `GET /v1/mcp-keys` lists the secrets without their values; `DELETE /v1/mcp-keys/<id>` revokes one.

- **Scopes.** `read` (the default) allows the read tools; `capture` allows `trellis_capture` only; `write` allows capture, the lifecycle tools, the change tools (`trellis_add_task`, `trellis_update_task`, `trellis_delete_task`, `trellis_add_project`, `trellis_update_project`), `trellis_put_data`, `trellis_notifications` and `trellis_sync_sources`. `trellis_put_data` needs `read` and `write`. The server checks the scope on every call: `tools/list` shows only the allowed tools, and any other call gets a `403` tool error.
- **Project limit.** `projects: ["<id>", …]` limits the secret to tasks in those projects. Such a secret cannot use the whole-snapshot tools (`trellis_get_data`, `trellis_put_data`), the account tools (`trellis_notifications`, `trellis_sync_sources`) or `trellis_list_people`. For a project-limited or capture-only secret, `trellis_capture` takes the text as the title, as sent, and the task lands in the Inbox (no quick add, so the text cannot pick or create a project).
- **Expiry.** `expiresAt` (ISO time) or `expiresInDays`. An expired or unknown secret gets `401` with `WWW-Authenticate: Bearer`, and counts as a failed login for the IP throttle.
- **Path form.** `pathForm: true` also accepts the named secret as `/mcp/<secret>` for clients that cannot send a header. It keeps the secret's scopes and is not recommended.
- **Batches.** JSON-RPC batches are refused for protocol `2025-06-18` and later (the protocol removed them); older protocols still accept them.
- **Audit.** Every tool call writes `mcp.call` to the audit log: the secret's name and id, the tool, a sha256 digest of the arguments (never the argument text), the outcome (`ok`, `error`, `denied`, `unknown_tool`) and the result size.
- The order of checks is unchanged: the IP throttle first, then the secret, then the per-secret rate limit, the `Origin` check, the method and body checks, and the encrypted-space refusal.

Read tools for both forms:

- `trellis_list_tasks`: `{view?: open (default)|all|inbox|next|waiting|someday|reference|done|archived, projectId?, dateField?: due|start, from?, to?, query?, cursor?, limit? (≤ 200), format?: concise|detailed}`. Returns a page and `nextCursor`; pass the cursor back with the same filters.
- `trellis_get_task`: `{id}`. One task in full.
- `trellis_list_projects`: `{query?, cursor?, limit?}`. Live projects with their open task counts, paged the same way.
- `trellis_search`: `{query, limit?}`.

Change tools for both forms (scope `write`; the same field checks as the REST API, and nothing is removed for good):

- `trellis_add_task`: `{title | input, notes?, projectId?, sectionId?, status?, due?, start?, tags?, contexts?, priority?, checklist?}`. `input` is quick-add text; `checklist` is a list of step texts (at most 200); `sectionId` must be a section of the task's project. The task's origin is `mcp`.
- `trellis_update_task`: `{id, fields, expectedVersion?}`. `fields` as `PATCH /v1/tasks/:id`; `expectedVersion` is the task's version (a changed task is refused with 412).
- `trellis_delete_task`: `{id}`. Moves the task to Trash; `trellis_restore_task` brings it back. Marked destructive, so a client asks first.
- `trellis_add_project`: `{name, notes?, areaId?, parentId?, start?, due?, sections?}`. `sections` is a list of section names (at most 50); the answer and `trellis_list_projects` carry each section's id.
- `trellis_update_project`: `{id, fields?, addSections?}`. `fields` as `PATCH /v1/projects/:id`.
- A project-limited secret may use the three task tools, held to its projects as a project-limited API token is: a new task with no project lands in the secret's first project, quick add cannot file elsewhere or create a project, and a task cannot be moved out. It cannot use the two project tools.

Every tool declares an `outputSchema` and returns `structuredContent` next to the text. Tasks carry an `origin` field (`source:<system>`, `form`, or who created it) when it is known.

## OmniProject broker (`BROKER_URL`)

OmniProject can use Trellis as a backend through its broker HTTP binding (`docs/BROKER-HTTP-BINDING.md`):

1. `curl -X POST -H "Authorization: Bearer $TOKEN" https://sync.example.com/v1/broker-url` returns `https://sync.example.com/broker/tbrk_…`.
2. In OmniProject, set `BROKER_URL` to that URL. Optionally set the same `BROKER_PSK` on both sides (`TRELLIS_SYNC_BROKER_PSK` here) to add PSK envelopes (`p2`, and `p1` for decrypt only), v2 request-signature checks (with nonce replay and 5-minute freshness checks) and signed responses. `TRELLIS_SYNC_BROKER_REQUIRE_SIG=1` rejects unsigned calls.

The secret in the URL path selects the Trellis namespace. The `Authorization` header that OmniProject forwards carries the *end user's* OIDC token, which this server has no way to verify, so it is ignored. Keep the URL private and rotate it by calling `POST /v1/broker-url` again.

**Actions.** These actions work fully:

- `list_projects`, `list_issues`, `get_issue`
- `create_issue`, `update_issue` (optimistic concurrency), `delete_issue` (soft delete)
- `create_project`, `update_project`
- `list_project_members`
- `list_task_items` and `create_task_item` (map to Trellis checklist steps)
- `project_summary`, `get_portfolio_health`, `get_notifications` (overdue and due-today tasks), `list_activity`, `get_capabilities`
- `verify` dry runs, which touch nothing

`get_project_history`, `get_raid` and `get_resource_capacity` return `[]`; `get_baseline` returns `null`; `get_project_financials` returns null fields; `get_fx_rates` returns sample rates; `replay` returns `[]`. `create_raid_entry` and the comment and attachment actions return `501`. Unknown actions return `400`.

**Optimistic concurrency.** An issue's `version` is the task's `updatedAt` in epoch ms and is strictly increasing. If `update_issue` sends an `expectedVersion` that does not match, the server returns `409` with the current row as the body.

**Mapping.**

| Trellis | OmniProject `status` | `gtdStatus` |
| --- | --- | --- |
| inbox | backlog | inbox |
| next | todo (`in_progress` if progress or time is logged) | next (`scheduled` if the start date is in the future) |
| waiting | in_review, `blocked:true`, `blockedReason:"Waiting for <assignee>"` | waiting |
| someday | backlog | someday |
| reference | backlog | someday |
| done / archived | done | done |
| cancelled (any status) | cancelled | dropped |

Each issue also carries `nativeStatus`, the Trellis value unchanged.

On writes, the server accepts canonical work statuses, GTD statuses or Trellis statuses: `backlog`→someday, `todo`/`in_progress`/`scheduled`→next, `in_review`/`blocked`→waiting, `done`→completed (recurrence applies), `cancelled`/`dropped`→archived with cancelled set. If a status maps to the same canonical status the task already has, the Trellis status is left unchanged, so round trips lose nothing. New issues go to the Inbox unless a status is given.

Priority maps as 0→`none`, 1→`low`, 2→`medium`, 3→`high`, 4 and 5→`urgent`. Issues also carry `priorityLevel` (0–5), and writing `urgent` to a task that is already at level 5 keeps it at 5. Other field mappings are `labels`↔tags, `description`↔notes, `startDate`/`dueDate`↔start/due and `estimateHours`/`loggedHours`↔estimate/timeSpent (minutes ÷ 60). Tasks without a project appear in the virtual project `trellis-no-project`.

**Conformance.** OmniProject's suite (`broker/conformance.ts` and `http-conformance.test.ts`) drives its own TypeScript `ReferenceBroker` class and needs the whole pnpm workspace, so it is not run here. `test/broker.test.js` reproduces its read-only checks and the HTTP write-path and error-taxonomy test over real HTTP. It also covers PSK and signature handling (sealed and unsealed, session-bound and static key, bad signature, replay, stale timestamp, legacy `p1`).

## CalDAV (Apple Reminders, Thunderbird, DAVx5, Tasks.org)

Add a CalDAV account with the server address (`https://sync.example.com/`, or `https://sync.example.com/dav/` for clients without discovery), any user name and **your sync token as the password**. The server offers:

- `/.well-known/caldav` → `/dav/`; `current-user-principal` `/dav/principal/`; `calendar-home-set` `/dav/calendars/`.
- One VTODO collection per live, non-archived project (`/dav/calendars/<projectId>/`, name and colour from the project) and `/dav/calendars/inbox/` named "Trellis" for tasks without a project. Open tasks and tasks completed in the last 60 days are listed; reference, archived and deleted tasks are not.
- `PROPFIND` (Depth 0/1; `getctag`, `sync-token`, `supported-calendar-component-set`, `calendar-color`, privileges), `REPORT` `calendar-query` (honours `COMPLETED is-not-defined`), `calendar-multiget` and `sync-collection` (changes and deletions since a token; the token is never later than the server's clock, and a token from the future gets `403 DAV:valid-sync-token` so the client resyncs in full), `GET` / `PUT` / `DELETE` with strong ETags, `If-Match` and `If-None-Match: *` (`412` on mismatch), `MKCALENDAR` (creates a project), `PROPPATCH` (rename / recolour), `DELETE` on a collection (deletes the project), `OPTIONS` (`DAV: 1, 2, 3, calendar-access`).
- Mapping: `SUMMARY`↔title, `DESCRIPTION`↔notes, `DTSTART`↔start, `DUE`↔due (date-only stays `VALUE=DATE`; times are floating, incoming UTC / `TZID` times convert to the server's `TZ`), `STATUS:COMPLETED`/`COMPLETED`↔done (a repeating task gets its next occurrence the Trellis way), `STATUS:CANCELLED`↔cancelled, `PERCENT-COMPLETE`, `PRIORITY` 1–9↔Trellis 5–1, `CATEGORIES`↔tags (`@name`↔contexts), `RRULE`↔recurrence, `LOCATION`, `VALARM` (relative to `DUE`/`DTSTART`, or absolute)↔reminders, `RELATED-TO;RELTYPE=PARENT`↔subtask. Other properties a client sends (`X-APPLE-SORT-ORDER`, `CLASS` …) are kept and returned. `VEVENT`s are refused (`403 supported-calendar-component`).
- Like RFC 4791 asks, a `PUT` answer carries no `ETag` (the stored copy is re-serialised); clients fetch it again.

## E-mail reminders and daily digest

Set the `TRELLIS_SYNC_SMTP_*` variables, then each account opts in, in the app (Settings → Reminders → E-mail notifications) or with the API:

```bash
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"email":{"to":"me@example.com","reminders":true,"digest":true,"digestTime":"07:30"}}' https://sync.example.com/v1/integrations
curl -X POST -H "Authorization: Bearer $TOKEN" https://sync.example.com/v1/integrations/email/test
```

- **Reminders**: every task reminder (absolute, or relative to a timed due / start / end), and a timed planned date (the Todoist-style date), that comes due is e-mailed once, within two hours of its time; several due at once share one message.
- **Daily digest**: at `digestTime` (server `TZ`) once a day, a list of overdue and due-today open tasks; a task without a deadline counts by its planned date (planned today or earlier is listed for today; past planned dates are overdue when the user treats them so, the default in the Todoist style). Tasks in on-hold or someday projects are left out. Nothing is sent on days with neither.
- Messages are plain text, `Auto-Submitted: auto-generated`, with a line saying how to turn them off. Encrypted accounts get no e-mail (the server can't read them).

## Task sources (GitHub, GitLab, Microsoft 365)

The server can fetch work items and keep them as Trellis tasks (each in a project, default named after the source, with a link back). This is how the claude.ai page gets them (it can't reach those hosts; the Trellis apps can also call them directly from Settings → Integrations).

```bash
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" https://sync.example.com/v1/integrations -d '{
  "sources": [
    {"type":"github", "token":"ghp_…", "writeBack":true},
    {"type":"gitlab", "token":"glpat-…", "baseUrl":"https://gitlab.example.com", "projectName":"Work issues"},
    {"type":"mstodo", "token":"<Graph access token>", "refreshToken":"…", "clientId":"<app id>"},
    {"type":"outlookMail", "token":"…"}, {"type":"planner", "token":"…"}
  ], "sourcesAuto": 30 }'
curl -X POST -H "Authorization: Bearer $TOKEN" https://sync.example.com/v1/integrations/sources/sync
```

| Type | Fetches | Completing the task (with `writeBack`) |
| --- | --- | --- |
| `github` | `GET /issues?filter=assigned&state=all` (pull requests skipped; `baseUrl` for GitHub Enterprise, e.g. `https://ghe.example.com/api/v3`) | closes the issue |
| `gitlab` | `GET /api/v4/issues?scope=assigned_to_me&state=all` (`PRIVATE-TOKEN`) | closes the issue |
| `mstodo` | Microsoft To Do lists and tasks (title, notes, due, importance, categories, checklist) | marks it completed; also two-way: renames, notes / due / priority edits, new tasks in the source's project and deletions are written to To Do |
| `outlookMail` | flagged messages (`flag/flagStatus ne 'notFlagged'`) as tasks with an "Open in Outlook" link | marks the flag complete |
| `planner` | Planner tasks assigned to you | sets 100 % (with the task's ETag); title / due / priority edits are written back too |

On every sync, remote changes (title, due date, closed / reopened) update the task; a task completed or reopened in Trellis after the item's last change is written back; when both changed, the newer change wins. Microsoft Graph tokens expire after about an hour: save a `refreshToken` and `clientId` (public client, `offline_access` scope) and the server refreshes it. The MCP tool `trellis_sync_sources` does the same (optionally saving `sources` first), so the claude.ai page can start it through the "Trellis Sync" connector. `sourcesAuto` (minutes, ≥ 5) syncs on a schedule.

More providers (wave 10; written from the public API docs and tested against local fakes, **unverified against the real services**):

| Type | Auth | Fetches | Completing the task (with `writeBack`) |
| --- | --- | --- | --- |
| `jira` | `baseUrl` (`https://your-team.atlassian.net`), `user` (account e-mail) + API token | `GET /rest/api/3/search/jql?jql=assignee = currentUser()` (ADF description → text) | transitions it to a status in the *done* category (reopen: back to *new* / *in progress*) |
| `openproject` | `baseUrl` + API key (Basic `apikey:<key>`) | `GET /api/v3/work_packages` filtered to assignee *me* | sets the first closed status (`PATCH` with the current `lockVersion`) |
| `azdo` | `baseUrl` (`https://dev.azure.com/<org>`) + personal access token | WIQL `[System.AssignedTo] = @Me`, then `GET /_apis/wit/workitems` | sets the work item type's *Completed* state (JSON Patch) |
| `linear` | personal API key (or OAuth token) | GraphQL `viewer.assignedIssues` | moves it to the team's *completed* workflow state |
| `gitea` | `baseUrl` + token | `GET /api/v1/repos/issues/search?assigned=true` | closes the issue |
| `redmine` | `baseUrl` + API key | `GET /issues.json?assigned_to_id=me` | sets the first closed status |

Wave 12 added `clickup` (personal token), `trello` (API key in `user` + token) and `deck` (Nextcloud Deck: `baseUrl`, login in `user`, app password). Bugwarrior's documented trackers (Taskwarrior audit row 203; `vendor/bw-sources.js` from the app's `lib/bw-sources.js`; also **unverified against the real services**, tested against local fakes in `test/bw-sources.test.js`):

| Type | Auth | Fetches | Completing the task (with `writeBack`) |
| --- | --- | --- | --- |
| `youtrack` | `baseUrl` + permanent token (Bearer) | `GET /api/issues?query=for: me` (`query` to change it) | `POST /api/commands` "State Fixed" (`closeCommand`; reopen "State Open" / `reopenCommand`) |
| `bugzilla` | `baseUrl` + API key (`X-BUGZILLA-API-KEY`); login in `user` or from `GET /rest/whoami` | `GET /rest/bug?assigned_to=<login>` | `PUT /rest/bug/{id}` RESOLVED / FIXED (reopen: `reopenStatus`, default CONFIRMED) |
| `pagure` | token (`Authorization: token …`); `baseUrl` defaults to pagure.io; user in `user` or from `POST /api/0/-/whoami` | `GET /api/0/user/<user>/issues?assignee=1&status=all` | `POST /api/0/<repo>/issue/{id}/status` Closed / Open |
| `taiga` | auth token (Bearer); `baseUrl` defaults to api.taiga.io | user stories, tasks and issues `assigned_to` = `GET /api/v1/users/me` | `PATCH` with the project's first closed / open status and the item's version |
| `phabricator` | `baseUrl` + Conduit API token (form field) | `maniphest.search` assigned to `user.whoami` | `maniphest.edit` status `resolved` (`closeStatus`) / `open` |
| `todoist` | API token (Bearer) | `GET /api/v1/tasks` (mine or unassigned) and tasks completed in the last 30 days | `POST /api/v1/tasks/{id}/close` / `reopen` |
| `kanboard` | `baseUrl`, login in `user` + personal API token (JSON-RPC, Basic) | `getMyProjects`, `getAllTasks` (open and closed) I own | `closeTask` / `openTask` |
| `shortcut` | API token (`Shortcut-Token`) | `GET /api/v3/search/stories?query=owner:<me>` | `PUT /api/v3/stories/{id}` with the workflow's done / unstarted state |
| `trac` | `baseUrl`, login in `user` + password (XML-RPC plug-in's JSON-RPC at `/login/rpc`, Basic) | `ticket.query` owner = login, then `ticket.get` | `ticket.update` action resolve (fixed) / reopen |

OmniProject, the hub over Jira, ServiceNow, SAP and its other connectors (`omniproject`; `vendor/omniproject-source.js` from the app's `lib/omniproject-source.js`, extras in `src/int-omniproject.js`): `baseUrl` + a read-only API token (Bearer), the assignee identities in `user`, an optional project-id filter in `planId`. Fetches `GET /api/projects`, each project's `GET /api/projects/{id}/issues` and `GET /api/tasks`, keeping only id, title, status, due date and link. Write-back sends `PATCH` with `origin: "trellis"`, which today's OmniProject refuses for API tokens (403). Connect, connectors and projects, notifications through the hub and the webhook refresh (`POST /omni/in/<secret>`): docs/integrations/omniproject.md. Tested against a local stand-in only (`test/omniproject.test.js`).

On a redirect to another host the source fetcher drops `Authorization`, `X-BUGZILLA-API-KEY` and `Shortcut-Token`, and refuses to resend a request body there.

**Title / project templates and label map** (Bugwarrior's per-service templates; Taskwarrior audit row 230): any source except the two-way Microsoft lists takes `titleTpl` (for example `{title} ({repo}#{number})`), `projectTpl` (for example `{repo}`: the project, made on first use) and `labelMap` (`[{label, to}]`, at most 50; `to` is `tag:<name>` (an empty name drops the tag), `priority:H|M|L|0–5` or `prop:<Property>=<value>`, a property of the task's project; rows whose target doesn't read are dropped) in `PATCH /v1/integrations`, and `GET` shows them. Placeholders: `{title}` (the item's own title), `{repo}` (repository or tracker project), `{number}`, `{id}` (the identifier the default title shows), `{state}`, `{labels}`, `{url}`; an unknown placeholder stays as typed. They apply when an item becomes or updates a task, so a changed title template retitles the tasks on the next sync. Labels not in the map become tags as before. The app's Settings → Integrations → Task sources has the same fields for each source (`app/js/integrations/tracker-sources.js`); tested in `test/source-templates.test.js`.

## Web Push, webhooks and plug-in downloads

The server sends due reminders to subscribed devices as **Web Push** messages (VAPID + RFC 8291 encryption, Node's own crypto), so the installed web app shows them while Trellis is closed; the notification's Complete / Snooze buttons call a secret per-reminder address (`POST /push/action/<token>?a=complete|snooze`). Devices subscribe from Settings → Reminders → Notifications with Trellis closed (`GET /v1/push`, `POST|DELETE /v1/push/subscriptions`, `POST /v1/push/test`).

Outgoing webhooks on task events, incoming webhook addresses that create tasks, a Slack daily digest, Slack reminders (`slack.reminders`), `POST /v1/hooks/slack/send` and capture from Slack (`slack.signingSecret` plus `POST /v1/hooks/slack/capture`, a secret `POST /slack/in/<secret>` address that only accepts requests with a valid Slack signature) live under `/v1/hooks`; recipes for Zapier, Make, IFTTT and Slack, and how to check the signature, are in [docs/automation.md](../docs/automation.md). `POST /v1/plugins/fetch {url}` downloads a plug-in package or catalogue for the app (same SSRF rules as `/v1/fetch-ics`). All of these need a server token (API tokens are refused).

**Before-write hook** (Taskwarrior-style on-add / on-modify; off by default): `PUT /v1/hooks/before {url}` sets one URL per account and answers with its signing secret once (`{secrets: {before}}`); `GET` shows it, `DELETE` turns it off. It then receives `{event: "beforeWrite", changes: [{event: "beforeAdd" | "beforeModify" | "beforeDelete", task, old}]}` before the server stores a write, signed like the webhooks (`X-Trellis-Signature`); `beforeDelete` is a task the write removes for good (a tombstone in an upload or delta push, a purge), with `task` and `old` its stored copy. Answer `{reject: "why"}` to refuse the write (the caller gets HTTP 409 and nothing is stored) or `{tasks: [{id, title, tags, …}]}` to change those tasks (the fields REST may set); `{}`, an empty body or HTTP 204 lets the write through unchanged. The hook fails closed: a 2xx answer whose body is not a JSON object (a captive portal's login page, a proxy's error page, an array) and a `reject` that is present but empty or false (`{"reject": ""}`) refuse the write too (HTTP 409). All the calls for one write must be answered within one deadline of 3 s: a call with no 2xx answer by then (a timeout, an error status, a private address) refuses the whole write (HTTP 503, nothing stored), so the account's write lock is never held longer than that. The address passes the same SSRF checks as webhooks (`TRELLIS_SYNC_HOOK_ALLOW_HOSTS` for receivers on a private network).
Exactly what it covers (red team R11-04):
- **Checked:** every server-side write (REST `/v1/tasks` and the other REST writes, MCP tools including `trellis_put_data`, CalDAV, capture, e-mail in, public forms, incoming webhooks, task-source syncs) and every sync write made with an **API token**: snapshot uploads (`PUT /v1/data`) and delta pushes (`POST /v1/delta`). For an upload or a push the hook sees the tasks the write adds, changes or removes (the merged copy compared with the stored one, so a tombstone that purges a stored task arrives as `beforeDelete`: red team R12-03), not the whole library.
- **Batches:** the changes go out 50 per call (one signed POST per batch, with `batch` and `batches` in the body), all calls of a write at once under the one 3 s deadline; a rejection of any batch refuses the whole write, and so does a batch without an answer. One HTTP request (REST, an API-token upload or delta push, or an MCP request, counting every call of a JSON-RPC batch together) may change at most 500 tasks while a hook is set, deletions included: more is refused with HTTP 413 (for MCP, the call that would pass the bound and every later write in the batch answer with an error; reads still answer) and an error that says to send it in parts. The server's own task-source syncs split a pull into writes of at most 400 tasks, each checked on its own, so a first pull of thousands of items completes (a refused write stops the pull there). Nothing passes unchecked.
- **Not checked:** the app's own sync with the account's full token (`PUT /v1/data` and `POST /v1/delta` from Trellis on your devices). Refusing an upload would leave a device unable to sync its own edit, so app edits are checked on the device by the in-page hooks (Settings → Integrations → Hooks). Shared spaces have no hook, and end-to-end encrypted data can't be read by the server, so it is never checked.

## Local MCP helper (desktop AI clients)

`server/mcpb/` holds a manifest for an MCP bundle (`.mcpb`) of this helper, so desktop clients that install bundles can add it with one file. `node server/mcpb/pack.js --out trellis.mcpb` builds it; see `server/mcpb/README.md`.

Round 10: the remote connector also offers `trellis_complete_task` and `trellis_archive_task` (optional `expectedVersion`,
the task's ETag: a changed task is refused), `trellis_reopen_task`, `trellis_restore_task` and `trellis_list_people`; the
local helper adds the same (write tools with `--write`; `trellis_list_people` is read-only), mapped to the HTTP endpoints
above in cloud mode.


`src/mcp-stdio.js` (`trellis-mcp`) is an MCP server over stdio. It is **read-only by default**; `--write` adds `trellis_add_task` (quick-add `input` or fields, with a `checklist`), `trellis_complete_task`, `trellis_update_task`, `trellis_delete_task`, `trellis_add_project` and `trellis_update_project` (sections can be added with `--folder` or `--file`; with `--url` use the server's connector for those). Read tools: `trellis_list_tasks`, `trellis_get_task`, `trellis_list_projects`, `trellis_search`.

```jsonc
// Claude Desktop: claude_desktop_config.json
{ "mcpServers": { "trellis": { "command": "node", "args": ["/path/to/trellis/server/src/mcp-stdio.js", "--folder", "/path/to/Trellis Sync"] } } }
```

- `--folder DIR`: the folder the Trellis apps sync to (Settings → Sync → Folder on this device, Syncthing, iCloud Drive …). It merges every `trellis-sync-*.json` with the apps' merge rules and, with `--write`, writes its own `trellis-sync-mcp-<host>.json`, which the apps merge on their next sync. Other devices' files are never rewritten.
- `--file PATH`: one snapshot or backup JSON file (rewritten in place with `--write`).
- `--url URL --token TOKEN`: cloud mode through this server's REST API (env `TRELLIS_SYNC_URL`, `TRELLIS_SYNC_TOKEN`).

## Command line (`trellis`)

`src/cli.js` (`trellis`) is a Taskwarrior-style command-line client and full-screen terminal UI for this server. It needs Node ≥ 22 and nothing else (no dependencies), so it runs on the server host itself or on any machine you SSH into. Short version: [docs/cli.md](../docs/cli.md).

### Install

```bash
npm i -g ./server            # from the Trellis checkout (or: cd server && npm link) → puts `trellis` on the PATH
npx --package=./server trellis next     # without installing
node server/src/cli.js next  # or run it in place
```

### Set up

```bash
trellis login https://sync.example.com   # asks for the token with a no-echo prompt
```

`login` checks the token against `GET /v1/health`, then writes `~/.config/trellis/config.json` (`$XDG_CONFIG_HOME/trellis`, or `$TRELLIS_CONFIG_DIR`) with mode 0600 in a 0700 directory. The token is never taken from the command line (`--token` is refused: other users can read a process's arguments); with no terminal, `login` reads it from one line of standard input (`printf %s "$TOKEN" | trellis login https://…`). Use a server token or an API token (Settings → Sync → API tokens; `read` is enough for the reports, `write` for changes).

- A config file other users can read (any group / other permission bit) or that another user owns is **refused** with a message saying how to fix it (`chmod 600 …`); the same holds for `state.json` next to it.
- Instead of the file: `TRELLIS_URL` and `TRELLIS_TOKEN` (the environment wins over the file). `trellis logout` removes the token; `trellis config` shows what is configured (never the token).
- Plain `http://` is accepted only for a loopback host (127.0.0.1, ::1, localhost); anything else needs `--insecure-http` and prints a warning on every run. Redirects are not followed.
- Server identity: on first contact the client fetches the server's identity key (`/.well-known/trellis-server-key`), prints its fingerprint (compare it with the admin page) and pins it per server address in `pins.json` (mode 0600, next to the config). Every answer must then be signed by that key over this request, or the command stops with exit code 3 before using it. A key the pinned one vouched for (`key rotate`) is followed silently; any other new key stops the client with both fingerprints until it runs once with `--trust-new-key`. A server without the key document (an older version) is used unpinned, with a warning.
- Colours follow the terminal: off when the output is not a terminal, with `NO_COLOR` set or `TERM=dumb`; `--color` / `--no-color` force them. Tables fit the terminal width (columns drop in order on narrow screens; `--width N` overrides); piped output is plain text, and every read command takes `--json`.

### Over SSH

```bash
ssh me@server trellis                        # the next report (TRELLIS_URL / TRELLIS_TOKEN or the config on that host)
ssh me@server trellis list project:Home +errand
ssh -t me@server trellis tui                 # -t: the TUI needs a terminal
ssh me@server 'trellis --json next' | jq '.[0].title'
ssh me@server trellis add "Call the plumber tomorrow" priority:H
# on the server host itself, straight from the data directory (read-only; see below)
sudo -u trellis trellis --data-dir /data list
```

### Reports and filters

| Command | Shows |
| --- | --- |
| `trellis` / `trellis next` | Inbox and Next tasks whose start date has passed, most urgent first (one screen on a terminal; `limit:N` / `limit:page`) |
| `list` | every open task (with a status column) |
| `all` | every task, done and deleted ones too |
| `completed` | done and archived tasks, newest first |
| `waiting` | Waiting-for tasks and tasks deferred to a later start date (Taskwarrior's `wait:`) |
| `someday` | Someday / Maybe |
| `projects`, `tags` | projects with open / done counts; tags of open tasks with counts |
| `<ids> info` (or `trellis <ids>`) | every field, notes, checklist, annotations and the urgency terms |
| `export` | a Taskwarrior `task export` JSON array (done tasks included; `status:deleted` adds deleted ones) |

Filters go before or after the report name and are joined with AND, as in Taskwarrior: `project:Home` (sub-projects as `Home.Garden`), `+tag` / `-tag`, `@context`, `due:today`, `due.before:fri`, `scheduled.after:now`, `priority:H` (H = High and above, M, L, `none`, 0–5), `status:pending|completed|deleted|waiting|recurring` (or a Trellis status), `uuid:<id prefix>` (a Trellis id prefix, or 8+ hex digits of the Taskwarrior uuid; a prefix that matches several tasks is refused with the count), `limit:5`, free words (title, notes and annotations), virtual tags (`+OVERDUE`, `+TODAY`, `+WEEK`, `+ACTIVE`, `+BLOCKED` …) and, with `or` / `and` / parentheses, the app's whole filter language. Terms are compiled by the app's own filter code (vendored `parse.js`), so they mean what they mean in the app's filter box.

**Urgency** is the app's urgency model (`app/lib/urgency.js`, Taskwarrior's coefficients): due date, priority, the Focus star / `next` tag, age, annotations, tags, project, planned date, blocking / blocked relations, waiting, and tasks started with `trellis start`.

**IDs** are Taskwarrior-style: every report numbers the open tasks 1, 2, 3 … in creation order (the working set, saved in the config directory for the server in use). The numbers stay put while you work (`trellis 2 done` leaves task 3 as 3) until the next report renumbers. A new task gets the next number at once. `uuid:<prefix>`, a full Trellis task id and the Taskwarrior uuid of `export` (or an imported task's own uuid) work too, as does a prefix of that uuid of 8 or more hex digits (`trellis 3f2a91bc done`); ranges and lists: `1-4`, `2,5`.

### Changes

| Command | Does |
| --- | --- |
| `add <text> [mods]` | `POST /v1/tasks` with quick-add `input`: the server reads the text in your quick-add style (dates, `@context`, `#tag`, projects, priority …), as the app's quick add and the capture webhook do. Taskwarrior modifications in the text (below) are applied on top; after `--` everything is quick-add text as typed. |
| `log <text> [mods]` | adds a task that is already done |
| `<ids> done` | `POST /v1/tasks/:id/complete` with `If-Match` (a repeating task gets its next occurrence) |
| `<ids> delete` | soft delete (Trash); asks first on a terminal (`--yes` skips) |
| `<ids> modify <mods>` | `PATCH` with `If-Match`: a task changed elsewhere since it was read is refused, never overwritten |
| `<ids> annotate <text>` / `denotate <text>` | adds / removes a comment (`POST` / `DELETE /v1/tasks/:id/comments`) |
| `<ids> start` / `stop` | times the task on this machine; `stop` adds the minutes to the task's tracked time (`timeSpent`). Started tasks score urgency and show green. (The app's running timer is per device and does not sync, so the two don't see each other's timer.) |
| `<ids> edit` | opens `$VISUAL` / `$EDITOR` (no shell) on a YAML-style view (title, status, project, tags, contexts, priority, due, scheduled, wait, energy, estimate, notes); `--json` edits JSON instead. The file is re-parsed as plain `key: value` lines (unknown keys refused), only changed fields are sent, with `If-Match`. |
| `undo` | reverts this client's last change (repeatable, 20 deep): an add is moved to Trash, a done task is reopened (its next occurrence removed), a delete restored, a modify / edit / stop written back, an annotation removed. It refuses when the task changed since (`updatedAt`); changes made in the app are not in its journal. |

Modifications: `project:Name` (created when missing, as Taskwarrior does), `+tag`, `-tag`, `@context`, `-@context`, `due:`, `scheduled:` (the Trellis planned date), `wait:` (the Trellis start date), `priority:H|M|L|none|0–5`, `status:inbox|next|waiting|someday|reference|done`, `energy:`, `estimate:<minutes>`, `description:"…"`; an empty value clears (`due:`). Dates take Taskwarrior words (`tomorrow`, `fri`, `eom`, `now+2d`, `2026-12-24`, `2026-12-24T15:00`). Other words in `modify` replace the title.

### Full-screen view (`trellis tui`)

Alternate screen, raw keyboard, no dependencies: `j`/`k` or arrows move, `g`/`G` first / last, PgUp / PgDn, `/` filter (the language above), Enter toggles the details pane (`J`/`K` scroll it), `r` switches report (or `1`–`6` in the switcher), `a` add, `d` done, `x` delete (asks), `m` modify, `A` annotate, `s` start / stop, `e` edit in `$EDITOR`, `U` undo, `u` refresh, `?` help, `q` quit. It redraws on resize and restores the terminal on quit, Ctrl-C, SIGTERM / SIGHUP, an uncaught error and process exit. It refuses to start when stdin or stdout is not a terminal or with `TERM=dumb`.

### Encrypted sync spaces

When the app's sync encryption is on, the task routes answer `409 {encrypted: true}` and the client switches by itself (or with `--encrypted`) to the app's own path: `GET /v1/data`, decrypt the envelope with the sync passphrase exactly as the app does (PBKDF2-SHA256 with the envelope's salt and iterations → AES-256-GCM, the header bound as associated data, envelope v2; v1 is read too), apply the change with this server's record operations (`src/trellis.js`: the same rules as the REST API), seal it again (v2, the library's salt, a fresh counter, the sealed delta vector carried over) and `PUT /v1/data` with `If-Match`. On `412` (another device wrote meanwhile) it downloads the newer copy, merges with the app's merge (`vendor/sync-merge.js`) and uploads again. Like the app's keyring it refuses an older sealed copy from a writer it has already seen (rollback / replay).

- The passphrase comes from a no-echo prompt or `TRELLIS_PASSPHRASE`; it is never stored or printed. `--store-key` keeps the **derived key** (not the passphrase) in the 0600 config so later runs need no passphrase; `trellis key forget` removes it.
- End-to-end encrypted shared spaces (signed v4 data) are not supported.

### Local mode (`--data-dir`)

On the server host, `trellis --data-dir /data …` reads `DATA_DIR/<namespace>/data.json` through the server's own store (`src/store.js`); the namespace is `--namespace <hex>`, the sha256 of `TRELLIS_TOKEN`, or the only one there. It is **read-only**: the server serialises writes with a lock inside its own process, so a second process writing `data.json` could lose a change the server makes at the same moment. Change things through the API (`trellis login http://127.0.0.1:8787`). Encrypted data is decrypted with the passphrase as above.

### Command reference

```text
trellis [filter] [next|list|all|completed|waiting|someday|projects|tags|export|count] [--json]
trellis [filter] calendar [YYYY-MM|YYYY] | summary | burndown[.daily|.weekly|.monthly] | history[.daily|.weekly|.monthly|.annual] | stats
trellis <ids or filter> [info|done|delete|start|stop|edit|modify <mods>|annotate <text>|denotate <text>|append <text>|prepend <text>|duplicate [mods]|purge]
trellis <id> track [YYYY-MM-DD] HH:MM - HH:MM | track @n HH:MM - HH:MM | untrack @n   (time intervals by clock time; stop records one too)
trellis add|log <text> [mods]      trellis import <file>|-      trellis undo      trellis tui
trellis context [list|define <name> <filter>|delete <name>|<name>|none]
trellis login [URL] | logout | config [<name> [<value>]] | key forget | help | --version
trellis devices [--json] | setup-key rotate [--yes]   (this library's devices; a new setup key, shown once)
trellis completion bash|zsh|fish | _commands | _projects | _tags   (shell completion; the script calls the three helpers)
trellis calc <expression> [--json]   (a date such as eom+2d or now+1wk in local time, or a duration such as 2h30min as PT2H30M)
rc.<name>=<value> on any command line; rc file ~/.config/trellis/trellisrc (or $TRELLISRC): defaultwidth color bulk confirmation default.command context alias.<name>
options: --json --color --no-color --width N --insecure-http --encrypted --store-key --data-dir DIR --namespace HEX --url URL --yes
env: TRELLIS_URL TRELLIS_TOKEN TRELLIS_PASSPHRASE TRELLIS_CONFIG_DIR XDG_CONFIG_HOME NO_COLOR VISUAL EDITOR
exit codes: 0 ok · 1 error or no matches · 2 usage / configuration · 3 wrong passphrase · 130 cancelled
```

### Server routes the client uses (round 10)

`DELETE /v1/tasks/:id?purge=1` (a task already in Trash, for good; a tombstone tells other devices), `POST /v1/tasks/:id/comments`
with `restore: {id, at}` (undo of a denotate), `GET/POST /v1/contexts`, `DELETE /v1/contexts/:idOrName` (settings.twContexts,
the app's Taskwarrior contexts) and `POST /v1/import` `{format: "taskwarrior", text}` (src/tw-import.js, the app's importer).

## WebDAV relay for the web page (`/v1/webdav`)

The plain web page can sync with a WebDAV folder directly when that server sends CORS headers; otherwise it sends each WebDAV
request through this server (src/webdav-proxy.js). Server tokens only (not API or member tokens). `PUT /v1/webdav {url}` saves
the folder address (https; plain http or a private address only for hosts in `TRELLIS_SYNC_WEBDAV_ALLOW_HOSTS` or
`TRELLIS_SYNC_SOURCE_ALLOW_HOSTS`); `POST /v1/webdav/request {method, url, headers, body}` relays PROPFIND, MKCOL, GET, PUT or
DELETE to a URL inside that folder only, passing just Authorization (Basic), Depth and Content-Type, through the same SSRF
protection as every other outgoing request (public addresses, pinned connection, no redirects, time and size limits). The
WebDAV password is never stored. `TRELLIS_SYNC_WEBDAV_PROXY=0` turns the relay off.

## Warm standby

A second server can follow the first as a warm standby and take over when it fails (step 1 of
[docs/SCALING-PLAN.md](../docs/SCALING-PLAN.md)); the runbook is in
[docs/OPERATIONS.md](../docs/OPERATIONS.md#high-availability-warm-standby).

- **Readiness:** `GET /ready` answers `200 {"ready": true, "role": "primary"}` only on the primary that holds `_server.lock` and can write a
  probe file; otherwise `503 {"ready": false, "role", "reason": "standby" | "lock" | "disk" | "fenced" | "lease"}`. `/v1/health` adds `role`,
  `epoch` and `ready`; with the replica token or an administrator's full session it adds `ha` (the replication position and
  lag on a standby). `/health` stays the liveness check.
- **Replication (pull):** with `TRELLIS_SYNC_REPLICA_TOKEN` set the primary serves `GET /v1/replica/changes?since=&instance=`
  (long poll, up to 25 s), `GET /v1/replica/manifest` (NDJSON) and `GET /v1/replica/file?path=` (the bytes and their
  sha256). Paths are strict (relative, inside the data directory, no symlink followed); `_server.lock`, temp files and the
  standby's own state are never served. The token is compared in constant time, has its own lock-out, needs HTTPS off
  loopback and is audited (`replica.connect`, `replica.fail`).
- **Standby:** `trellis-sync-server standby --from https://primary` (or `TRELLIS_SYNC_ROLE=standby` with
  `TRELLIS_SYNC_REPLICA_FROM`) copies everything, then follows the change feed; each file is checked against its sha256 and
  written atomically; its position is in `DATA_DIR/_replica.json`. It answers clients `503 standby` with `Retry-After` and
  runs no reminders, IMAP or fetchers. Administrator sessions on a standby are kept in `DATA_DIR/_admin-local.json`.
- **Promotion:** `trellis-sync-server promote [--data DIR]` (or Promote on the admin page's Availability tab) raises the
  epoch in `DATA_DIR/_epoch.json`; a running standby becomes the primary in place. Audited `ha.promote`.
- **Fencing:** every answer carries `X-Trellis-Epoch`; a standby refuses a primary with a lower epoch; a primary with
  `TRELLIS_SYNC_PEER` fences itself when the peer is a primary with a higher epoch; a device sending `X-Trellis-Min-Epoch`
  above the server's epoch gets `409 stale_epoch`. Best effort, without an arbiter: see the split-brain notes in OPERATIONS;
  with a witness (`TRELLIS_SYNC_WITNESS_URL`) only the holder of its write lease takes writes.

## Backup and restore

### Backups

The whole state is in `TRELLIS_SYNC_DATA_DIR`:

- per library or shared space (a folder named by the token's hash): `data.json` (the copy, sealed when the library is
  encrypted), `delta.json` (the delta log or encrypted relay), `integrations.json` (e-mail settings, source tokens) and
  `attachments/` (sealed blobs for encrypted libraries);
- `_secrets.json`: the device registry (each device's credential as a SHA-256 hash, removed devices, how each was added)
  and the hashes of API, capture and member tokens and of calendar, MCP, broker and e-mail-in addresses; `_setup.json`
  (setup keys); `_spaces.json` (shared spaces and their members);
- the server's own keys (`_w10i.key`, `_imap.key`, `_publish.key`, `_vapid.json`) and `_audit.log`; `models/` holds
  downloaded models only and can be fetched again.

Back it up with the built-in tool, which may run while the server is serving:

```bash
trellis-sync-server backup /backups --data-dir /data        # writes /backups/trellis-backup-<UTC time>/
trellis-sync-server verify /backups/trellis-backup-20261204T031500Z
# Docker (mount a host folder for the backups):
docker compose run --rm -v "$PWD/backups":/backups trellis-sync node src/server.js backup /backups
```

It copies every file into `<folder>/data/` (files 0600, folders 0700; `--models` adds `models/`) and writes `backup.json`
with each file's size and SHA-256. Every server write is a temporary file renamed over the target, so each copied file is
whole; to make the files agree with each other the tool hashes the sources again and copies whatever changed meanwhile,
until a pass finds nothing new (it warns if the server kept writing for 6 passes: the copy still restores safely, see
below, but for an exact one stop the server or run it again). Keep backups as private as the data directory: they hold
the server keys and the token hashes; encrypted libraries and their attachments stay sealed.

**Sealed backups.** A backup that is stolen gives away whatever it holds. Seal it to a public key and only the private key,
which this server never has, opens it:

```bash
trellis-sync-server backup-key new ./trellis-backup.key     # on another machine; prints the public key (tbk_…)
trellis-sync-server backup /backups --seal tbk_…            # or TRELLIS_SYNC_BACKUP_KEY=tbk_…
trellis-sync-server verify /backups/trellis-backup-… --key ./trellis-backup.key
trellis-sync-server restore /backups/trellis-backup-… --key ./trellis-backup.key --data-dir /data
```

File names are hidden; the number and sizes of files are not. `verify` and `restore` open it into a private temporary folder
(`verify`: the system's; `restore`: beside the data directory) and remove that again. **Without the private key a sealed
backup is lost**, so keep two copies of it. Anyone with the public key can make a sealed backup: it is secret, not signed.

A plain copy of a stopped server's folder (`tar czf … -C /data .`) is a valid backup too; it just has no checksums.

### Restore

1. Stop the server (restore refuses while `DATA_DIR/_server.lock` names a running process).
2. `trellis-sync-server restore /backups/trellis-backup-… --data-dir /data` checks every file against `backup.json` first
   (a damaged backup changes nothing). A data directory that holds anything is refused unless `--replace`, which moves the
   old contents aside (`/data.before-restore-<time>`, or `/data/_before-restore-<time>/` on a mount point such as a
   Docker volume) instead of deleting them. Docker: `docker compose stop trellis-sync`, then
   `docker compose run --rm -v "$PWD/backups":/backups trellis-sync node src/server.js restore /backups/trellis-backup-… --replace`.
3. Start the server. Each delta log or encrypted relay starts a new epoch, so devices that synced after the backup was
   taken run the snapshot exchange: it merges the restored copy with what they hold and uploads what the backup lacked.
   Nothing is lost as long as one device still holds each change, and nothing is duplicated (records keep their ids).

What to expect afterwards:

- **Encrypted libraries.** A device that read a sealed copy written after the backup refuses the restored one as older
  than what it saw (the replay protection, docs/SECURITY-MODEL.md). After "Sync now", Settings → Sync shows "The server
  was restored: use its copy…"; confirmed on one device, it merges and uploads, and the other devices continue by
  themselves (they read that newer copy). Do this only when you did restore the server.
- **Devices.** Devices, tokens and setup keys are as they were at the backup: a device added after it must be added
  again, a device removed after it must be removed again, and a token or setup key rotated after it is back to the old
  one.
- **Shared spaces** come back with their members as of the backup; members' devices resync like any other.

The drill is tested end to end: `test/backup.test.js` (round trip, refusals, new epochs) and
`app/test/server-backup-drill.smoke.js` (two browsers with an encrypted library, a 6 MB attachment, a single-device library: back
up while serving, change things, destroy the folder, restore, resync, compare).

## Security notes

- Always serve the server over HTTPS behind a reverse proxy. The server speaks plain HTTP only. Authenticated requests over plain http from public addresses are refused with `426` (`TRELLIS_SYNC_ALLOW_HTTP`); HSTS (two years) is sent whenever the request is known to be https.
- **Server identity key.** Every API answer carries `X-Trellis-Sig`, a signature by the server's identity key (`DATA_DIR/_server-key.json` or `TRELLIS_SYNC_SERVER_KEY_FILE`, mode 0600), which the apps and the command-line client pin on first use and check on every answer, so a man in the middle with a valid certificate cannot change what they read (docs/SECURITY-MODEL.md "5h"). `trellis-sync-server key init --file FILE` makes a new key file (it refuses to overwrite one); `key show` prints its fingerprint (also on the admin page). `trellis-sync-server key rotate [--overlap-days N]` (default 30) makes a new key and a rotation statement signed by the old and the new key, which devices follow silently until the overlap ends; `key rotate --compromised` writes no statement, so every device stops and asks its user to compare the new fingerprint. Both take `--data DIR` / `--file FILE`; a running server picks the new key up within seconds. In a cluster or with a standby, give every node the same key file (a cluster node refuses to start without `TRELLIS_SYNC_SERVER_KEY_FILE`). When the file sits in a read-only Kubernetes Secret, rotate a copy with `key rotate --file` and update the Secret; the nodes pick the change up within seconds. Anyone with the key file can impersonate the server: keep it out of reach and out of widely shared backups.
- Treat tokens like passwords. Comparisons use sha256 hashes and `crypto.timingSafeEqual` across every configured token. Repeated failures from one IP get `429`.
- Stored integration credentials (CalDAV account passwords, Microsoft and Google tokens, task-source tokens, chat and webhook secrets) are sealed at rest with AES-256-GCM under `DATA_DIR/_imap.key`, and plain values are sealed on first start. This keeps them out of a copied data file or backup without the key; it does not stop an attacker who can read the whole data directory or the server's memory. Keep `_imap.key` out of widely shared backups.
- Calendar, MCP, broker and email-in URLs are bearer secrets of 192 random bits each. Only their hashes are stored, they are shown once, and each can be rotated or revoked. Removing a token from `TRELLIS_SYNC_TOKENS` disables every secret and capture token in its namespace.
- Capture-only tokens are for devices that should only add tasks.
- CORS is allowlist-only. Responses send `nosniff` and `no-referrer`, and attachments are served as `Content-Disposition: attachment`.
- Logs are structured JSON. They redact path secrets and never include tokens or snapshot content.
- Every request passes the inbound gate (`src/inbound.js`, table in `src/inbound-routes.js`) before any handler runs: unknown routes are 404, unknown methods 405, unknown query keys, unknown body fields, control characters, prototype keys and over-deep JSON are 400 `input_invalid`, wrong content types 415 and oversized bodies 413. Errors carry a stable `reason` and the field name, never the value. A new route needs a table entry (the IG tests fail without one). See docs/SECURITY-MODEL.md, "Inbound gate".

## Limitations

- There is one process with in-memory locks and rate limits, so do not run several replicas against the same data directory.
- Snapshots are whole JSON files, which suits personal and household libraries (up to tens of thousands of tasks). Every write rewrites the namespace file.
- Audio capture is not supported. Transcribe on the device and send the text.
- The REST API covers tasks, projects and search. Areas, people and other settings change only through snapshot sync.
- Server-side quick-add (`POST /v1/tasks` with `input`) uses the Trellis quick-add style, because the per-device `quickAddMode` setting is not synced.
- The calendar feed uses floating local times, because Trellis stores no time zone.
- The MCP endpoint does not offer SSE streams or server-initiated messages, and does not support OAuth.
- CalDAV covers tasks (VTODO) only; scheduling (iTIP), free-busy and shared calendars are not offered. Clients that need `VEVENT` calendars should use the read-only calendar feed.
- Task-source tokens are stored sealed, but the key lies in the data directory unless `TRELLIS_SYNC_SEAL_KEY_FILE` names another place; protect the volume.

## Security

The threat model, every mitigation with its file and the known residual risks are in [docs/SECURITY-MODEL.md](../docs/SECURITY-MODEL.md); how to report a vulnerability is in [SECURITY.md](../SECURITY.md). Security events (administrator sign-ins, setup-key use, token, device and membership changes) are logged to `DATA_DIR/_audit.log` (hash-chained JSON lines, ids and labels only, never a secret; rotated past `TRELLIS_SYNC_AUDIT_MAX_BYTES`, keeping `TRELLIS_SYNC_AUDIT_KEEP` older files; see [Audit log](#audit-log)). Server administration needs a second factor ([Server administration](#server-administration)). Capture-only tokens add plain Inbox tasks: their text is not read as quick-add, so they can't create projects or set tags, contexts, priority or dates.
