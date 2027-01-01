# Running the Trellis Sync Server

An operations guide for people who host `server/` for themselves, a household or a small team. The server is one Node.js
process on Node.js 24 (the floor since 2.0; CI also runs Node 26) with one npm package (`jose`; the container image includes it, a checkout needs `npm ci` in `server/`); it keeps everything in one data directory. For what each route does and
every option in detail, see [server/README.md](../server/README.md); for the threat model, [SECURITY-MODEL.md](SECURITY-MODEL.md).

**Contents:** [Deploy](#deploy) · [HTTPS](#https-through-a-reverse-proxy) · [First devices and the setup key](#first-devices-and-the-setup-key) ·
[Configuration](#configuration) · [Data directory](#data-directory-and-permissions) · [Backups](#backups) ·
[Updates and rollbacks](#updates-and-rollbacks) · [Health and monitoring](#health-checks-and-monitoring) · [Logs](#logs) ·
[Docker hardening](#docker-hardening) · [Kubernetes](#kubernetes-helm-chart) · [Metrics](#metrics) · [Alerts](#alerts-slos-and-dashboards) ·
[Rate limits](#rate-limits) · [Hardening checklist](#hardening-checklist) · [Environment variables](#environment-variable-reference)

## Deploy

Pick one. In every case the server speaks plain HTTP on port 8787 and must sit behind a TLS-terminating reverse proxy.

Generate tokens first (one per person; each token is its own library):

```bash
node -e 'console.log(require("crypto").randomBytes(32).toString("base64url"))'
```

### Docker Compose with Caddy (recommended)

`server/docker-compose.yml` runs the server and Caddy, which fetches a Let's Encrypt certificate automatically.

```bash
cd server
cp .env.example .env        # set TRELLIS_SYNC_DOMAIN and TRELLIS_SYNC_TOKENS (or TRELLIS_SYNC_TOKEN_HASHES)
docker compose up -d --build
docker compose ps           # the trellis-sync service turns "healthy" once GET /health answers
```

The image (`server/Dockerfile`, built from the repository root because it also serves the web app) runs as the unprivileged
user 1000, keeps its state in the `/data` volume and has a `HEALTHCHECK` on `/ready`. Build it on its own with
`docker build -f server/Dockerfile -t trellis-sync .` from the repository root, or pull a release:
`ghcr.io/walshd1/trellis-sync-server:<version>` ([Verify the image](#verify-the-image)).

Prefer Docker secrets over environment variables for tokens: mount a file and set `TRELLIS_SYNC_TOKENS_FILE=/run/secrets/trellis_tokens`
(one token per line), or store only hashes in `TRELLIS_SYNC_TOKEN_HASHES` (`sha256` hex of each token).

Other layouts in `server/`: `docker-compose.ha.yml` (a primary and a warm standby behind Caddy, which follows `/ready`),
`docker-compose.cluster.yml` (routing proxies, a control node and two nodes; needs the cluster code of the scaling work,
[SCALING-PLAN.md](SCALING-PLAN.md)) and the observability profile ([Alerts and dashboards](#alerts-slos-and-dashboards)).

### Docker hardening

The image and the Compose files are locked down by default (package o-ops). What each setting does:

| Setting | Where | Effect |
| --- | --- | --- |
| `FROM scratch` runtime | Dockerfile | Only the `node` binary, musl, libstdc++, libgcc, the CA bundle, the server and the web app. No shell, package manager or `wget`: `docker exec … sh` does not work; run the server's own commands as `docker compose exec trellis-sync /usr/local/bin/node /app/src/server.js <command>`. |
| Base pinned by digest | Dockerfile `ARG NODE_IMAGE` | The build is reproducible; Dependabot proposes digest bumps. Behind a Docker Hub rate limit pass the same digest through a mirror: `--build-arg NODE_IMAGE=mirror.gcr.io/library/node:24-alpine@sha256:<digest>` (Compose reads `NODE_IMAGE` from `.env`). |
| `USER 1000:1000` | Dockerfile, `user:` | Never root. 1000 is the id of the old image's `node` user, so existing volumes work without a `chown`. |
| `read_only: true`, `tmpfs: /tmp` | Compose | The root file system cannot be changed; the server writes only to `/data` and a 64 MB `/tmp` (`noexec`). |
| `cap_drop: [ALL]`, `no-new-privileges` | Compose | No Linux capabilities (the server listens on 8787, not a privileged port), no setuid escalation. |
| `pids_limit: 256`, `mem_limit: 1g` | Compose | A runaway process cannot exhaust the host. Raise `mem_limit` for large libraries. |
| `init: true` | Compose | A tiny init reaps child processes (document conversion spawns `soffice`). |
| `HEALTHCHECK` | Dockerfile | `src/healthcheck.js` asks `/ready`: healthy on a ready primary and on a standby; Compose and Swarm restart an unhealthy container. |
| `stop_grace_period: 30s` | Compose | Longer than the server's drain (`TRELLIS_SHUTDOWN_GRACE_MS`, 20 s): see [Graceful shutdown](#graceful-shutdown). |
| `json-file` with `max-size` | Compose | Logs rotate (5 × 10 MB). |
| Caddy pinned by digest, `cap_add: [NET_BIND_SERVICE]` only | Compose | The proxy gets just the right to bind 80 / 443. |

**Upgrade note.** The image now has an `ENTRYPOINT` (`node /app/src/server.js`), so a Compose `command:` is passed to the
server as arguments (`command: ["standby", "--from", "https://…"]`); an old override such as
`command: node src/server.js …` must drop the `node src/server.js` part. There is no shell for `sh -c` overrides.
The deploy tests check every setting above, statically and in running containers (`deploy/test/README.md`).

### Verify the image

Release images are built by `.github/workflows/container.yml` for `linux/amd64` and `linux/arm64`, scanned (Trivy; the
build fails on fixable HIGH / CRITICAL findings, `.trivyignore` lists accepted ones with a reason and an expiry), signed
keyless with cosign, and carry an SPDX SBOM and a build-provenance attestation. Deploy by digest and check it first:

```bash
IMAGE=ghcr.io/walshd1/trellis-sync-server
DIGEST=$(docker buildx imagetools inspect $IMAGE:2.0.0-beta.1 --format '{{json .Manifest.Digest}}' | tr -d '"')
cosign verify $IMAGE@$DIGEST \
  --certificate-identity-regexp '^https://github.com/walshd1/trellis/.github/workflows/container.yml@refs/tags/v' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
cosign verify-attestation --type spdxjson $IMAGE@$DIGEST \
  --certificate-identity-regexp '^https://github.com/walshd1/trellis/' --certificate-oidc-issuer https://token.actions.githubusercontent.com
gh attestation verify oci://$IMAGE@$DIGEST --repo walshd1/trellis
```

The same SPDX SBOM is attached to the GitHub Release as `trellis-sync-server-image-<tag>-sbom.spdx.json`, with its own
provenance attestation (`gh attestation verify <file> --repo walshd1/trellis`; [RELEASING.md](RELEASING.md#verifying-a-download)).

Then set `TRELLIS_IMAGE=$IMAGE@$DIGEST` in `.env` (Compose) or `image.digest` (Helm).

### Kubernetes (Helm chart)

`deploy/helm/trellis` installs one of three modes; `deploy/k8s/<mode>/trellis.yaml` are the same manifests rendered for
`kubectl apply` without Helm. `deploy/README.md` has the details. The chart needs Kubernetes 1.33 or later (the oldest
release still maintained upstream); 1.35 or later is recommended.

| Mode | What runs | Clients reach |
| --- | --- | --- |
| `single` | one node (StatefulSet, one PVC) | the node |
| `ha` | a primary and a warm standby (two StatefulSets, a PVC each, kept on different machines) | the pod that answers `/ready` 200 (the primary; the standby is never Ready) |
| `cluster` | routing proxies (Deployment + HPA), a control node (leader Lease), N nodes (+ optional standbys) | the proxies |

```bash
kubectl create namespace trellis
kubectl -n trellis create secret generic trellis-secrets \
  --from-file=tokens=./tokens.txt \
  --from-literal=metrics-token="$(openssl rand -hex 24)" \
  --from-literal=replica-token="$(openssl rand -hex 32)"      # ha (and cluster standbys); cluster also needs node-token
                                                              # and server-key (below)
helm install trellis deploy/helm/trellis -n trellis --set mode=ha --set existingSecret=trellis-secrets \
  --set ingress.enabled=true --set ingress.host=sync.example.com --set ingress.className=traefik
```

The chart assumes no ingress controller: the example Ingress has no class unless you set `ingress.className` (empty uses
the cluster's default IngressClass) and no annotations. Whatever sits in front must terminate TLS, keep the live-update
stream (`/v1/events`, server-sent events) open for about an hour without buffering it, and accept request bodies of
60 MB or more (attachments). Set that with your controller's own annotations (`ingress.annotations`); `values.yaml` lists
what Traefik and others need. ingress-nginx is no longer maintained upstream; its annotations are kept in `values.yaml`
as a commented example only. The controller-neutral alternative is the Gateway API: turn the Ingress off and attach an
HTTPRoute to a Gateway you already run (Envoy Gateway, Istio, Cilium, Traefik, NGINX Gateway Fabric, a cloud gateway):

```bash
helm install trellis deploy/helm/trellis -n trellis --set mode=ha --set existingSecret=trellis-secrets \
  --set ingress.enabled=false --set gateway.enabled=true \
  --set 'gateway.parentRefs[0].name=public' --set 'gateway.parentRefs[0].namespace=gateway' \
  --set 'gateway.hostnames[0]=sync.example.com' --set gateway.timeouts.request=0s
```

The Gateway terminates TLS for the hostname; `gateway.timeouts.request=0s` turns the route's request timeout off where
the implementation supports HTTPRoute timeouts (otherwise set the equivalent on the Gateway or its policy objects).

What the chart enforces: `existingSecret` (or `secrets.create` with values you pass on the command line) — it refuses to
render without one, refuses `image.tag=latest` and refuses secret-looking keys in `config`; secrets are mounted as files
(`0440`), never in the ConfigMap; pods run as UID 1000 with `runAsNonRoot`, a read-only root, all capabilities dropped,
seccomp `RuntimeDefault` and no service-account token (except the control node, whose Role can only touch its Lease); they
pass the `restricted` Pod Security Standard. Probes: startup and liveness on `/health`, readiness on `/ready`; a `preStop`
sleep lets endpoints drop the pod before `SIGTERM`, and `terminationGracePeriodSeconds` covers the drain. NetworkPolicies
allow clients only to the entry point, node ↔ standby replication, proxy / control ↔ nodes, and metrics only from the
`monitoring` namespace (`networkPolicy.metricsNamespaceSelector`). With the Prometheus Operator, `metrics.serviceMonitor`
and `metrics.prometheusRule` add scraping and the alerts below. Do not use `helm install --wait` in `ha` mode (it waits for
the standby to become Ready, which it never does).

### systemd (bare Node.js)

```bash
sudo useradd --system --home /var/lib/trellis --shell /usr/sbin/nologin trellis
sudo install -d -o trellis -g trellis -m 0700 /var/lib/trellis
sudo git clone https://github.com/walshd1/trellis /opt/trellis      # or unpack a release's source archive
cd /opt/trellis && npm ci && node scripts/build-web.js pwa          # optional: the web app at / (dist/web-pwa)
sudo install -d -m 0750 -o root -g trellis /etc/trellis
sudoedit /etc/trellis/sync.env    # TRELLIS_SYNC_TOKENS_FILE=/etc/trellis/tokens, TRELLIS_SYNC_PUBLIC_URL=https://sync.example.com, ...
sudo chmod 0640 /etc/trellis/sync.env
```

`/etc/systemd/system/trellis-sync.service`:

```ini
[Unit]
Description=Trellis Sync Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=trellis
Group=trellis
WorkingDirectory=/opt/trellis/server
EnvironmentFile=/etc/trellis/sync.env
Environment=NODE_ENV=production TRELLIS_SYNC_DATA_DIR=/var/lib/trellis TRELLIS_SYNC_HOST=127.0.0.1 PORT=8787
ExecStart=/usr/bin/node src/server.js
Restart=on-failure
RestartSec=5
UMask=0077
# sandboxing
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ReadWritePaths=/var/lib/trellis
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
LockPersonality=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
CapabilityBoundingSet=
SystemCallArchitectures=native

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now trellis-sync
journalctl -u trellis-sync -f
```

`TRELLIS_SYNC_HOST=127.0.0.1` keeps the plain-HTTP port off the network; only the proxy on the same host reaches it. If
you turn on document conversion (`TRELLIS_SYNC_LIBREOFFICE`), its sandbox needs user namespaces: drop the restrictive
`RestrictAddressFamilies`/`CapabilityBoundingSet` lines only if conversion fails, and read "Document conversion" in the
server README.

Run one process per data directory: locks and rate limits live in memory, so two processes must never share a data
directory (the second one is refused by `DATA_DIR/_server.lock`). For a second server that can take over, give it its own
data directory and run it as a warm standby ([High availability](#high-availability-warm-standby)).

## HTTPS through a reverse proxy

The server never terminates TLS itself. Whatever proxy you use: forward `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`,
allow request bodies of at least `TRELLIS_SYNC_MAX_BODY` (50 MB by default), disable response buffering for event streams
(`/v1/events`, `/v1/live`), and set **`TRELLIS_SYNC_TRUST_PROXY=1`** so rate limits see the real client address. Set it
only when the proxy is the server's sole peer (with `TRELLIS_SYNC_HOST=127.0.0.1` or a private Docker network), or clients
can forge their address. Also set `TRELLIS_SYNC_PUBLIC_URL=https://sync.example.com` so generated links use https.

**Caddy** (automatic certificates; this is `server/Caddyfile`):

```caddy
sync.example.com {
	encode gzip
	request_body {
		max_size 60MB
	}
	request_header -X-Request-Id
	request_header -Traceparent
	request_header -Tracestate
	reverse_proxy 127.0.0.1:8787
	header {
		Strict-Transport-Security "max-age=31536000"
		-Server
	}
}
```

**nginx** (certificates from certbot or similar):

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name sync.example.com;
    ssl_certificate     /etc/letsencrypt/live/sync.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/sync.example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    client_max_body_size 60m;
    add_header Strict-Transport-Security "max-age=31536000" always;
    server_tokens off;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Request-Id $request_id;   # never the client's own
        proxy_set_header Traceparent "";
        proxy_set_header Tracestate "";
        proxy_buffering off;            # event streams
        proxy_read_timeout 1h;          # long-lived /v1/events and /v1/live
    }
}
server {
    listen 80;
    server_name sync.example.com;
    return 301 https://$host$request_uri;
}
```

Point the apps at `https://sync.example.com`; set `TRELLIS_SYNC_CORS_ORIGINS` to the exact origins of any web app served
from another address (for example your PWA's origin), never `*` in production.

## First devices and the setup key

1. Start the server with a configured token (`TRELLIS_SYNC_TOKENS`, `_TOKENS_FILE` or `_TOKEN_HASHES`).
2. Connect the first device with that token (Settings → Sync → Trellis Sync Server). Its first sync asks for a sync
   passphrase (end-to-end encryption is the default for a server that is not on the same computer; going without needs an
   explicit, confirmed choice); further devices enter the same passphrase. Each device registers a credential of
   its own on its next sync; add further devices by pairing from an existing one (Settings → Sync → Devices: PIN, passkey
   or recovery words).
3. **Once your devices are set up, retire the configured token:** run `trellis setup-key rotate` (with the `trellis` CLI
   logged in with the configured token), or `POST /v1/setup-key`. It prints a new `tsk_…` setup key once; store it in your
   password manager. The configured token then stops working for that library, so a token left in an `.env` file, a shell
   history or a backup of `/etc` can no longer open it. Keep the setup key for adding devices without pairing, the CLI and
   recovery; rotating again replaces it.
4. Lost a device? Remove it from another one (Settings → Sync → Devices); it is cut off on its next request.
5. **Enrol a server administrator with two-step verification:** open `https://sync.example.com/admin`, give a library's
   setup key (the configured token or the `tsk_…` key), choose a name and a password, and scan the QR code with an
   authenticator app; keep the 10 recovery codes with your password manager. Or on the host:
   `trellis-sync-server admin create <name>`, then sign in at `/admin` to set up the authenticator. From then on the setup
   key is only for adding a library's first device: rotating it, seeing every device, revoking tokens and reading the audit
   log need an administrator sign-in ([server/README.md "Server administration"](../server/README.md#server-administration)).
   Lost the authenticator and the recovery codes? On the host: `trellis-sync-server admin reset-mfa <name>`.
6. **Better: use passkeys or security keys** (see [Admin passkeys and security keys](#admin-passkeys-and-security-keys)),
   then require them.

## Hosted accounts (self sign-up)

To run the server as a service where people sign up themselves, with organisations, a data export and account deletion,
set `TRELLIS_SYNC_SAAS=1` and follow [saas.md](saas.md) (settings, mail, cluster, operator commands, billing hook points
and the checklist before opening sign-up). Off by default; nothing here changes for a server with configured tokens.

## Admin passkeys and security keys

TOTP codes can be phished: a look-alike page can ask for one and use it at once. A passkey or security key (WebAuthn)
cannot: the browser ties every signature to the real page's address.

**Enrol.** At the first sign-in choose "Use a passkey or security key instead" (instead of the authenticator app), or
later on the Account tab: name the key and press "Add a passkey or security key"; the browser asks for the key, its PIN
or your fingerprint. Adding one from a signed-in session first asks for a current passkey (or an authenticator code).
Register **two** per administrator (for example a security key on your key ring and one in a safe, or a passkey on your
phone), so losing one does not lock you out. Then switch on "Require a passkey or security key for every administrator"
on the Account tab, or set `TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT=1` (the host's setting cannot be switched off
from the page). From then on authenticator codes are refused for anyone who has a passkey; anyone without one must add
one right after their next password + code sign-in.

**Addresses.** Passkeys belong to a host name (the RP id): open `/admin` under the name you will always use
(`https://sync.example.com/admin`), never by IP address. If the page is reachable under several names, set
`TRELLIS_SYNC_ADMIN_RP_ID` (a parent domain of all of them, e.g. `example.com`) and list the page addresses in
`TRELLIS_SYNC_ADMIN_ORIGIN`. Changing the name later makes existing passkeys stop working (sign in with a recovery code
and register new ones). Security keys without a PIN need `TRELLIS_SYNC_ADMIN_PASSKEY_UV=preferred`.

**Lost a key.** Sign in with another key and remove the lost one on the Account tab. With only a recovery code left:
under the requirement, a recovery code opens a limited session (a red banner, the Account tab only): add a new key, remove
the lost one, then "Sign in with a passkey to open the console". Every such use is in the audit log
(`admin.recovery-used` with `bypass`). With nothing left, on the host:

```bash
trellis-sync-server admin passkeys alice                  # id, name, kind, added, last used
trellis-sync-server admin remove-passkey alice 3q2-7w    # by id (or a 6+ character prefix) or name; "all" for every key
trellis-sync-server admin reset-mfa alice                 # everything: authenticator, passkeys, recovery codes
```

These sign the administrator out; with no second factor left they enrol again at the next sign-in.

**Single sign-on.** With `TRELLIS_SYNC_OIDC_TRUST_MFA=1` and the requirement on, the identity provider must report a
phishing-resistant method in the ID token's `amr` (`hwk`, `swk`, `phr` or `phrh`), or what `TRELLIS_SYNC_OIDC_REQUIRE_AMR`
/ `TRELLIS_SYNC_OIDC_REQUIRE_ACR` say (the ACR list is also sent as `acr_values`). Many providers send no `amr` until
configured; check one sign-in in the audit log (`admin.signin` shows `amr` and `acr`) before switching the requirement on.

## Configuration

All configuration is through environment variables; the generated [reference](#environment-variable-reference) at the
end lists every one with its default, and `server/README.md` explains each in full. The ones most deployments set:

| Variable | Why |
| --- | --- |
| `TRELLIS_SYNC_TOKENS_FILE` or `TRELLIS_SYNC_TOKEN_HASHES` | Tokens without plain text in the environment |
| `TRELLIS_SYNC_DATA_DIR` | Where state lives (`/data` in Docker) |
| `TRELLIS_SYNC_PUBLIC_URL` | `https://` base for calendar, MCP, broker and published-page links |
| `TRELLIS_SYNC_TRUST_PROXY` | `1` behind exactly one reverse proxy |
| `TRELLIS_SYNC_HOST` | `127.0.0.1` when the proxy runs on the same host |
| `TRELLIS_SYNC_CORS_ORIGINS` | Exact origins of web apps served from another address |
| `TRELLIS_SYNC_STORAGE_QUOTA_BYTES`, `TRELLIS_SYNC_MAX_DATA_BYTES` | Per-library budgets on shared servers |
| `TRELLIS_SYNC_SMTP_*` | E-mail reminders and digests |
| `TRELLIS_SYNC_SPACES` | `1` to allow shared spaces |

Optional features that make outgoing requests (link previews, calendar-feed fetching, publishing, the WebDAV relay) are on
by default and protected against server-side request forgery; turn off what you don't use (`TRELLIS_SYNC_LINK_PREVIEW=off`,
`TRELLIS_SYNC_ICS_FETCH=off`, `TRELLIS_SYNC_PUBLISH=off`, `TRELLIS_SYNC_WEBDAV_PROXY=0`).

On/off switches of the sync server (those read by `src/config.js`) all take the same words, in any letter case: `1`,
`true`, `yes` or `on` turn a feature on; `0`, `false`, `no` or `off` turn it off; unset or empty keeps the default. Any
other value stops the server at start-up with a message naming the variable, so a typing error cannot leave a feature on
or off by surprise. `TRELLIS_SYNC_TRUST_PROXY` also takes a number of trusted proxy hops (at most 10).

## Data directory and permissions

Everything the server knows is in `TRELLIS_SYNC_DATA_DIR`: per library (`<sha256 of the token>/`) its `data.json`,
`integrations.json` (e-mail settings, and task-source tokens in sealed form), attachments and logs of changes; and at the top
`_secrets.json` (hashes of capture tokens and secret addresses), `_setup.json`, `_audit.log` (token and secret creation and
revocation, ids and labels only) and the Web Push keys.

- The server creates the directory with mode `0700` and writes every file with mode `0600` (atomically: temp file, fsync,
  rename). Keep it that way: owned by the service user, not world-readable, not inside a web root, not on a shared network
  drive without encryption.
- In Docker the `/data` volume is owned by `node` (uid 1000). If you bind-mount a host folder, `chown 1000:1000` it and
  `chmod 700`.
- Encrypt the disk or volume at rest if the host is shared or in the cloud: libraries are only end-to-end encrypted when
  the user turns on encryption in the app, and `integrations.json` holds third-party tokens.

### Damaged state files

The small state files at the top of the data directory, and a few per library, are read strictly: a missing file means
"not created yet", but a file that exists and cannot be read or parsed stops the server (or the request) with an error
instead of being treated as empty. This covers `_admin.json` (administrator accounts), `_saas.key` (the hosted-accounts
key), `_epoch.json` (the HA epoch and fence), `_setup.json` (rotated setup keys and retired configured tokens),
`_transport.json`, `_untied-tokens.json`, each library's `billing.json` and the control node's `moves.json`. Reading
any of them as empty would reopen the first-administrator setup, replace the accounts key (signing everyone out), unfence
a fenced node, let retired tokens sign in again, or drop billing state and queued moves. These files are written
atomically and durably (temporary file, fsync, rename, folder fsync), so damage normally means a disk, permission or
manual-editing fault.

The error names the file and the kind of fault (`state_damaged`, for example `read failed: EACCES` or `not readable as
stored`), never its content. A copy of the damaged file is kept beside it as `<name>.damaged-<time>`; the file itself
stays in place, so a restart refuses again instead of starting with empty state. To recover:

1. Stop the server (or the control node). Check the disk (`df`, `dmesg`) and the file's owner and mode (`0600`, owned by
   the service user, uid 1000 in Docker): a permission fault is fixed by `chown`/`chmod` alone, and the server starts.
2. Otherwise restore that one file from the latest backup (see [Backups](#backups)) into the data directory, with mode
   `0600`. On an HA standby, the primary's copy is the source; on a cluster, a control replica's `moves.json` is.
3. Start the server and check `GET /health` and the log. Keep the `.damaged-*` copy until you are sure, then delete it:
   it may hold secrets (password hashes, keys).
4. Only if no backup exists: for `_untied-tokens.json` and `_transport.json`, removing the file lets the server decide
   again (untied tokens count as made after the new date; the transport policy is decided from the data present). For
   `_saas.key` and `_admin.json`, removing the file signs every hosted account out, or reopens the first-administrator
   setup to the holder of a library setup key; do it only on a trusted network and enrol an administrator at once
   (`trellis-sync-server admin create <name>`). Never remove `_epoch.json` on a node that may have been fenced.

### Sealed integration credentials

The credentials the server keeps for integrations (Nextcloud and CalDAV passwords, Microsoft 365 and Google Workspace
tokens, task-source tokens, the Nextcloud Talk secret and Matrix token, OmniProject secrets, webhook and Slack signing
secrets, the IMAP app password) are sealed inside their state files with AES-256-GCM under `DATA_DIR/_imap.key` (made
once, mode `0600`; `src/sealed-secrets.js`). The field keeps its name; its value is `{"v": 1, "iv", "tag", "data"}`.

- **Upgrading.** On its first start as a primary, the server seals the plain values an older version left, file by file,
  under each file's own lock, and replaces each file atomically (temporary file, fsync, rename). The log says
  `sealed stored integration credentials` with the number of files and fields, never a value. Nothing else to do.
- **What it protects.** A copy of a namespace folder, a volume snapshot or one state file no longer shows a token. It
  does **not** protect against anyone who can also read `_imap.key`: someone in control of the host or the server
  process, or anyone with a full backup (the built-in `backup` command copies the key with the data). Keep the file mode,
  encrypt the disk and the backups; if you copy backups to a less trusted place, keep `_imap.key` apart from them.
- **Keeping the key apart.** Set `TRELLIS_SYNC_SEAL_KEY_FILE` to a file outside the data directory: a mounted secret (32 bytes, 64
  hex digits or base64), or a path in a folder the server may write, where it makes the key itself. On the next start as a
  primary every stored value is sealed again with that key and `_imap.key` is deleted, so neither a copy of the data
  directory nor a backup, old or new, opens a current credential. Keep a copy of the key: the backup does not hold it and says so.
  A standby and every node of a cluster need the same file; give it to all of them before setting it on the first. To go
  back, copy the key to `DATA_DIR/_imap.key` (as 32 raw bytes) and remove the setting.
- **Old plain copies.** The rename replaces the file, but blocks of the old file may remain on the disk until reused, and
  backups made before the upgrade still hold plain values. Rotate the third-party tokens (reconnect the integration) if an
  older backup may have leaked.
- **Losing the key.** If `_imap.key` is lost or replaced, a sealed value no longer opens: the integration's requests fail
  with `sealed_unreadable` (the server never treats it as "no credential" and never overwrites it). Restore `_imap.key`
  from the backup it came with, or disconnect and connect the integration again. On HA the standby receives the key with
  the data; on a cluster every node holds the same `_imap.key` (it is one of the shared key files of
  [Runbook: add a node](#runbook-add-a-node), and a move refuses to start while they differ), so sealed values move with
  their library.
- **Rolling back** to a version from before this change: those integrations need connecting again (the older server
  cannot read sealed values).

## Backups

The data directory is the whole state, and writes are atomic, so a file-level copy taken while the server runs is
consistent. How to back up, restore and verify (including the built-in commands, where available) is in
[server/README.md, "Backups"](../server/README.md#backups) (earlier versions: ["Backup and restore"](../server/README.md#backup-and-restore)).
In short:

- Back up `TRELLIS_SYNC_DATA_DIR` daily to another machine, and keep several generations.
- Backups contain everything the server holds (task-source tokens included): encrypt them and protect them like the server.
- Test a restore now and then: restore into a scratch directory, start a second server on another port with that
  directory, and check `GET /health` and a sync from a test device.
- A device can also put its library back by pushing its own copy, which merges into the server's.

## Updates and rollbacks

Every release names its version (`GET /health` → `version`) and lists changes in [CHANGELOG.md](../CHANGELOG.md); read the
"Known issues" and any upgrade notes before updating.

**Update:**

1. Take a backup of the data directory (above).
2. Docker: `git pull` (or check out the release tag, e.g. `git checkout v2.0.0-beta.1`), then
   `docker compose up -d --build`. systemd: check out the tag in `/opt/trellis`, `npm ci`, rebuild the web app
   (`node scripts/build-web.js pwa`) if you serve it, then `sudo systemctl restart trellis-sync`.
3. Check `curl -fsS https://sync.example.com/health` shows the new version, and sync one device.

**Roll back:** check out the previous tag and rebuild or restart the same way. Data written by a newer version is normally
read by the previous one (unknown fields are kept), but if the release notes say a format changed, stop the server and
restore the backup from step 1 as well. Apps that already updated keep working against an older server; features the
server lacks are reported as unavailable (`/v1/health` capabilities).

**Upgrading to 2.0.0-beta.1 (server administration and the audit log).** Nothing changes for sync: library tokens,
device credentials, API, capture and member tokens work as before, and the setup key keeps every power it had until you
enrol an administrator. The server logs a warning at every start until then (`admin_not_enrolled`). After the upgrade:
enrol an administrator at `/admin` (step 5 of [First devices](#first-devices-and-the-setup-key)); from then on
`trellis setup-key rotate` and `POST /v1/setup-key` answer `403 admin_required` and the rotation is done on the admin page.
The audit log gains a hash chain and coarse addresses (`/24`, `/48`) from the first new entry; older lines stay as they are
and `trellis-sync-server audit verify` counts them as unchecked. Behind a plain-http LAN address (no TLS, not localhost) the
admin sign-in is refused unless you set `TRELLIS_SYNC_ADMIN_ALLOW_HTTP=1`. Rolling back to an earlier version ignores
`_admin.json` and `_audit.head` (and the setup key administers again).

Pin what you deploy: build from a release tag rather than `main`, and verify release downloads with `SHA256SUMS` and
`gh attestation verify` ([RELEASING.md](RELEASING.md#verifying-a-download)).

## High availability (warm standby)

One server per library is still the model: a second server follows the first as a **warm standby** (active–passive) and
is promoted by you when the first fails. Devices that know both addresses switch by themselves. Nothing changes until you
set the variables below; a data directory from an older version starts as a primary unchanged.

### Setup

1. Pick a replica token: `openssl rand -base64 48` (at least 32 characters). Set it on **both** servers as
   `TRELLIS_SYNC_REPLICA_TOKEN`; keep it out of the repository like the other secrets. On the primary it switches on the
   replication API (`/v1/replica/*`); every use is audited (`replica.connect`, `replica.fail`), it has its own lock-out (10
   failures in 15 minutes per address) and it needs HTTPS unless the standby connects over loopback
   (`TRELLIS_SYNC_REPLICA_ALLOW_HTTP=1` for a private network without TLS).
2. Start the standby on its own host and data directory with the same tokens and settings as the primary plus
   `TRELLIS_SYNC_ROLE=standby` and `TRELLIS_SYNC_REPLICA_FROM=https://sync.example.org` (or run
   `trellis-sync-server standby --from https://sync.example.org`). It copies the whole data directory (checking every
   file's sha256, writing each atomically), then follows the change feed. If its data directory was not empty, the old
   files are moved to `_before-standby-<time>/` first.
3. Optional: `TRELLIS_SYNC_PEER` on each server naming the other, so an old primary that comes back fences itself
   (below), and `TRELLIS_SYNC_PRIMARY_URL` on the standby so its `503 standby` answers name the primary.
   Recommended where both servers can be reachable at once: a [witness](#witness-write-lease) on a third host, so only
   one of them can take writes during a network partition.
4. On each device: Settings → Sync → **Backup server address** (the same HTTPS rules as the server address). The token and
   device credentials are the same on both servers, because they are in the replicated data.
5. If the web page is served by the primary and should keep syncing through the standby, add the primary's origin to
   the standby's `TRELLIS_SYNC_CORS_ORIGINS`.

The standby answers clients `503 {"code": "standby"}` with `Retry-After`, runs no reminders, IMAP watchers, fetchers or
other jobs, and refuses administrator account changes (`409 standby`). Administrators can sign in to its admin page: the
**Availability** tab shows the role, epoch and lag and has the Promote button. Its own sign-in sessions are kept in
`_admin-local.json`, which is never replicated.

### Monitoring

- `/ready` on each server: exactly one should answer `200`.
- Lag: `/v1/health` with the replica token (`Authorization: Bearer <replica token>`) or an administrator's session shows
  `ha.replica` on the standby: `lagChanges`, `lagSeconds`, `lastOk`, `following` and any `alert` (for example
  `primary_epoch_lower` when it was pointed at an old primary, or `primary_unavailable`), `lastError` and `refused` (files
  whose sha256 did not match and were not written). Alert when `lagSeconds` grows past a
  minute or `lastOk` is old.
- Log lines with `"level":"error"` mentioning `replica`, `fenced` or `epoch`.

### Promote runbook

1. Make sure the old primary is really down, or cut it off (stop the service, power it off, or move the floating IP /
   DNS away). This is the step that prevents split brain; see below. With a [witness](#witness-write-lease) the
   promotion itself is refused (`409 lease_held`; the command exits 1 with "still holds the write lease") while the old
   primary's lease runs: stop the old primary (a clean stop releases its lease at once) or wait until its lease runs out
   (at most `TRELLIS_SYNC_WITNESS_LEASE_MS` after it lost the witness), then promote again.
2. On the standby: `trellis-sync-server promote --data /data` (it signals the running server, or promotes the data
   directory offline), or press Promote on the admin page (a signed-in administrator with a full session). The epoch in
   `_epoch.json` goes up by one; the server becomes the primary in place, starts its jobs and answers `/ready` 200.
   Audited `ha.promote`.
3. Move the traffic: point DNS or the floating IP at the new primary. Devices with the backup address already switched
   when the old one stopped answering and the new one answered as primary.
4. Later, rebuild the old primary as the new standby: `trellis-sync-server standby --from https://new-primary`. Its own
   files (including any writes it took after the split) are kept in `_before-standby-<time>/` for a manual look.

### Fencing and split brain

Without a [witness](#witness-write-lease) there is no shared arbiter, so fencing is best effort:

- Every answer carries `X-Trellis-Epoch`. A standby refuses to follow a primary with a lower epoch than its own and
  raises an alert.
- A primary with `TRELLIS_SYNC_PEER` asks the peer's `/v1/health` at start and every `TRELLIS_SYNC_PEER_CHECK_MS`; if the
  peer is a primary with a higher epoch, it **fences itself**: writes and sync stop with `503 {"code": "fenced"}`, `/ready`
  answers `503 fenced`, and the fence is logged, audited (`ha.fenced`) and kept in `_epoch.json` across restarts.
- Devices remember the highest epoch they have seen per library and send it as `X-Trellis-Min-Epoch`; a server with a
  lower epoch answers `409 stale_epoch` and the device won't sync with it.
- Residual risk: if the two servers cannot see each other and devices can reach both (a network partition), both can take
  writes for a while. Client-side merging and the restored-server flow limit the damage (devices keep their own changes and
  re-push them), and the fenced side's files are kept aside when it is rebuilt, but a change made only on the losing side
  needs a manual look. Prevent it with a witness (below), STONITH (power off or firewall the old primary before
  promoting), a single floating IP or a DNS switch that only ever points at one server.

### Witness (write lease)

A witness is a third, tiny process that grants one **write lease** at a time, so during a partition only the side that
can reach it takes writes. Run it on a third host (or next to the cluster's control node), with a token of its own:

```sh
TRELLIS_SYNC_WITNESS_TOKEN=$(openssl rand -base64 48) TRELLIS_WITNESS_DATA_DIR=/var/lib/trellis-witness \
  trellis-sync-server witness            # port 8789 (TRELLIS_WITNESS_PORT), state in witness.json
```

On **both** servers set `TRELLIS_SYNC_WITNESS_URL=https://witness.example.org`, the same `TRELLIS_SYNC_WITNESS_TOKEN`
and, optionally, `TRELLIS_SYNC_WITNESS_LEASE_MS` (default 10000). Then:

- A primary asks for the lease at start and renews it every third of its length. It takes writes only while it holds it:
  without a valid lease every write to a client route (anything but GET / HEAD / OPTIONS) answers
  `503 {"code": "standby", "reason": "no_lease"}` (devices with a backup address fail over on it), `/ready` answers
  `503 lease`, and its reminders, IMAP watchers and other jobs pause until the lease is back. Reads keep working.
- A promotion (`promote`, the admin page's button or SIGUSR2) first asks the witness for the lease with **takeover**. The
  witness refuses while the old primary's lease runs (`409 lease_held`) or when it can't be reached
  (`503 witness_unreachable`); refusals are logged, audited (`ha.promote` with `result: fail`) and shown as an alert. When
  it grants it, the new epoch is the witness's, above every epoch it granted before, so the old primary's next renewal is
  answered "superseded" and it **fences itself** as soon as it can reach the witness again.
- Clock skew: the holder counts its lease from the moment it sent the request and for 80 % of its length, on its own
  monotonic clock, so it stops writing before the witness can hand the lease to anyone else (safe while the two clocks run
  within 20 % of each other in rate; wall-clock offsets don't matter). A clean stop releases the lease, so a planned
  switch needs no wait; after a crash it lapses after one lease length. A restarted witness counts the last holder's lease
  as live for one more lease length.
- `GET /v1/health` shows `lease: true|false` on a server with a witness; the Availability view (`ha.lease`) shows its
  epoch, remaining time and last error. The witness answers `GET /health` and `GET /witness/status` (with its token).

**Trade-off.** The witness turns a partition into unavailability for the side that cannot reach it: if the primary loses
the witness (the witness is down, or the link to it is), it stops taking writes after about 80 % of a lease even though
devices may still reach it, until the witness is back. A witness outage alone therefore stops writes on the pair (reads
continue); run it somewhere independent of both servers and monitor `/health`. Without a witness the pair keeps the
behaviour above: always writable, with the split-brain risk.

### Consistency, RPO and RTO

Files are copied whole and atomically, but an operation that writes several files (an upload and its record, an
administrator change and the audit line) can be seen half applied on the standby for a moment. Devices re-push on failover,
so the library converges; the encrypted-library prompt for a restored server may appear when the standby was a little
behind (confirm it on one device).

- **RPO** (data you can lose): the lag at the moment of failure, usually under a second on a healthy network (the change
  feed long-polls); devices still hold their own unsynced changes and push them to the new primary.
- **RTO** (time to recover): the time to notice and run `promote`, plus the DNS TTL when you move DNS. Devices with the
  backup address switch on their next sync once the standby is promoted.

## Cluster: many nodes behind a routing proxy

Step 2 of [SCALING-PLAN.md](SCALING-PLAN.md): each library lives on exactly one **node** (today's server, unchanged in
its model, optionally with its own warm standby). A **routing proxy** in front finds the library a request belongs to and
forwards it; a **control node** keeps the node map, runs moves and serves the admin page. Devices keep their server
address: it now points at the proxy. Sizing, OS tuning and the measured limits: [CAPACITY.md](CAPACITY.md). Nothing
changes for a single server until `TRELLIS_NODE_ID` is set.

| Component | Start | Port | Data |
|-----------|-------|------|------|
| Node | `trellis-sync-server` (or `serve`) with `TRELLIS_NODE_ID`, `TRELLIS_NODE_CONTROL_URL`, `TRELLIS_PROXY_NODE_TOKEN` | `PORT` (8787) | its own data directory |
| Control node | `trellis-sync-server control` with `TRELLIS_CONTROL_DATA_DIR`, `TRELLIS_PROXY_NODE_TOKEN` | `TRELLIS_CONTROL_PORT` (8788) | `map.json`, `map.log`, `moves.json`, administrators, its audit log |
| Routing proxy | `trellis-sync-server proxy` with `TRELLIS_PROXY_MAP=control`, `TRELLIS_PROXY_CONTROL_URL`, `TRELLIS_PROXY_NODE_TOKEN` | `PORT` (8787) | none (state comes from the control node and the nodes) |

The **node token** (`TRELLIS_PROXY_NODE_TOKEN`, 32 to 512 characters: `openssl rand -base64 48`) is shared by every
component and is how they trust each other. It travels only over TLS or between private addresses
(`TRELLIS_CLUSTER_ALLOW_HTTP=1` lifts that for a lab). Treat it like the replica token: it reads and moves whole
libraries. A small installation can run the control node inside the proxy (`TRELLIS_PROXY_WITH_CONTROL=1`, control on
loopback port 8788).

Every node (and each node's standby) also needs the **server identity key** every device pins
(`TRELLIS_SYNC_SERVER_KEY_FILE`, docs/SECURITY-MODEL.md "5h"): one file, made once and given to every node. A node refuses
to start without it, or when the file is missing, and never makes a key of its own.

```bash
trellis-sync-server key init --file ./server-key.json        # prints the fingerprint devices will see
kubectl -n trellis create secret generic trellis-secrets ... --from-file=server-key=./server-key.json   # Helm, cluster mode
```

The Compose cluster file shares it through the `trellis-cluster-key` volume (its header shows the one-off `key init`).
Rotate it with `trellis-sync-server key rotate --file ./server-key.json` and update the Secret (or the volume's file): the
nodes read it again within seconds and devices follow the signed rotation statement.

What the proxy routes, and how: library and device tokens, API, capture and path secrets (calendar feeds, MCP, e-mail in,
webhooks, push action links) through a hash index the nodes publish (`TRELLIS_PROXY_INDEX=lookup` keeps no index and asks
the nodes instead); publish links by slug; shared-space joins by space id; device pairing by request id and code; CalDAV
and WebDAV by their Basic credentials; `/admin` to the control node. Internal paths (`/_cluster/*`, `/cluster/*`,
`/v1/replica/*`) are never forwarded from outside. The proxy sets `X-Forwarded-*`, `X-Trellis-Client-IP` and its own
`X-Request-Id` (a client's is never kept; `traceparent` and `tracestate` are dropped unless `TRELLIS_PROXY_UPSTREAM_IDS=1`),
and believes an incoming `X-Forwarded-For` only for `TRELLIS_PROXY_TRUSTED_HOPS` proxies in front of it.
Per-address limits on failed sign-ins and unknown tokens are kept at the proxy (`TRELLIS_PROXY_AUTH_FAIL_MAX`,
`TRELLIS_PROXY_UNKNOWN_MAX`); the nodes keep their own per-library limits.

Hosted accounts ([saas.md "Cluster"](saas.md#cluster)) add calls between the members, all with the node token on paths the
proxy never forwards: nodes ask each other at `POST /_cluster/peer/<name>` (a session or passkey challenge held by
another node, an organisation's member on another node) and the control node at `POST /cluster/counters` (shared
sign-up, sign-in and other account limits) and `POST /cluster/abuse` (the abuse controls, below). The control node's admin
page merges the accounts and subscriptions of every node. When the control node can't be asked, account limits and abuse
checks fall back to per-node counting; a passkey sign-in whose challenge came from an unreachable node is refused
(trying again fetches a new challenge).

### Setup and migration from one server

1. Pick the node token and set it on every component. Keep the existing server's environment as it is.
2. Start the control node on its own small host (or with the proxy): `trellis-sync-server control`.
3. Restart today's server as node 1: add `TRELLIS_NODE_ID=n1`, `TRELLIS_NODE_CONTROL_URL=https://control:8788`.
4. `trellis-sync-server cluster init --node n1 --url https://n1.internal:8787 [--standby https://n1-standby.internal]`:
   the control node pages node 1's libraries into the map (all on n1).
5. Start the proxy and point the public name (DNS, load balancer or Caddy) at it instead of node 1. `GET /ready` on the
   proxy answers 200 once it has the map and a ready node. Devices notice nothing.
6. Create the control node's administrator: `trellis-sync-server admin create --data <control data dir>` and sign in at
   `https://<public name>/admin` (the proxy forwards it). The admin page and single sign-on settings now live on the
   control node; the nodes' own admin pages are not used. Its **Cluster** tab shows the leader, the map version and every
   node's state, health, libraries, load and weight, and does what the `cluster` commands do: set a weight, drain, mark
   down, make active, remove (asking first), rebalance, move libraries by prefix, add a node, cancel a queued move, and
   open a node's audit log. Each change is in the control node's audit log under the administrator.

Rollback before any move: point the public name back at node 1 and remove `TRELLIS_NODE_ID`. After moves, move the
libraries back to n1 first (`cluster move <prefix> n1`).

### Runbook: add a node

1. Copy the shared key files from node 1's data directory to the new node's (same owner, mode 0600): `_w10i.key`,
   `_imap.key`, `_publish.key`, `_vapid.json`. Moves refuse to start while they differ (push action links, IMAP
   passwords, publish links and Web Push keys must keep working after a library moves).
2. Start the node with its own `TRELLIS_NODE_ID`, the node token and the control URL (and its standby, if any).
3. `trellis-sync-server cluster add-node n2 https://n2.internal:8787 [--standby URL] [--weight 1]`. New libraries hash onto
   the active nodes by weight; existing ones stay where they are until moved.
4. `cluster rebalance --max-moves 50` (repeat later) or move chosen libraries (below).

### Runbook: move libraries

`trellis-sync-server cluster move <namespace-prefix> <node> [--max N]` queues a move for every placed library whose
namespace (the folder name, sha256 of the library token) starts with the prefix; a shared space moves with the library
that created it. Moves run one at a time: copy while the library stays writable, then a short write pause
(`TRELLIS_CLUSTER_PAUSE_MS`, 5 s at most: requests wait, then get `503 Retry-After: 1`), a final copy, a check that both
copies match, the map flip, and release. Requests that reach the old node afterwards are answered `421` and the proxy
replays them on the new one. `cluster moves` shows the queue and the last finished moves, `cluster cancel <id>` drops a
queued one. A move that fails before the flip is undone on both nodes; after the flip it is only finished forward. The old
node keeps a read-only copy for `TRELLIS_CLUSTER_GRACE_MS` (a day) before deleting it.

### Runbook: drain a node (maintenance or removal)

1. `trellis-sync-server cluster drain n2`: the node goes to `draining` (no new libraries) and every library is queued to
   the least loaded active node.
2. Watch `cluster status` until n2 holds nothing, then `cluster remove-node n2` (refused while it holds a library;
   drain and remove first ask the node for libraries it holds but hasn't reported yet) and stop it after the grace
   period, or `cluster set-node n2 --state active` to bring it back. A node that is gone for good and can't be asked is
   removed with `cluster remove-node n2 --force`; restore its libraries from backups.

### Runbook: rebalance

`trellis-sync-server cluster rebalance [--max-moves N]` moves libraries from the most to the least loaded node while that
narrows the gap (load: the sum of library weights divided by the node's weight). At most one run per
`TRELLIS_CONTROL_REBALANCE_MIN_MS`. Give a very large library more weight with `cluster weight <namespace> 10`, or a node
of its own: `cluster add-node big1 URL --dedicated` takes no ring placements, then move the library there.

### Runbook: a node fails

A node with a standby fails over as in [High availability](#high-availability-warm-standby): promote the standby; the
proxy and the control node check both members' `/ready` every 2 s and send traffic to the ready one with the higher epoch,
with no map change and no DNS change. A node without a standby: its libraries answer `503` until it is back, and so does any token
the proxy has not indexed yet (it cannot tell that node did not mint it; it never answers `401` for it, which would sign
devices out). `cluster set-node n2 --state down` stops the rebalancer from choosing it and lets the proxy call such tokens
unknown. Do not move libraries off a dead node: a move
needs the source.

### Runbook: control node failover

Run two or more control replicas. With `TRELLIS_CONTROL_LOCK=file` they share one data directory (a network file system
with working `O_EXCL` and rename, or one host); with `TRELLIS_CONTROL_LOCK=k8s-lease` each has its own and the
followers mirror the leader. Only the leader answers (others `503 not_leader`, `/ready` 503), so put them behind one
Service, or list them all in `TRELLIS_PROXY_CONTROL_URL` / `TRELLIS_NODE_CONTROL_URL` (comma-separated). When the leader
dies, a replica takes the lock after `TRELLIS_CONTROL_LOCK_TTL_MS` (15 s), reloads the map and finishes or aborts any
move in flight. Proxies and nodes keep routing with the map they hold while there is no leader; only moves, placements of
new libraries and the admin page wait. A replica stopped with SIGTERM hands the lock over at once.

### Shutdown and monitoring

SIGTERM on a proxy or control node: stop accepting, finish requests and the move in flight within
`TRELLIS_SHUTDOWN_GRACE_MS` (20 s), end event streams with a retry hint, release the lock, exit 0. Nodes stop as before.
`GET /health` on the proxy shows `mapVersion`, `indexEntries` and `lookupMisses`; `/ready` answers 200 when routing works.
Each component's `stats()` uses the metric names of the shared contract: proxy `proxy_requests_total{node,code_class}`,
`proxy_upstream_errors_total{node}`, `proxy_lookup_misses_total`, `proxy_index_entries`, `proxy_map_version`,
`proxy_moves_in_progress`, `proxy_move_lag_seconds{ns}`, `proxy_sse_connections`, `proxy_ratelimited_total{reason}`,
`proxy_node_ready{node}`; control `control_is_leader`, `control_lease_renew_failures_total`, `control_nodes{state}`,
`control_admin_sessions`. `cluster history` lists every map change; the control node's audit log records who made it.
Load-test a deployment with `scripts/loadtest/` before real traffic ([CAPACITY.md](CAPACITY.md#validate-on-your-own-infrastructure)).

## Message bus

The server's background work and the cluster's signals can go through a message broker: RabbitMQ, Kafka, or both. **A single
server needs none of this.** The default, `TRELLIS_BUS=memory`, keeps everything in the process, exactly as before: a webhook,
push or e-mail job is a function call, and nothing leaves the machine. Code: `server/src/bus/` (`index.js` the bus,
`topics.js` the catalogue, `outbox.js` the durable outbox, `wire.js` where the server publishes). The broker adapters are
`server/src/bus/amqp.js` and `server/src/bus/kafka.js`; a mode whose adapter is missing refuses to start with
`bus_adapter_missing`. Trust boundary: [SECURITY-MODEL.md §5i](SECURITY-MODEL.md#5i-the-message-bus-rabbitmq--kafka).

### When to use which

| `TRELLIS_BUS` | Use it when | What goes where |
| --- | --- | --- |
| `memory` (default) | one server, or an HA pair | everything in-process; HTTP and the existing retry queues as before |
| `amqp` | a cluster where jobs should run on whichever node is free, and proxies should react to map changes and revocations at once | jobs on work queues (one consumer per message), broadcasts on fan-out exchanges, log events on a topic exchange |
| `kafka` | you already run Kafka and want the library-changed / audit / connect streams in it, ordered and replayable | every topic on Kafka; jobs use one consumer group, broadcasts a group per process |
| `hybrid` | both: RabbitMQ for work, Kafka for the event log | queue and broadcast topics → RabbitMQ, log topics → Kafka (needs both addresses) |

Every process that should take part needs the same `TRELLIS_BUS`, `TRELLIS_BUS_KEY` and broker addresses: nodes, routing
proxies and the control node (`trellis-sync-server proxy` / `control` read the same variables). HTTP stays the source of truth
for the node map, secrets and placements. A broadcast only makes a proxy or node ask the control node sooner than its long
poll would.

### Topics

| Topic | Mode | Sealed | Published by | Consumed by |
| --- | --- | --- | --- | --- |
| `trellis.job.webhook` | queue | yes | outgoing webhooks (`src/push-hooks.js`), keyed by hook | any node: signs and sends the request |
| `trellis.job.push` | queue | yes | Web Push (encrypted and VAPID-signed by the producer) | any node: sends the prepared request |
| `trellis.job.email` | queue | yes | reminders, digests, follow notices, account mail (`src/integrations.js`, `src/app.js`) | any node: SMTP or GOV.UK Notify |
| `trellis.cluster.map-changed` | broadcast | no | the control node after each map commit | proxies and nodes: fetch the map now |
| `trellis.cluster.revoke` | broadcast | no | secret revoke, device removal, admin session revoke (the audit wrapper) | proxies: forget cached lookups for the namespace |
| `trellis.cluster.cache-invalidate` | broadcast | yes | a node in a cluster after a secret is created | proxies: drop a cached "unknown" for its hash, or refresh the map |
| `trellis.event.library-changed` | log (key: namespace) | no | every write (put, mutate, capture, e-mail in, a public form answer, a delta that changed something) | your own consumers (ids and a sequence number only) |
| `trellis.event.audit` | log (key: node) | no | every hash-chained audit line | your own consumers (SIEM) |
| `trellis.event.connect` | log (key: namespace) | no | connect-endpoint calls and connection changes | your own consumers |

Queue and log topics have dead letters. A message goes there after `TRELLIS_BUS_RETRY_ATTEMPTS` failed
handler attempts (default 5, back-off from `TRELLIS_BUS_RETRY_BASE_MS` to `TRELLIS_BUS_RETRY_MAX_MS`): on RabbitMQ the message is refused and the broker moves the original to the durable queue `trellis.q.<group>.<topic>.dlq` (through the `trellis.dlx` exchange); on Kafka the bus publishes `<topic>.dlq` (payload `{topic, id, attempts, error, failedAt, payload}`). A broadcast that keeps
failing is dropped, since the long poll covers it. Kafka topics are created on first use (3 partitions, replication up to 3) when the broker allows it; otherwise create them, and their `.dlq` topics, beforehand. Event payloads are signed but not sealed, so your own consumers can read
them after checking `x-trellis-sig` (HMAC-SHA256 over the message bytes with the key that `server/src/bus/index.js`
`deriveKeys` derives). They never carry a title, note, token or secret.

### Envelope and checks

Each message is JSON `{v: 1, id, topic, key, at, payload}` (sealed topics carry `sealed` in place of `payload`),
signed in the `x-trellis-sig: v1=<hex>` header. A consumer refuses, counts (`bus_rejected_total{reason}`) and
acknowledges, without retrying, a message that fails any of these checks, in this order: larger than
`TRELLIS_BUS_MAX_MESSAGE_BYTES`, a bad signature, bad JSON or envelope, an unknown topic, more than 5 minutes in the future,
older than `TRELLIS_BUS_MAX_AGE_MS` (log topics exempt), a sealed payload that does not open, a payload that fails the
topic's schema. Redeliveries of an id the subscription has already handled are dropped (`bus_duplicates_total`).

### Failure behaviour

- **The broker is down at start.** The server starts anyway and connects in the background (log line "message broker not
  reachable; retrying in the background"; `bus_up 0`).
- **The broker is down while running.** Published messages are appended to `DATA_DIR/_bus-outbox.log` and fsynced before the
  publish returns. A relay sends them in order per topic and key when the broker is back, then truncates the file. A
  restart in between loses nothing: the next process sends what the last one left.
- **The outbox is full** (`TRELLIS_BUS_OUTBOX_MAX_ENTRIES`, `_MAX_BYTES`). Requests that queue a job answer
  `503 bus_outbox_full` with `Retry-After: 30`. Events and broadcasts are dropped (`bus_dropped_total`; one error log line
  when it fills, one info line when it has room again).
- **A handler fails** (a webhook receiver is down, SMTP refuses). The message is redelivered with back-off, then goes to the
  dead-letter queue. With `memory` the existing behaviour stays: the webhook queue in each library retries on its own schedule.
- **Duplicates.** Delivery is at least once. Handlers are idempotent or dedup by id: a webhook delivery has its delivery id
  (`X-Trellis-Delivery`), and an e-mail may in rare cases go out twice after a crash between sending and acknowledging.
- **Shutdown.** SIGTERM stops the consumers, waits for handlers in flight, sends what it can from the outbox within the grace
  period, and leaves the rest on disk.

Metrics (with a broker only): `bus_up`, `bus_published_total{topic}`, `bus_consumed_total{topic}`,
`bus_rejected_total{reason}`, `bus_retries_total{topic}`, `bus_dead_letters_total{topic}`, `bus_dropped_total{topic}`,
`bus_handler_errors_total{topic}`, `bus_duplicates_total`, `bus_outbox_depth`, `bus_outbox_bytes`, `bus_outbox_full`,
`bus_outbox_oldest_seconds`, `bus_outbox_send_errors_total`. Alert on `bus_outbox_full == 1`, on `bus_outbox_oldest_seconds`
over a few minutes, and on any rise of `bus_rejected_total{reason="signature"}` (a misconfigured key or a forged message).

### Docker Compose (a lab on one private network)

```yaml
services:
  rabbitmq:
    image: rabbitmq:3.13-management
    environment:
      RABBITMQ_DEFAULT_USER: trellis
      RABBITMQ_DEFAULT_PASS: change-me                      # the same password as in secrets/amqp_url
    healthcheck: { test: ["CMD", "rabbitmq-diagnostics", "-q", "ping"], interval: 10s, retries: 10 }
  kafka:
    image: apache/kafka:3.9.1
    environment:
      KAFKA_NODE_ID: 1
      KAFKA_PROCESS_ROLES: broker,controller
      KAFKA_LISTENERS: PLAINTEXT://:9092,CONTROLLER://:9093
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://kafka:9092
      KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT
      KAFKA_CONTROLLER_QUORUM_VOTERS: 1@localhost:9093
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: 1
      KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: 1
  trellis:
    image: ghcr.io/walshd1/trellis-sync-server:<version>
    environment:
      TRELLIS_BUS: hybrid
      TRELLIS_BUS_KEY_FILE: /run/secrets/bus_key            # openssl rand -base64 48
      TRELLIS_AMQP_URL_FILE: /run/secrets/amqp_url          # amqp://trellis:<password>@rabbitmq:5672/
      TRELLIS_KAFKA_BROKERS: kafka:9092
      TRELLIS_BUS_ALLOW_PLAINTEXT: "1"                       # lab only: in production use amqps:// and Kafka TLS
    secrets: [bus_key, amqp_url]
    depends_on:
      rabbitmq: { condition: service_healthy }
      kafka: { condition: service_started }
secrets:
  bus_key: { file: ./secrets/bus_key }
  amqp_url: { file: ./secrets/amqp_url }
```

In production, run the brokers with TLS (`amqps://…:5671`, `TRELLIS_KAFKA_TLS=1`, `TRELLIS_BUS_CA_FILE` for a private CA),
give the server its own broker user limited to the `trellis.*` names, and drop `TRELLIS_BUS_ALLOW_PLAINTEXT`. CI runs the
adapter tests against these two images (`bus-integration` job in `.github/workflows/ci.yml`).

## Health checks and monitoring

- **`GET /health`** (and `/v1/health`) needs no token and answers `200 {"ok": true, "service": "trellis-sync", "version",
  "time"}`; with a valid bearer token `/v1/health` also lists the server's capabilities. Use it for load balancers, uptime
  monitors, the Docker `HEALTHCHECK` (built in) and post-deploy checks. It reveals the version, so block it at the proxy
  if you don't want that public.
- **`GET /ready`** needs no token: `200` only on the primary that holds the data-directory lock and can write to its disk;
  `503 {"reason": "standby" | "lock" | "disk" | "fenced" | "lease" | "draining"}` otherwise. Point the load balancer or floating-IP
  check at `/ready`, not `/health`, when you run a standby ([High availability](#high-availability-warm-standby)).
- **Process:** the service manager restarts the process on failure (`restart: unless-stopped` in Compose,
  `Restart=on-failure` in systemd). It drains on `SIGTERM`/`SIGINT` ([Graceful shutdown](#graceful-shutdown)).
- **What to watch:** the health check; disk space of the data directory (writes fail when the disk is full); log lines with
  `"level":"error"` (5xx answers and handler errors are always logged); bursts of `429` answers in the proxy log
  (rate limits or someone guessing tokens); certificate expiry if your proxy doesn't renew automatically; and
  `_audit.log` for tokens or secret addresses you didn't create. With Prometheus, the [alerts](#alerts-slos-and-dashboards)
  cover all of these.

### Graceful shutdown

On `SIGTERM` or `SIGINT` the server drains instead of dropping connections:

1. `/ready` answers `503 {"reason": "draining"}` at once, so load balancers and Kubernetes stop sending new requests; every
   answer from then on carries `Connection: close`.
2. Background jobs (reminders, integrations, web-push, IMAP watchers) and replication stop; live-update streams get
   `retry: 1000` and an `event: bye` so clients reconnect (to another server) after a second.
3. The listener closes; open requests finish, up to `TRELLIS_SHUTDOWN_GRACE_MS` (default 20 s). Requests still open then
   are cut. The lock on the data directory is released and the process exits **0** (a second signal exits 1 at once).
   The log shows `shutting down: draining` and `stopped` with how long it took and how many requests were cut.

Keep the supervisor's grace longer than the drain: Compose `stop_grace_period: 30s`; Kubernetes
`terminationGracePeriodSeconds` = `preStopSleepSeconds` + `shutdownGraceSeconds` + 15 (the chart computes it); systemd
`TimeoutStopSec=30`.

### Metrics

`TRELLIS_METRICS=1` starts a Prometheus listener (text format 0.0.4) on its **own** address, never on the API port:
`TRELLIS_METRICS_ADDR` (default `127.0.0.1:9464`). Any non-loopback address needs a bearer token
(`TRELLIS_METRICS_TOKEN_FILE`, or `TRELLIS_METRICS_TOKEN`, 16+ characters) or the server refuses to start; it answers only
`GET /metrics`. The Compose files bind it to `0.0.0.0:9464` inside the container without publishing the port, and the Helm
chart's NetworkPolicy lets only the monitoring namespace reach it.

Labels are fixed lists (route groups, status classes, operations): no paths, tokens, library ids, IP addresses or user
agents ever become label values, every metric has a series cap, and anything over it is counted in
`trellis_metrics_series_dropped_total{metric}` (`server/src/metrics.js`, tested in `server/test/metrics.test.js`).

| Metric | Type | Labels |
| --- | --- | --- |
| `trellis_http_requests_total` | counter | `group`, `code_class` (`2xx` …) |
| `trellis_http_request_duration_seconds` | histogram | `group` (live-update streams excluded) |
| `trellis_http_in_flight_requests` | gauge | |
| `trellis_sync_requests_total` | counter | `op` (`data_get`, `data_put`, `delta`), `outcome` (`ok`, `client_error`, `error`) |
| `trellis_sync_duration_seconds` | histogram | `op` (the latency SLO; buckets include 0.3 s) |
| `trellis_sse_connections` | gauge | `channel` (`events`, `live`) |
| `trellis_sse_connections_limit` | gauge | `channel`: the per-process stream cap (1000 events, `TRELLIS_SYNC_LIVE_MAX_SUBS` live) |
| `trellis_sync_clock_skew_warnings_total` | counter | uploads answered with a clock-skew warning (device clock off) |
| `trellis_webhook_deliveries_total` | counter | `outcome` (`ok`, `retry`, `gave_up`, `overflow`): outgoing webhooks |
| `trellis_webhook_queue_depth` | gauge | outgoing webhook deliveries waiting, at the last scheduler run |
| `trellis_ratelimited_total` | counter | `reason` (`ip`, `token`) |
| `trellis_auth_failures_total`, `trellis_auth_lockouts_total` | counter | |
| `trellis_admin_auth_failures_total`, `trellis_admin_lockouts_total` | counter | |
| `trellis_ready` | gauge | 1 when `/ready` answers 200 |
| `trellis_ha_role` | gauge | `role` (`primary`, `standby`, `fenced`) |
| `trellis_ha_epoch`, `trellis_ha_fenced`, `trellis_ha_peer_reachable` | gauge | |
| `trellis_ha_replication_lag_seconds`, `trellis_ha_replication_lag_changes`, `trellis_ha_replication_last_ok_timestamp_seconds` | gauge | standby only |
| `trellis_ha_alert` | gauge | `code` (`fenced`, `two_primaries`, `not_configured`, `primary_epoch_lower`, `primary_unavailable`, `other`) |
| `trellis_data_disk_total_bytes`, `trellis_data_disk_available_bytes` | gauge | |
| `trellis_libraries`, `trellis_quota_max_used_ratio`, `trellis_quota_libraries_near_limit` | gauge | |
| `trellis_job_runs_total`, `trellis_job_failures_total` | counter | `task` (`integrations`, `push_webhooks`, `imap`, `audit_verify`, `omniproject`, `audit_head`) |
| `trellis_job_last_success_timestamp_seconds` | gauge | `task` |
| `trellis_audit_chain_ok`, `trellis_audit_chain_last_verify_timestamp_seconds` | gauge | checked every `TRELLIS_METRICS_AUDIT_VERIFY_MS` |
| `trellis_audit_write_failures_total` | counter | audit records this process could not write (full disk, permissions); each also logs `audit write failed` at error level with the error code and place. Alert on any increase |
| `trellis_backup_last_success_timestamp_seconds` | gauge | from `_backup-status.json`, written by `server.js backup` |
| `trellis_build_info` | gauge | `component`, `version` |
| `trellis_metrics_series_dropped_total` | counter | `metric` |
| `process_cpu_seconds_total`, `process_resident_memory_bytes`, `process_start_time_seconds`, `nodejs_heap_used_bytes`, `nodejs_eventloop_lag_p99_seconds`, `nodejs_eventloop_lag_max_seconds` | counter / gauge | |
| `nodejs_heap_size_limit_bytes`, `process_memory_limit_bytes` | gauge | V8's heap limit; the container (cgroup) memory limit, 0 when there is none |
| `trellis_time_seconds` | gauge | the server's wall clock at scrape time (clock-drift alert) |
| `nodejs_gc_runs_total`, `nodejs_gc_duration_seconds_total` | counter | `kind` |

Cluster mode adds `trellis_proxy_*` (requests by `node` and `code_class`, upstream errors, node readiness, index size,
library moves and their lag by an 8-character `namespace_hash_prefix`, live streams, rate limits), `trellis_control_*`
(leadership, Lease renewal failures, nodes by `state`, admin sessions) and `trellis_node_*` (libraries owned, index publish
failures) from the same module (`STATS_SPECS` in `server/src/metrics.js`).

### Request ids and traces

Every answer carries `X-Request-Id`, and the server's log lines for that request (the request line and any error) carry the
same `rid`, so a user's report ("it failed at 14:02, request id …") finds the log line. The id is always the server's own:
an incoming `X-Request-Id` is never adopted, whatever proxy is in front (a cluster node keeps only the id its own routing
proxy set, proved with the node token). If the proxy in front sets its own request id and trace context (it overwrites
whatever the client sent), `TRELLIS_SYNC_UPSTREAM_IDS=1` (with `TRELLIS_SYNC_TRUST_PROXY`) logs that id as a separate
`upstream_rid` field, only when it is 16 to 64 characters of `[A-Za-z0-9_-]` (a hex id, a UUID), and continues its
`traceparent`; a cluster's routing proxy does the same with `TRELLIS_PROXY_UPSTREAM_IDS=1` (and
`TRELLIS_PROXY_TRUSTED_HOPS`). Leave both off when the proxy passes a client's headers on, as most ingress controllers and
gateways do unless configured to overwrite them. The shipped
Caddyfiles and the examples above remove a client's `X-Request-Id`, `traceparent` and `tracestate` anyway.

`TRELLIS_OTLP_TRACES_URL` sends request spans over OTLP/HTTP (JSON) to an OpenTelemetry collector, sampled at
`TRELLIS_OTLP_TRACES_SAMPLE` (default 10 %). A span carries only the method, the route group and the status: no paths,
payloads, ids, tokens, addresses or user agents. A `traceparent` header is continued only under `TRELLIS_SYNC_UPSTREAM_IDS`
(or, on a cluster node, from its routing proxy under `TRELLIS_PROXY_UPSTREAM_IDS`); otherwise every request starts a trace.
`TRELLIS_OTLP_TRACES_AUTH_FILE` holds the collector's `Authorization` header. Spans are queued in memory (2048 at most,
dropped beyond) and sent every 5 seconds; an unreachable collector never slows requests.

### Alerts, SLOs and dashboards

`deploy/observability/` holds Prometheus rules, Alertmanager routes, a blackbox probe and Grafana dashboards; the Compose
observability profile runs them next to the server:

```bash
cd server
mkdir -p secrets && chmod 700 secrets
openssl rand -hex 24 > secrets/metrics_token; openssl rand -hex 16 > secrets/grafana_admin_password; chmod 644 secrets/*
printf 'TRELLIS_METRICS=1\nTRELLIS_METRICS_TOKEN=%s\n' "$(cat secrets/metrics_token)" >> .env
docker compose -f docker-compose.yml -f docker-compose.observability.yml --profile observability up -d
# Grafana http://127.0.0.1:3000 (admin / secrets/grafana_admin_password), Prometheus :9090, Alertmanager :9093 (loopback only)
```

(The secret files are world-readable inside the `700` folder because the Prometheus and Grafana images run as their own
users.) Set your receivers in `deploy/observability/alertmanager/alertmanager.yml` and the public URL to probe in
`deploy/observability/prometheus/targets/blackbox.yml`. On Kubernetes, enable `metrics.serviceMonitor`,
`metrics.prometheusRule` and `metrics.grafanaDashboards` in the chart instead ([Monitoring setup](#monitoring-setup)).

**Objectives** (30 days): 99.9 % of sync requests succeed, and 99 % finish within 300 ms (p99 < 300 ms). The alerts use
multi-window burn rates: page at 14.4× (1 h and 5 min) or 6× (6 h and 30 min), ticket at 3× (1 day and 2 h) or 1× (3 days
and 6 h). Every alert has a severity (`critical` pages, `warning` is a ticket, `info`) and a `runbook_url` into
[RUNBOOKS.md](RUNBOOKS.md); `promtool test rules deploy/observability/tests/trellis-rules.test.yml` checks them.

### Monitoring setup

What has to be true for the alerts to work, whichever way you run Prometheus:

1. **Metrics on.** Every node and standby runs with `TRELLIS_METRICS=1`, `TRELLIS_METRICS_ADDR=0.0.0.0:9464` and a token
   file (`TRELLIS_METRICS_TOKEN_FILE`). The chart does this when `metrics.enabled` (the default) and reads the token from
   the Secret's `metrics-token`.
2. **Job names.** Prometheus scrapes nodes and standbys as job `trellis-node` (proxies `trellis-proxy`, control
   `trellis-control`) and labels a node and its standby with the same `trellis_pair`. The Compose `prometheus.yml` and the
   chart's ServiceMonitor set both; with a hand-written scrape config, copy the relabelling from
   `deploy/observability/prometheus/prometheus.yml`.
3. **Rules loaded.** The two files in `deploy/observability/rules/` (alerts and SLO recording rules). Without the
   recording rules the SLO alerts and dashboards stay empty.
4. **Alertmanager routes** `severity=critical` to a pager and `warning` to a ticket queue
   (`deploy/observability/alertmanager/alertmanager.yml`); `info` alerts are for the dashboards.

**Kubernetes with the Prometheus Operator** (kube-prometheus-stack):

```bash
helm upgrade --install trellis deploy/helm/trellis -n trellis --reuse-values \
  --set metrics.serviceMonitor.enabled=true --set metrics.serviceMonitor.labels.release=kube-prometheus-stack \
  --set metrics.prometheusRule.enabled=true --set metrics.prometheusRule.labels.release=kube-prometheus-stack \
  --set metrics.grafanaDashboards.enabled=true
```

The `release` label is whatever your Prometheus selects ServiceMonitors and rules by (`serviceMonitorSelector`,
`ruleSelector`). `metrics.grafanaDashboards` creates the ConfigMap `trellis-dashboards` with the label
`grafana_dashboard: "1"`, which the Grafana sidecar of kube-prometheus-stack (or the grafana chart's
`sidecar.dashboards.enabled=true`) loads; change `metrics.grafanaDashboards.labels` to the label your sidecar watches, and
set `metrics.grafanaDashboards.namespace` when it only searches Grafana's own namespace. The monitoring namespace must
match `networkPolicy.metricsNamespaceSelector` or the NetworkPolicy blocks the scrapes. All three are off by default.

**Without the Operator**: add the rule files to `rule_files`, a scrape job per role as in
`deploy/observability/prometheus/prometheus.yml`, and import the dashboards from
`deploy/observability/grafana/dashboards/*.json` (each asks for a Prometheus data source).

**Check it works.** Prometheus → Status → Targets shows every node `UP` in job `trellis-node` (a `401` means the token
differs); Alerts lists the `Trellis*` rules as inactive; the "Trellis: overview" dashboard's "Per node" row has one line per
node. `TrellisNodeTargetMissing` fires when the `trellis-node` job disappears altogether, so a broken scrape setup does not
go unnoticed.

**What is covered** (every alert has a section in [RUNBOOKS.md](RUNBOOKS.md)):

| Signal | Alerts | Dashboard |
| --- | --- | --- |
| Availability | `TrellisNodeDown`, `TrellisNodeTargetMissing`, `TrellisNodeRestarting`, `TrellisNotReady`, `TrellisNoReadyPrimary`, `TrellisReadyFlapping`, `TrellisTLSProbeFailing` | overview, node |
| Errors | `TrellisErrorRateHigh` (5xx ratio), `TrellisSyncWriteErrors` (failed uploads), SLO availability burn | overview "Per node", SLOs |
| Latency | `TrellisHttpLatencyP95High`, `TrellisSyncLatencyP99High`, SLO latency burn (p99 < 300 ms) | node, SLOs |
| Saturation | `TrellisEventLoopLag`, `TrellisMemoryNearLimit`, `TrellisHeapNearLimit`, `TrellisSseStreamsNearLimit`, `TrellisDiskUsageHigh` / `Critical`, `TrellisQuotaNearLimit` | node |
| Sync and security | `TrellisAuthFailureSpike`, `TrellisLockoutSpike`, `TrellisAdminSignInFailures`, `TrellisRateLimitingHigh`, `TrellisAuditChainBroken` | node, overview |
| HA | `TrellisFailoverOccurred`, `TrellisStandbyLagHigh`, `TrellisPeerUnreachable`, `TrellisFenced`, `TrellisTwoPrimaries`, `TrellisReplicationAlert` | replication and HA |
| Cluster | `TrellisProxyDown`, `TrellisControlNoLeader`, `TrellisControlLeaseRenewFailures`, `TrellisProxyNodeNotReady`, `TrellisProxyUpstreamErrors`, `TrellisLibraryMoveStuck` | proxy and cluster |
| Outgoing webhooks (the server's only outbox) | `TrellisWebhookBacklog`, `TrellisWebhookDeadLetters`, `TrellisJobFailing` | node |
| Clock and certificates | `TrellisClockSkew` (server clock against Prometheus'), `TrellisClientClockSkew`, `TrellisTLSCertExpiringSoon` | node |
| Operations | `TrellisBackupTooOld`, `TrellisJobFailing`, `TrellisMetricsSeriesDropped` | node |

`node --test deploy/test/monitoring-live.test.js` starts the real server, sends traffic, scrapes `/metrics` and checks
that every metric the rules and dashboards use is exported (cluster-only `trellis_proxy_*`, `trellis_control_*` and
`trellis_node_*` come from the proxy and control processes and are checked against `STATS_SPECS`).

## Logs

The server writes structured JSON lines to stdout (Docker: `docker compose logs`; systemd: the journal). By default it logs
start-up, warnings, errors, 5xx answers and requests slower than 2 seconds; `TRELLIS_SYNC_LOG_REQUESTS=1` logs every request
(method, path, status, duration) and `TRELLIS_SYNC_LOG_LEVEL` (`debug`, `info`, `warn`, `error`, `silent`) sets the level.

Logs never contain tokens or library content:

- request lines drop the query string and replace path secrets (calendar, MCP, broker, e-mail-in, Slack and webhook
  addresses, unlisted published pages) with `<secret>`;
- as a second line of defence the logger scrubs every field before writing it: `Bearer`/`Basic` credentials, credential
  query parameters (`token=`, `key=`, `access_token=`, `password=` …), passwords in URLs, Trellis-issued secrets (`tapi_`,
  `tcap_`, `tdv_`, `tsk_` …) and the exact configured tokens become `<redacted>`;
- `server/test/log-hygiene.test.js` checks both with every request logged.

Still treat logs as sensitive (they contain client IP addresses and task-source host names), rotate them (journald and
Docker's `json-file` driver with `max-size` do), and avoid `debug` level in production: it adds IMAP protocol traces
(passwords are redacted, message headers are not). `_audit.log` in the data directory rotates itself
(`TRELLIS_SYNC_AUDIT_MAX_BYTES`, `TRELLIS_SYNC_AUDIT_KEEP`).

## Rate limits

All limits are in memory per process and reset on restart. A limited request gets `429` with `Retry-After`.

| Limit | Default | Variable |
| --- | --- | --- |
| API requests per client IP (IPv6: per /64) | 600 per minute | `TRELLIS_SYNC_RATE_MAX`, `TRELLIS_SYNC_RATE_WINDOW_MS` |
| Requests per token (all its devices together) | 1200 per window | `TRELLIS_SYNC_TOKEN_RATE_MAX` |
| Failed authentications per IP (bad token, unknown secret address) | 30 per window, then every request from that IP is refused for the window | `TRELLIS_SYNC_AUTH_FAILURE_MAX` |
| Device pairing requests per IP / wrong pairing codes per library | 10 / 10 per window | `TRELLIS_SYNC_PAIR_RATE_MAX`, `TRELLIS_SYNC_PAIR_CLAIM_FAIL_MAX` |
| Failed space joins per IP / per space | 10 / 50 | `TRELLIS_SYNC_JOIN_FAILURE_MAX`, `TRELLIS_SYNC_JOIN_FAILURE_SPACE_MAX` |
| Link previews per token | 60 per minute | `TRELLIS_SYNC_PREVIEW_RATE_MAX` |
| Document conversions per token | 10 per minute | `TRELLIS_SYNC_CONVERT_RATE_MAX` |
| Published pages: views per IP; form answers per IP per form | 300 per minute; 5 per 10 minutes | `TRELLIS_SYNC_PUBLISH_VIEW_MAX`, `TRELLIS_SYNC_FORM_POST_MAX` |
| Live channel messages per member | 20 per second (co-editing 30) | `TRELLIS_SYNC_LIVE_RATE`, `TRELLIS_SYNC_LIVE_OP_RATE` |

The web app's static files are not rate limited. Behind a proxy, limits only work per client with
`TRELLIS_SYNC_TRUST_PROXY` set correctly; without it every client shares the proxy's address. Add limits at the proxy too
if the server is exposed to the internet (for example Caddy's `rate_limit` module or nginx `limit_req`).

## Hosted service: status page and abuse controls

Two optional parts for running Trellis as a service for other people. Both are off by default and independent of any
account system; turning them on changes nothing else. Code: `server/src/edge*.js`.

### Status page

`TRELLIS_SYNC_STATUS_PAGE=1` serves, without authentication:

| Path (default `TRELLIS_SYNC_STATUS_PATH=/status`) | What |
| --- | --- |
| `GET /status` | HTML: no script, no external assets, light and dark, readable without colour (states are written out) |
| `GET /status.json` | The same as JSON (`Access-Control-Allow-Origin: *`) |
| `GET /status/feed.atom` | Incidents and maintenance as an Atom feed |

Answers are cacheable (`Cache-Control: public, max-age=30`; the feed 300 s), so a CDN in front can absorb traffic during an
incident. The page shows an overall state and the components **Sync API** (this server answers `/ready`), **Web app** (only
when the server serves it), **Push notifications** and **Integrations** (the background jobs: degraded after 3 failed runs
in a row, partial outage after 10), **E-mail delivery** (only with SMTP or GOV.UK Notify configured), and on a cluster node
each node's ready state by node id (probed at `/ready`; never an address). It never shows versions, addresses, tenants or
library counts.

Uptime over 24 hours, 7 days and 90 days comes from one sample per component per minute, kept bounded in
`DATA_DIR/_status-samples.json` (1440 minutes plus 90 days of hourly sums per component; written every 5 minutes and at
shutdown). Minutes when the server was not running count as down; maintenance minutes are left out. Each server samples
itself, so behind a load balancer point the page's hostname at the primary (a standby reports its own Sync API as down).
For an outside view, keep an external uptime check as well; the page is the place to explain incidents, not the only alarm.

Incidents and scheduled maintenance are posted by an administrator (a full admin session, as on `/admin`; bearer sessions
work for scripts; every change is audited `status.incident-*`):

```sh
A="Authorization: Bearer tads_…"   # POST /admin/api/login with {"bearer": true}, then the second factor
curl -sX POST https://sync.example.org/admin/api/status/incidents -H "$A" -H 'Content-Type: application/json' \
  -d '{"title":"Sync is slow","impact":"minor","components":["api"],"message":"We are looking into it."}'
curl -sX POST https://sync.example.org/admin/api/status/incidents/<id>/updates -H "$A" -H 'Content-Type: application/json' \
  -d '{"status":"resolved","message":"Fixed: a full disk on the database host."}'
curl -sX POST https://sync.example.org/admin/api/status/incidents -H "$A" -H 'Content-Type: application/json' \
  -d '{"kind":"maintenance","title":"Upgrade","status":"scheduled","startsAt":"2027-01-10T06:00:00Z","endsAt":"2027-01-10T06:30:00Z","components":["api"]}'
```

Incident statuses: `investigating`, `identified`, `monitoring`, `resolved`; impact `minor` / `major` / `critical` sets the
affected components to degraded / partial outage / major outage (or give `{"api": "major_outage"}`). Maintenance is
`scheduled` (shown as running between `startsAt` and `endsAt`), `in_progress` or `completed`. `PATCH` and `DELETE
/admin/api/status/incidents/<id>` edit and remove; `GET /admin/api/status/incidents` lists. Text is shown as plain text.

### Abuse controls

`TRELLIS_SYNC_ABUSE=1` gives the server a shared abuse check that the sign-up, sign-in, password-reset and invite code of a
hosted deployment calls, and also publishing a page (`POST /v1/publish`) and creating a webhook (a new outgoing hook in
`PATCH /v1/hooks`, `POST /v1/hooks/incoming`), per client address and library, without a proof of work; a refusal answers
`429` (or `403` while banned) with `Retry-After` (`app.edge.abuse.check(kind, {ip, email, ns, pow})` → allow / delay / deny with a reason, and
`report(kind, {…, outcome})` afterwards). It provides:

- **Sliding-window limits** per client address (IPv6 by its /64) and per network (IPv4 /24, IPv6 /56), and per subject
  (the e-mail address, or the library for invites, publishing and webhooks). Defaults per address / network: sign-up 5 / 20
  an hour, sign-in 20 / 100 per 10 minutes, reset 5 / 20 an hour, invites 30 / 100, publishing 30 / 100, webhook creation
  20 / 60 an hour, abuse reports 5 / 20 an hour; change them with `TRELLIS_SYNC_ABUSE_LIMITS`. After three failed sign-ins
  for one address the next attempt waits 2 s, doubling up to 60 s.
- **Temporary bans**: 20 refusals, 30 failed attempts or 4 reported abuses from one address within an hour ban it for
  `TRELLIS_SYNC_ABUSE_BAN_MINUTES` (60). Administrators list, add and lift bans: `GET /admin/api/abuse/bans`, `POST` with
  `{"key": "ip:203.0.113.7", "minutes": 120, "reason": "…"}` (keys `ip:`, `net:`, `email:`, `domain:`, `ns:`), `DELETE
  /admin/api/abuse/bans/<key>`. Bans survive a restart (`DATA_DIR/_abuse-bans.json`); everything else is memory only.
- **E-mail domains** for sign-ups and invites: a built-in disposable list plus your own file
  (`TRELLIS_SYNC_ABUSE_DISPOSABLE_FILE`, for example a copy of a community-maintained list, updated by your own cron job),
  a deny list and an allow list (`TRELLIS_SYNC_ABUSE_EMAIL_DENY` / `_ALLOW`). Nothing is looked up online.
- **Proof of work instead of a CAPTCHA** (`TRELLIS_SYNC_ABUSE_POW=load` or `always`): the client fetches a signed challenge
  (`GET /v1/abuse/challenge?kind=signup`), spends a moment of CPU on it in the browser (SubtleCrypto; the app's lazily
  loaded `js/security/pow-solve.js`) and sends the answer in `X-Trellis-Pow`. No third party sees your users. Difficulty
  starts at `TRELLIS_SYNC_ABUSE_POW_BITS` (16: a fraction of a second to a couple of seconds on a phone) and rises when many
  challenges are issued. It slows bulk sign-ups; it does not stop a determined attacker with CPU to spare, so keep the
  limits and bans on.
- **Metrics** on the metrics listener: `trellis_abuse_checks_total{kind,action}`, `trellis_abuse_denied_total{reason}`,
  `trellis_abuse_bans`, `trellis_abuse_bans_total`, `trellis_abuse_pow_total{result}`. A rising `rate_net` or `banned`
  count is the sign of a wave; `GET /admin/api/abuse/stats` shows the same numbers.

**Cluster:** set `TRELLIS_SYNC_ABUSE=1` and the same `TRELLIS_SYNC_ABUSE_*` values on the control node as on the nodes.
The nodes then ask the control node (`POST /cluster/abuse`, with the node token) and its abuse controls decide for all of
them: limits, sign-in pauses, bans (kept in the control node's data directory and administered on its admin page, which
the proxy serves at `/admin`) and spent proof-of-work answers hold cluster-wide. Challenges are signed with a key derived
from the node token, so the control node and every node accept them. **Fail safe:** when the control node does not answer
within 2 s (no leader, down) or its abuse controls are off, each node decides with its own memory (per-node budgets, as on
one server) and logs `abuse controls: the control node did not decide` at most once a minute (the node's abuse stats
count them as `fallbacks`). After a failed call a node skips the control node for `TRELLIS_CLUSTER_CONTROL_BREAKER_MS`
(default 5000) and decides at once, then lets one call through as a probe (a circuit breaker), so a sign-in does not wait
the 2 s time-out up to three times while the control node is down. Counts live in the leader's memory and are snapshotted
to `_shared-limits.json` every `TRELLIS_CONTROL_LIMITS_SNAPSHOT_MS` (default 5000; with a Kubernetes Lease the followers
receive it with the mirror): a new leader starts from the last snapshot (bans have their own file). The hosted accounts' own limits (sign-up, sign-in, reset, step-up, invitations, mail per
address) are counted on the control node the same way (`POST /cluster/counters`), with the same fallback.

### Abuse reports on published pages

With the abuse controls (or `TRELLIS_SYNC_ABUSE_REPORTS=1` alone) every published page (`/p/<slug>`) links to a small
report form (`/p/<slug>/report`: plain HTML, no script, rate-limited, a honeypot field). Reports are kept for you in
`DATA_DIR/_abuse-reports.json` (at most 2000; 20 open per page) with the reason, details, an optional contact address and
the reporter's coarse network (/24 or /48). Review them with `GET /admin/api/abuse/reports?status=open` and act with `POST
/admin/api/abuse/reports/<id>` `{"action": "dismiss"}` or `{"action": "unpublish"}` (the page's link stops working at
once; the owner sees it gone from their list). Every step is audited (`abuse.report-*`). Answer reports promptly: in many
jurisdictions a host that is told about illegal content must act on it.

## Hardening checklist

- [ ] Served only over HTTPS through a reverse proxy; the plain port is bound to `127.0.0.1` or a private network.
- [ ] `TRELLIS_SYNC_TRUST_PROXY` set only when the proxy is the sole peer; `TRELLIS_SYNC_PUBLIC_URL` uses `https://`.
- [ ] HSTS sent (the Caddy and nginx examples do; or `TRELLIS_SYNC_HSTS=1`).
- [ ] One long random token per person (32 random bytes), stored as a file (`_TOKENS_FILE`) or hashes (`_TOKEN_HASHES`),
      never committed; `TRELLIS_SYNC_ALLOW_INSECURE_DEV` unset.
- [ ] `trellis setup-key rotate` run after the devices are set up, so the configured token is retired.
- [ ] A server administrator enrolled at `/admin` with an authenticator app (the start-up warning `admin_not_enrolled` is
      gone), recovery codes stored offline; the setup key is then bootstrap-only. With an identity provider:
      `TRELLIS_SYNC_OIDC_*` set, `TRELLIS_SYNC_OIDC_ALLOWED` listing only you, `TRELLIS_SYNC_OIDC_TRUST_MFA` only if the
      provider enforces MFA.
- [ ] Two passkeys or security keys per administrator, then phishing-resistant MFA required (Account tab switch or
      `TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT=1`).
- [ ] `TRELLIS_SYNC_ADMIN_ALLOW_HTTP` unset (admin sign-in only over https or on localhost).
- [ ] Runs as an unprivileged user (Docker image: UID 1000 with a read-only root and no capabilities, [Docker hardening](#docker-hardening); systemd: a dedicated `trellis` user with the sandboxing above).
- [ ] Metrics, if on, behind a token on a private address (`TRELLIS_METRICS_TOKEN_FILE`), never published to the internet; the image deployed by digest after `cosign verify` ([Verify the image](#verify-the-image)).
- [ ] Data directory `0700`, owned by the service user, on an encrypted disk; backups encrypted, off-site and test-restored;
      `_imap.key` (the key that seals integration credentials) treated as secret as the data itself.
- [ ] MCP clients use named secrets in the `Authorization` header (`POST /v1/mcp-keys`, read only unless more is needed,
      with an expiry); the legacy `/mcp/<secret>` address revoked (`DELETE /v1/mcp-url`) once no client needs it; the
      `mcp.call` audit records reviewed now and then.
- [ ] `TRELLIS_SYNC_CORS_ORIGINS` lists exact origins only.
- [ ] Budgets set on shared servers: `TRELLIS_SYNC_STORAGE_QUOTA_BYTES`, `TRELLIS_SYNC_MAX_DATA_BYTES`, `TRELLIS_SYNC_MAX_DEVICES`.
- [ ] Features you don't use turned off (link previews, calendar fetching, publishing, WebDAV relay, shared spaces,
      signalling, document conversion); outgoing allow-lists (`*_ALLOW_HOSTS`) empty unless you need a LAN host.
- [ ] Hosting for other people: abuse controls on (`TRELLIS_SYNC_ABUSE=1`), a disposable-domain file kept current, the
      `trellis_abuse_*` metrics watched, abuse reports reviewed; a status page (`TRELLIS_SYNC_STATUS_PAGE=1`) for incidents
      ([Hosted service](#hosted-service-status-page-and-abuse-controls)).
- [ ] Shared spaces on only if needed, with `TRELLIS_SYNC_SPACE_CREATORS` limited to the people who may create them.
- [ ] Logs at `info`, rotated, and watched for errors and bursts of `429`; the audit log reviewed now and then on the admin
      page (filter `result: fail`), `trellis-sync-server audit verify` run from cron, and a copy of `_audit.head` (or the
      whole log) kept off the server so a rewrite of the log is noticed.
- [ ] Health check monitored; disk-space alert on the data volume.
- [ ] Deployed from a release tag with verified checksums; updates applied promptly ([SECURITY.md](../SECURITY.md) says
      which versions get fixes); Dependabot alerts on the base image followed.
- [ ] The host itself patched, SSH key-only, firewall allowing only 80/443 (and SSH).

## Environment variable reference

Generated from the server's sources by `node scripts/env-reference.js` (CI-checked by `node scripts/build-web.test.js`);
defaults and purposes come from the [server README table](../server/README.md#environment-variables), which explains each
in full.

<!-- env-reference:start (generated by node scripts/env-reference.js; do not edit by hand) -->

### Sync server (341 variables)

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOSTNAME` | set by the system | The default control replica id. |
| `KUBERNETES_SERVICE_HOST` | set by Kubernetes | The in-cluster API address the Lease lock uses. |
| `KUBERNETES_SERVICE_PORT` | set by Kubernetes | The in-cluster API address the Lease lock uses. |
| `PORT` | `8787` | Listen address. |
| `TRELLIS_AMQP_URL` | (none) | RabbitMQ address for `amqp` / `hybrid` (or `TRELLIS_AMQP_URL_FILE`): `amqps://user:pass@host:5671/vhost`; plain `amqp://` only to a loopback address or with `TRELLIS_BUS_ALLOW_PLAINTEXT=1`. |
| `TRELLIS_AMQP_URL_FILE` | none | A file holding `TRELLIS_AMQP_URL` (for a secret mount); takes precedence over it. |
| `TRELLIS_BUS` | `memory` | The [message bus](../docs/OPERATIONS.md#message-bus): `memory` (in-process, no broker; the default), `amqp` (RabbitMQ), `kafka`, or `hybrid` (jobs and broadcasts on RabbitMQ, log events on Kafka). |
| `TRELLIS_BUS_ALLOW_PLAINTEXT` | off | `1` allows plain TCP to a broker that is not on a loopback address (a lab only). |
| `TRELLIS_BUS_CA_FILE` | (none) | PEM with the CA of the broker's TLS certificate (RabbitMQ and Kafka). |
| `TRELLIS_BUS_CONCURRENCY` | 4 | Messages one subscription handles at once (the prefetch). |
| `TRELLIS_BUS_DEDUP_SIZE` | 10000 | Message ids each subscription remembers to drop redeliveries. |
| `TRELLIS_BUS_KEY` | (none) | Needed for any broker mode (or `TRELLIS_BUS_KEY_FILE`): 32 to 512 characters, the same on every process. |
| `TRELLIS_BUS_KEY_FILE` | none | A file holding `TRELLIS_BUS_KEY` (for a secret mount); takes precedence over it. |
| `TRELLIS_BUS_KEY_PREVIOUS` | (none) | The key before a rotation (or `_FILE`): still accepted for verifying and opening, never used to send. |
| `TRELLIS_BUS_KEY_PREVIOUS_FILE` | none | A file holding `TRELLIS_BUS_KEY_PREVIOUS`: the key before a rotation, still accepted on received messages, never used to send. |
| `TRELLIS_BUS_MAX_AGE_MS` | 86400000 | A job or broadcast older than this (or more than 5 minutes in the future) is refused as a replay; log events are exempt. |
| `TRELLIS_BUS_MAX_MESSAGE_BYTES` | 262144 | Largest message the bus sends or accepts; larger ones are refused before the signature check. |
| `TRELLIS_BUS_OUTBOX_MAX_BYTES` | 67108864 | Bytes the outbox holds while the broker is away (same behaviour when full). |
| `TRELLIS_BUS_OUTBOX_MAX_ENTRIES` | 50000 | Messages the outbox (`DATA_DIR/_bus-outbox.log`) holds while the broker is away; when full, requests that queue a job get 503 and events are dropped. |
| `TRELLIS_BUS_RETRY_ATTEMPTS` | 5 | Attempts of a failing handler before the message is dead-lettered (RabbitMQ: the broker's `<queue>.dlq`; Kafka: `<topic>.dlq`; broadcasts are dropped). |
| `TRELLIS_BUS_RETRY_BASE_MS` | 1000 | First retry delay of a failing handler; doubles each time, with ±20 % jitter. |
| `TRELLIS_BUS_RETRY_MAX_MS` | 60000 | Longest retry delay of a failing handler. |
| `TRELLIS_CLUSTER_ALLOW_HTTP` | off | `1` accepts the node token over plain http from any address (default: TLS, or a loopback / private address). |
| `TRELLIS_CLUSTER_CA_FILE` | (none) | PEM with the CA of https node, proxy and control addresses inside the cluster. |
| `TRELLIS_CLUSTER_CONTROL_BREAKER_MS` | 5000 | After a failed control-node call (shared limits, abuse checks), a node decides locally this long without asking, then lets one call through as a probe (`0` = no circuit breaker). |
| `TRELLIS_CLUSTER_CONTROL_URL` | `http://127.0.0.1:8788` | The control node the `trellis-sync-server cluster …` commands talk to. |
| `TRELLIS_CLUSTER_GRACE_MS` | 86400000 | How long a node keeps the read-only old copy of a library that moved away before deleting it. |
| `TRELLIS_CLUSTER_MAP_POLL_MS` | 5000 | A node's retry delay for the control node's map long poll. |
| `TRELLIS_CLUSTER_PAUSE_MS` | 5000 | A move's write pause on the source: a request waits at most this long, then gets 503 + Retry-After: 1. |
| `TRELLIS_CONTROL_ADVERTISE_URL` | `http://127.0.0.1:<port>` | The address other control replicas reach this one at (the follower mirror). |
| `TRELLIS_CONTROL_COPY_TIMEOUT_MS` | 3600000 | How long a move's first copy may take before the move is aborted. |
| `TRELLIS_CONTROL_DATA_DIR` | `./control-data` | The control node's folder: map.json, map.log, moves.json, administrators, its audit log, the file lock. |
| `TRELLIS_CONTROL_HEALTH_MS` | 2000 | How often the control node checks the nodes' /ready. |
| `TRELLIS_CONTROL_HOST` | `0.0.0.0` | The control node's listen address. |
| `TRELLIS_CONTROL_ID` | the host name | This replica's id in the lock (a random suffix is added). |
| `TRELLIS_CONTROL_LEASE_NAME` | `trellis-control` | The Lease's name with `k8s-lease`. |
| `TRELLIS_CONTROL_LIMITS_SNAPSHOT_MS` | 5000 | How often the control leader writes the shared limit counts and abuse windows to `_shared-limits.json`, so a new leader starts from them (`0` = never). |
| `TRELLIS_CONTROL_LOCK` | `file` | Leadership lock: `file` (one folder) or `k8s-lease` (a Kubernetes Lease through the service account). |
| `TRELLIS_CONTROL_LOCK_TTL_MS` | 15000 | The lock's lifetime; renewed every third of it. |
| `TRELLIS_CONTROL_MOVE_GAP_MS` | 2000 | Pause between two moves (moves run one at a time). |
| `TRELLIS_CONTROL_PORT` | 8788 | The control node's port (`trellis-sync-server control` also takes `PORT`). |
| `TRELLIS_CONTROL_REBALANCE_MIN_MS` | 60000 | At most one `cluster rebalance` per this period. |
| `TRELLIS_HEALTHCHECK_PATH` | `/ready` | What the image's health check (`src/healthcheck.js`) asks on 127.0.0.1: 200 is healthy, and so is a standby's `503 standby`. |
| `TRELLIS_HEALTHCHECK_PORT` | `PORT` | What the image's health check (`src/healthcheck.js`) asks on 127.0.0.1: 200 is healthy, and so is a standby's `503 standby`. |
| `TRELLIS_IMAP_ALLOW_PORTS` | none | Extra IMAP ports (comma-separated) besides the standard 993 / 143. |
| `TRELLIS_IMAP_ALLOW_PRIVATE` | off | `1` lets IMAP folder capture reach a mail server on a private network. |
| `TRELLIS_IMAP_CA_FILE` | none | PEM file with your own CA for a private mail server (added to the system roots). |
| `TRELLIS_K8S_API` | the in-cluster API and service account files | Overrides of the Kubernetes API address and the mounted service account files (tests). |
| `TRELLIS_K8S_CA_FILE` | the in-cluster API and service account files | Overrides of the Kubernetes API address and the mounted service account files (tests). |
| `TRELLIS_K8S_NAMESPACE_FILE` | the in-cluster API and service account files | Overrides of the Kubernetes API address and the mounted service account files (tests). |
| `TRELLIS_K8S_TOKEN_FILE` | the in-cluster API and service account files | Overrides of the Kubernetes API address and the mounted service account files (tests). |
| `TRELLIS_KAFKA_BROKERS` | (none) | Kafka bootstrap brokers for `kafka` / `hybrid`, `host:port` comma-separated. |
| `TRELLIS_KAFKA_CLIENT_ID` | `trellis-sync` | The client id this process gives Kafka. |
| `TRELLIS_KAFKA_SASL_MECHANISM` | (none) | `plain`, `scram-sha-256` or `scram-sha-512`, with `TRELLIS_KAFKA_SASL_USERNAME` and `TRELLIS_KAFKA_SASL_PASSWORD` (or `_FILE`). |
| `TRELLIS_KAFKA_SASL_PASSWORD` | (none) | Kafka SASL password (or `TRELLIS_KAFKA_SASL_PASSWORD_FILE`); masked in logs. |
| `TRELLIS_KAFKA_SASL_PASSWORD_FILE` | none | A file holding `TRELLIS_KAFKA_SASL_PASSWORD` (for a secret mount); takes precedence over it. |
| `TRELLIS_KAFKA_SASL_USERNAME` | (none) | Kafka SASL user name. |
| `TRELLIS_KAFKA_TLS` | TLS unless every broker is loopback | `1` / `0`: TLS to the Kafka brokers. |
| `TRELLIS_METRICS` | off | `1` starts a Prometheus metrics listener (`GET /metrics`, text format 0.0.4) on its own address, never on the API port. |
| `TRELLIS_METRICS_ADDR` | `127.0.0.1:9464` | Address of the metrics listener (`host:port`). |
| `TRELLIS_METRICS_AUDIT_VERIFY_MS` | 900000 | How often the metrics module verifies the audit log's hash chain (`trellis_audit_chain_ok`). |
| `TRELLIS_METRICS_TOKEN` | (none) | Bearer token Prometheus must send (at least 16 characters); compared in constant time. |
| `TRELLIS_METRICS_TOKEN_FILE` | (none) | File holding the metrics token (a Docker / Kubernetes secret). |
| `TRELLIS_NODE_CONTROL_URL` | (none) | A node's control node address (map changes, placements, the move protocol's map checks). |
| `TRELLIS_NODE_ID` | (none: not in a cluster) | Runs this server as a node of a cluster (docs/OPERATIONS.md "Cluster"): its id in the node map (a-z, 0-9, -). |
| `TRELLIS_OTLP_TRACES_AUTH_FILE` | (none) | File whose content is sent as the `Authorization` header to the trace endpoint. |
| `TRELLIS_OTLP_TRACES_SAMPLE` | 0.1 | Share of requests traced (0 to 1). |
| `TRELLIS_OTLP_TRACES_URL` | (none: tracing off) | OTLP/HTTP JSON endpoint for request traces (e.g. `http://otel-collector:4318/v1/traces`); http or https, no credentials in the URL. |
| `TRELLIS_PROXY_AUTH_FAIL_MAX` | 50 | Failed sign-ins per client address per window at the proxy, then 429. |
| `TRELLIS_PROXY_CONTROL_URL` | (none) | The control node address(es) for the proxy, comma-separated (the one whose /ready answers 200 leads). |
| `TRELLIS_PROXY_HEALTH_MS` | 2000 | How often the proxy checks each node's and standby's /ready. |
| `TRELLIS_PROXY_HOST` | `0.0.0.0` | The proxy's listen address (port: `PORT`, default 8787). |
| `TRELLIS_PROXY_INDEX` | `follow` | `lookup`: the proxy follows no secret index and caches what its lookups answer (less memory). |
| `TRELLIS_PROXY_LIMIT_WINDOW_MS` | 900000 | The window of the two proxy limits above. |
| `TRELLIS_PROXY_MAP` | (none) | The routing proxy's node map: a JSON file's path, or `control` (fetched from the control node). |
| `TRELLIS_PROXY_MAP_POLL_MS` | 2000 | The proxy's retry delay for the control node's map long poll. |
| `TRELLIS_PROXY_MAX_BODY` | 67108864 | Largest request body the proxy forwards (413 past it). |
| `TRELLIS_PROXY_MAX_SOCKETS` | 1024 | Keep-alive connections per node from one proxy. |
| `TRELLIS_PROXY_NODE_TOKEN` | (none) | The shared secret of proxies, nodes and the control node, 32 to 512 characters; sent as X-Trellis-Node-Token or Bearer, only over TLS or from a private address. |
| `TRELLIS_PROXY_TRUSTED_HOPS` | 0 | How many proxies in front of the routing proxy append to X-Forwarded-For (0: the socket address is the client). |
| `TRELLIS_PROXY_UNKNOWN_MAX` | 30 | Tokens no node knows, per client address per window, then 429. |
| `TRELLIS_PROXY_UPSTREAM_IDS` | off | `1` (with `TRELLIS_PROXY_TRUSTED_HOPS`): the proxy in front sets its own `X-Request-Id` and trace context; the routing proxy passes the id to the node as `X-Trellis-Upstream-Id` (logged as `upstream_rid`) and the `traceparent` / `tracestate` on. |
| `TRELLIS_PROXY_UPSTREAM_TIMEOUT_MS` | 60000 | Time a node has to answer through the proxy (event streams are exempt once open). |
| `TRELLIS_PROXY_WITH_CONTROL` | off | `1` runs the control node inside the proxy process (port `TRELLIS_CONTROL_PORT`, loopback). |
| `TRELLIS_SHUTDOWN_GRACE_MS` | 20000 | On SIGTERM the proxy and the control node finish requests and moves in flight within this time, then exit 0. |
| `TRELLIS_SYNC_ABUSE` | off | `1` turns on the abuse controls for a hosted service: sliding-window limits per client address and network (IPv4 /24, IPv6 /56) for sign-up, sign-in, password reset, invites, publishing, webhook creation and abuse reports; temporary bans (kept in `DATA_DIR/_abuse-bans.json`, admin API `/admin/api/abuse/bans`); e-mail domain rules. |
| `TRELLIS_SYNC_ABUSE_BAN_MINUTES` | 60 | Length of an automatic ban (20 refusals, 30 reported failures or 4 reported abuses from one address in an hour); at most 43200. |
| `TRELLIS_SYNC_ABUSE_DISPOSABLE_FILE` | none | A file of disposable e-mail domains (one per line, `#` comments, at most 200000 lines) refused for sign-ups and invites, in addition to the small built-in list. |
| `TRELLIS_SYNC_ABUSE_EMAIL_ALLOW` | none | E-mail domains (subdomains included) sign-ups and invites must use / may not use. |
| `TRELLIS_SYNC_ABUSE_EMAIL_DENY` | none | E-mail domains (subdomains included) sign-ups and invites must use / may not use. |
| `TRELLIS_SYNC_ABUSE_LIMITS` | built-in | Overrides as `kind:address/network/seconds`, comma-separated (for example `signup:3/10/3600,signin:30/150/600`); kinds `signup`, `signin`, `reset`, `invite`, `publish`, `webhook`, `report`. |
| `TRELLIS_SYNC_ABUSE_POW` | off | Proof-of-work challenges instead of a third-party CAPTCHA (`GET /v1/abuse/challenge?kind=`): `load` asks only from an address half-way to its limit or while more than 30 challenges a minute are issued, `always` on every such check; the base difficulty in leading zero bits (8 to 24, rising by up to 6 under load); which kinds may ask. |
| `TRELLIS_SYNC_ABUSE_POW_BITS` | 16 | Proof-of-work challenges instead of a third-party CAPTCHA (`GET /v1/abuse/challenge?kind=`): `load` asks only from an address half-way to its limit or while more than 30 challenges a minute are issued, `always` on every such check; the base difficulty in leading zero bits (8 to 24, rising by up to 6 under load); which kinds may ask. |
| `TRELLIS_SYNC_ABUSE_POW_KINDS` | `signup,reset` | Proof-of-work challenges instead of a third-party CAPTCHA (`GET /v1/abuse/challenge?kind=`): `load` asks only from an address half-way to its limit or while more than 30 challenges a minute are issued, `always` on every such check; the base difficulty in leading zero bits (8 to 24, rising by up to 6 under load); which kinds may ask. |
| `TRELLIS_SYNC_ABUSE_REPORTS` | on with `TRELLIS_SYNC_ABUSE` | `1` adds "Report abuse" to published pages (`/p/<slug>/report`, a plain form, rate-limited); reports wait for the operator at `/admin/api/abuse/reports`, who can dismiss them or unpublish the page. |
| `TRELLIS_SYNC_ADMIN_ALLOW_HTTP` | off | `1` allows administrator sign-in at `/admin` over plain http to a host that is not loopback (a trusted network without TLS). |
| `TRELLIS_SYNC_ADMIN_ISSUER` | `Trellis sync` | The name authenticator apps show for this server's TOTP entry (also the WebAuthn relying-party name for passkeys). |
| `TRELLIS_SYNC_ADMIN_ORIGIN` | the public URL's origin (without a public URL: only a loopback address's own, for development; else passkeys are off) | Page origins accepted for passkey ceremonies, comma-separated (e.g. `https://sync.example.org`). |
| `TRELLIS_SYNC_ADMIN_PASSKEY_UV` | `required` | `preferred` also accepts security keys without a PIN or biometrics (user verification missing is recorded); default `required`. |
| `TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT` | off | `1`: administrators must use a passkey or security key: TOTP is refused once they have one, and without one TOTP only opens passkey enrolment. |
| `TRELLIS_SYNC_ADMIN_RP_ID` | the host name of `TRELLIS_SYNC_PUBLIC_URL` (never the request's Host) | The WebAuthn RP id of administrator passkeys: a domain name, never an IP address (open `/admin` by name, or `localhost`). |
| `TRELLIS_SYNC_ALLOWED_HOSTS` | none | Without `TRELLIS_SYNC_PUBLIC_URL`: further host names (comma-separated; `*.example.com` covers subdomains) a request's Host may name for generated links, e.g. a LAN name such as `nas.lan`. |
| `TRELLIS_SYNC_ALLOW_HTTP` | off | `1` accepts authenticated requests over plain http from public addresses. |
| `TRELLIS_SYNC_ALLOW_INSECURE_DEV` | off | Allows starting with no tokens, using a fixed dev token. |
| `TRELLIS_SYNC_API_CORS_ORIGINS` | none | Browser origins allowed to call `/api/v1`, comma-separated, exact matches (`*` is ignored). |
| `TRELLIS_SYNC_API_RATE_MAX` | `600` | Public API requests per token per rate window (`0` = only the general per-token limit). |
| `TRELLIS_SYNC_AUDIT_HEAD_TOKEN` | none | Where the audit log's newest hash is sent at start and every hour the log grew: `POST {v: 1, seq, h, at}`, with the token as a bearer token. |
| `TRELLIS_SYNC_AUDIT_HEAD_URL` | none | Where the audit log's newest hash is sent at start and every hour the log grew: `POST {v: 1, seq, h, at}`, with the token as a bearer token. |
| `TRELLIS_SYNC_AUDIT_KEEP` | 5 | `DATA_DIR/_audit.log` is rotated past this size (`_audit.log.1` … `.N`, the oldest dropped); `KEEP` older files are kept (`0` = none). |
| `TRELLIS_SYNC_AUDIT_MAX_BYTES` | 10 MB | `DATA_DIR/_audit.log` is rotated past this size (`_audit.log.1` … `.N`, the oldest dropped); `KEEP` older files are kept (`0` = none). |
| `TRELLIS_SYNC_AUTH_FAILURE_MAX` | 30 | Failed authentications (bad bearer token or unknown path secret) allowed per IP per window before `429`. |
| `TRELLIS_SYNC_BACKUP_KEY` | none | A public key from `trellis-sync-server backup-key new`: `backup` then writes sealed backups, which this server cannot open again. |
| `TRELLIS_SYNC_BILLING` | off | `stripe` turns on [billing](../server/README.md#billing) (needs `TRELLIS_SYNC_SAAS=1`): plans, Stripe Checkout and Customer Portal, signed webhooks at `/billing/stripe/webhook`. |
| `TRELLIS_SYNC_BILLING_AUTOMATIC_TAX` | off | `1` turns on Stripe Tax: Checkout calculates tax (`automatic_tax`) and collects the billing address and tax ids; existing subscriptions are switched to automatic tax once. |
| `TRELLIS_SYNC_BILLING_GRACE_DAYS` | 7 | Days after a failed payment before the plan falls to free (0–90). |
| `TRELLIS_SYNC_BILLING_PLANS` | none (required with billing) | Path of the plans file: `{"plans": {"<id>": {name, for: account \\| org, prices: {month, year}, limits: {storageQuotaBytes, maxDataBytes, maxDevices, spacesMax, spaceMaxMembers, orgsMax, seats}, description}}}`. |
| `TRELLIS_SYNC_BILLING_RETURN_URL` | `TRELLIS_SYNC_PUBLIC_URL` + `/` | Where Checkout and the portal send people back (`#trellis-billing=done` / `=cancel` is appended for Checkout); a listed https app origin (`TRELLIS_SYNC_SAAS_APP_ORIGINS`) the request came from wins. |
| `TRELLIS_SYNC_BILLING_STRIPE_API` | `https://api.stripe.com` | Stripe API base; plain `http://` only to a loopback address (tests' fake). |
| `TRELLIS_SYNC_BILLING_WEBHOOK_TOLERANCE` | 300 | Seconds a webhook's signed timestamp may differ from the server's clock (30–3600). |
| `TRELLIS_SYNC_BLOB_QUOTA_BYTES` | none | Older name of `TRELLIS_SYNC_STORAGE_QUOTA_BYTES`, used only when that is unset. |
| `TRELLIS_SYNC_BROKER_PSK` | none | Same value as OmniProject's `BROKER_PSK`. |
| `TRELLIS_SYNC_BROKER_REQUIRE_SIG` | off | Reject unsigned broker calls (OmniProject's `BROKER_REQUIRE_SIG` counterpart). |
| `TRELLIS_SYNC_CHAT_RATE` | 30 | Chat operations / mention notices (each recipient counts) per member token per minute in a shared space (`429 collab_rate` beyond; "Collaboration in shared spaces" below). |
| `TRELLIS_SYNC_CONVERT_CONCURRENCY` | 2 | soffice runs at once, and requests that may wait for one (`503` with `Retry-After` past that). |
| `TRELLIS_SYNC_CONVERT_MAX_BYTES` | 20 MB | Largest ODF upload (`413` past it) and largest converted file the server returns. |
| `TRELLIS_SYNC_CONVERT_MAX_OUTPUT_BYTES` | 100 MB | Largest ODF upload (`413` past it) and largest converted file the server returns. |
| `TRELLIS_SYNC_CONVERT_QUEUE` | 8 | soffice runs at once, and requests that may wait for one (`503` with `Retry-After` past that). |
| `TRELLIS_SYNC_CONVERT_RATE_MAX` | 10 | Conversions per token per window (`429`); `0` = no limit. |
| `TRELLIS_SYNC_CONVERT_RATE_WINDOW_MS` | 60000 | Conversions per token per window (`429`); `0` = no limit. |
| `TRELLIS_SYNC_CONVERT_SANDBOX` | `auto` | The filesystem / network sandbox soffice runs in (see [Document conversion](../server/README.md#document-conversion-libreoffice)): `auto` (bubblewrap, else `unshare`, whichever runs at start-up), `bwrap`, `unshare` or `off`. |
| `TRELLIS_SYNC_CONVERT_SANDBOX_BIND` | (none) | Extra read-only paths soffice may see, separated by `:` (absolute only): a LibreOffice installed outside `/usr` and `/opt/…/program` is added by itself; extra fonts under `/srv/fonts`, say. |
| `TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED` | (off) | `1`: when no sandbox works, conversion stays off (an error at start-up) instead of running soffice unsandboxed with a warning. |
| `TRELLIS_SYNC_CONVERT_TIMEOUT_MS` | 60000 | Wall-clock limit per conversion; past it the soffice process group is killed and the request gets `504`. |
| `TRELLIS_SYNC_CONVERT_TMP` | the OS temp directory | Where each run's private directory (`trellis-convert-*`, mode 0700) is made; removed after every run, stale ones at start-up. |
| `TRELLIS_SYNC_CORS_ORIGINS` | none | Exact browser origins allowed by CORS, e.g. the PWA origin, `capacitor://localhost`, `tauri://localhost`. |
| `TRELLIS_SYNC_DATA_DIR` | `./data` (`/data` in Docker) | Storage root. |
| `TRELLIS_SYNC_DECOY` | on | The server keeps `_admin-token.txt` in its data directory. |
| `TRELLIS_SYNC_DELTA` | on | `off` (or `0`) answers `POST /v1/delta` with `404`, as an older server does: devices use the snapshot exchange. |
| `TRELLIS_SYNC_DELTA_GC` | on | `off` stops collecting item and block tombstones by version vectors (only the 90-day / 100-per-field bounds apply). |
| `TRELLIS_SYNC_DELTA_MAX_BODY` | 8 MB | Largest `POST /v1/delta` request (`413` past it). |
| `TRELLIS_SYNC_DELTA_MAX_BYTES` | 8 MB | The same bound in bytes of the log's entries. |
| `TRELLIS_SYNC_DELTA_MAX_ENTRIES` | 5000 | Entries the delta log of one sync space keeps (`delta.json`); past it the oldest go, and a device whose version vector needs one of them falls back to the snapshot exchange (`fallback: "truncated"`). |
| `TRELLIS_SYNC_DELTA_MAX_KEYS` | 1000 | Node keys one sync space's log keeps: each delta device sends a secret of its own, bound to its node id on first use, so no other token or device can push, acknowledge or claim as it (red team R6-01). |
| `TRELLIS_SYNC_DELTA_MAX_LOG_NODES` | 1000 | Distinct nodes with entries or floors in one log. |
| `TRELLIS_SYNC_DELTA_MAX_NODES` | 200 | Known delta nodes (devices) one sync space's log keeps. |
| `TRELLIS_SYNC_DELTA_MAX_NODE_BYTES` | 256 KB | The same bound on the bytes the known nodes take in `delta.json` (each keeps the vector it acknowledged, trimmed to the nodes the log holds). |
| `TRELLIS_SYNC_DELTA_MAX_RESPONSE` | 4 MB | Entries per answer; past it the answer says `more: true` and the device asks again. |
| `TRELLIS_SYNC_DELTA_STALE_DAYS` | 90 | A delta device that has not synced for this many days is dropped from the known nodes, so it no longer holds back the collection of item and block tombstones every known device has seen; when it comes back it gets `fallback: "stale"` and takes the snapshot exchange. |
| `TRELLIS_SYNC_EVENTS_MAX` | 1000 | Open event streams (`GET /v1/events`, live updates) per server process; past it 503. |
| `TRELLIS_SYNC_FORM_POST_FORM_MAX` | 100 | Form answers per IP per form per 10 minutes / per form per hour. |
| `TRELLIS_SYNC_FORM_POST_MAX` | 5 | Form answers per IP per form per 10 minutes / per form per hour. |
| `TRELLIS_SYNC_GOOGLE_API_URL` | Google's | Overrides of Google's authorization and API addresses (tests use local fakes). |
| `TRELLIS_SYNC_GOOGLE_AUTH_URL` | Google's | Overrides of Google's authorization and API addresses (tests use local fakes). |
| `TRELLIS_SYNC_GOOGLE_CLIENT_ID` | (none) | A Google OAuth *Web application* client for the web page's Google Calendar and Google Tasks two-way sync. |
| `TRELLIS_SYNC_GOOGLE_CLIENT_SECRET` | (none) | A Google OAuth *Web application* client for the web page's Google Calendar and Google Tasks two-way sync. |
| `TRELLIS_SYNC_GOOGLE_GMAIL_SCOPE` | `metadata` | `readonly`: the Google Workspace connection asks for `gmail.readonly` instead of `gmail.metadata` (both restricted scopes). |
| `TRELLIS_SYNC_GOOGLE_HOSTED_DOMAIN` | (none) | Only Google accounts of this Workspace domain may connect Google Workspace (userinfo `hd`). |
| `TRELLIS_SYNC_GOOGLE_TOKEN_URL` | Google's token endpoint | Override of Google's OAuth token URL (tests use a local fake). |
| `TRELLIS_SYNC_HOOK_ALLOW_HOSTS` | (none) | Host names or addresses that outgoing webhooks, the Slack digest and Web Push endpoints may use even when private or plain `http://` (a receiver on your LAN). |
| `TRELLIS_SYNC_HOOK_DISABLE_AFTER` | `3` | Outgoing webhooks are turned off after this many deliveries in a row gave up (`0` = never). |
| `TRELLIS_SYNC_HOST` | `0.0.0.0` | Listen address. |
| `TRELLIS_SYNC_HSTS` | off | Always send `Strict-Transport-Security: max-age=63072000` (two years; it is sent anyway on TLS connections, behind a trusted proxy that reports https, and when `TRELLIS_SYNC_PUBLIC_URL` is `https://…`). |
| `TRELLIS_SYNC_HSTS_PRELOAD` | off | `1` adds `includeSubDomains; preload` to HSTS. |
| `TRELLIS_SYNC_ICS_FETCH` | on | `off` turns off `GET /v1/fetch-ics` (calendar feeds fetched for the web app). |
| `TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS` | (none) | Comma-separated host names or addresses that `/v1/fetch-ics` may reach even though they are private (a calendar on your LAN). |
| `TRELLIS_SYNC_ICS_FETCH_MAX_BYTES` | 5 MB | Size and time limit for one calendar fetch. |
| `TRELLIS_SYNC_ICS_FETCH_TIMEOUT_MS` | 10000 | Size and time limit for one calendar fetch. |
| `TRELLIS_SYNC_INTEGRATIONS_TICK_MS` | 60000 | How often the scheduler checks reminders, digests and scheduled source syncs (`0` turns the scheduler off). |
| `TRELLIS_SYNC_INVITE_DEFAULT_TTL` | 172800 | The longest lifetime of a space invite, and the lifetime when none is asked for (seconds: 7 days / 48 hours). |
| `TRELLIS_SYNC_INVITE_MAX_TTL` | 604800 | The longest lifetime of a space invite, and the lifetime when none is asked for (seconds: 7 days / 48 hours). |
| `TRELLIS_SYNC_JOIN_FAILURE_MAX` | 10 | Failed `POST /v1/join` attempts per client IP / per space in each `TRELLIS_SYNC_RATE_WINDOW_MS`; past either every join from there (even with a valid secret) is `429`. |
| `TRELLIS_SYNC_JOIN_FAILURE_SPACE_MAX` | 50 | Failed `POST /v1/join` attempts per client IP / per space in each `TRELLIS_SYNC_RATE_WINDOW_MS`; past either every join from there (even with a valid secret) is `429`. |
| `TRELLIS_SYNC_LEGACY_TOKEN_DAYS` | 0 (no limit) | Days that tokens tied to no device and made before this version first started (API, capture, calendar, MCP, broker, e-mail-in, hook and connection tokens, linked space memberships) keep working; counted from that first start (`DATA_DIR/_untied-tokens.json`). |
| `TRELLIS_SYNC_LIBRARY_CACHE_MB` | 256 | Memory (MB) for the libraries kept in memory after a write, so the next small write serialises and diffs only the records it changes (data.json is still written whole). |
| `TRELLIS_SYNC_LIBREOFFICE` | (off) | Turns on `POST /v1/convert` (see [Document conversion](../server/README.md#document-conversion-libreoffice)): the absolute path of a `soffice` binary, or `auto` to look for one on `PATH` and in the usual install places. |
| `TRELLIS_SYNC_LINK_PREVIEW` | on | `off` turns off `GET /v1/link-preview` (title, description and image for the app's link cards; same SSRF rules and allow list as `/v1/fetch-ics`). |
| `TRELLIS_SYNC_LIVE` | on with spaces | The [live channel](../server/README.md#live-channel-of-shared-spaces) of shared spaces (`/v1/live`: presence, cursors, "changed" nudges). |
| `TRELLIS_SYNC_LIVE_MAX_SUBS` | 200 | Open live streams per server process (`503` beyond); live messages per second per member token (a burst of twice that; `429 live_rate` beyond). |
| `TRELLIS_SYNC_LIVE_MAX_SUBS_TENANT` | a quarter of `TRELLIS_SYNC_LIVE_MAX_SUBS`, at least 64 | Open live streams of the spaces one library (server token or account) created (`503 live_tenant_streams` beyond), so one tenant cannot take every stream of a shared server. |
| `TRELLIS_SYNC_LIVE_OP_RATE` | 30 | Live co-editing messages (`op`, `sync`; step S7) per second per member token, a budget of their own next to `TRELLIS_SYNC_LIVE_RATE` (a burst of twice that; `429 live_rate` beyond). |
| `TRELLIS_SYNC_LIVE_RATE` | 20 | Open live streams per server process (`503` beyond); live messages per second per member token (a burst of twice that; `429 live_rate` beyond). |
| `TRELLIS_SYNC_LOG_LEVEL` | `info` | Structured JSON logs. |
| `TRELLIS_SYNC_LOG_REQUESTS` | off | Structured JSON logs. |
| `TRELLIS_SYNC_MAX_ATTACHMENT_BYTES` | 50 MB | Largest attachment upload. |
| `TRELLIS_SYNC_MAX_BODY` | 50 MB | Largest `PUT /v1/data` request. |
| `TRELLIS_SYNC_MAX_DATA_BYTES` | 100 MB | Size budget per namespace for the synced library (`data.json`), checked on every write (snapshot uploads, encrypted envelopes and all server-side changes). |
| `TRELLIS_SYNC_MAX_DEVICES` | 100 | Devices per library ([Devices](../server/README.md#devices); `409` beyond). |
| `TRELLIS_SYNC_MAX_ITEMS` | 50000 | Largest number of tasks, projects or pages per uploaded snapshot, and the ceiling for the merged library: an upload whose merge would pass it, and records created on the server (REST, capture, e-mail in, webhooks, CalDAV, MCP), get `507`. |
| `TRELLIS_SYNC_MAX_JSON_BODY` | 2 MB | Largest REST, capture or token request. |
| `TRELLIS_SYNC_MAX_MCP_BODY` | 4 MB | Largest MCP connector or broker request. |
| `TRELLIS_SYNC_MAX_MERGE_ITEMS` | 300000 | Per-item merge work one snapshot upload may need: the items and text lines of nested fields merged item by item (checklists, tags, notes, page bodies …), counted in the records both the stored and the uploaded copy hold. |
| `TRELLIS_SYNC_MODELS_DIR` | `DATA_DIR/models` | Folder of speech models served at `/v1/models` to this server's own users (put whisper.cpp `ggml-tiny*.bin` / `ggml-base*.bin` files, or a `manifest.json`, there). |
| `TRELLIS_SYNC_MS_AUTHORITY` | Microsoft's | Overrides of the Microsoft login and Graph addresses (tests use local fakes). |
| `TRELLIS_SYNC_MS_CLIENT_ID` | (none) | An Entra ID app registration (Web) for the Microsoft 365 connection the server holds (Outlook calendar, OneDrive / SharePoint links, To Do push); off until both are set. |
| `TRELLIS_SYNC_MS_CLIENT_SECRET` | (none) | An Entra ID app registration (Web) for the Microsoft 365 connection the server holds (Outlook calendar, OneDrive / SharePoint links, To Do push); off until both are set. |
| `TRELLIS_SYNC_MS_GRAPH_URL` | Microsoft's | Overrides of the Microsoft login and Graph addresses (tests use local fakes). |
| `TRELLIS_SYNC_MS_TENANT` | `organizations` | The tenant segment of the Microsoft sign-in: your tenant id for a single-tenant app, `organizations` for a multitenant one. |
| `TRELLIS_SYNC_MS_TENANTS` | (none) | Tenant ids allowed to connect Microsoft 365, comma-separated (checked against the sign-in's `tid`); empty: any tenant the app registration accepts. |
| `TRELLIS_SYNC_MULTIPART_MAX_PARTS` | 1000 | Parts one `multipart/form-data` body (capture, e-mail in) or MIME message (e-mail in) may hold; past it `413 {error, code: "multipart_parts", limit}`. |
| `TRELLIS_SYNC_NEXTCLOUD` | on | `0` turns off the Nextcloud / CalDAV accounts, chat notices (Talk, Matrix) and suite checklist routes. |
| `TRELLIS_SYNC_NOTIFY_ALLOW_HOSTS` | none | Notify hosts the server may reach although private (a fake or proxy on your network). |
| `TRELLIS_SYNC_NOTIFY_API_KEY` | none | The GOV.UK Notify API key itself, when a file is not practical. |
| `TRELLIS_SYNC_NOTIFY_API_KEY_FILE` | none | File holding a GOV.UK Notify API key; reminders, digests and text messages then go through Notify. |
| `TRELLIS_SYNC_NOTIFY_BASE_URL` | `https://api.notifications.service.gov.uk` | The Notify API address (for a local fake in tests). |
| `TRELLIS_SYNC_NOTIFY_DIGEST_EMAIL_TEMPLATE_ID` | the e-mail template | A separate Notify template for the daily digest e-mail. |
| `TRELLIS_SYNC_NOTIFY_DIGEST_SMS_TEMPLATE_ID` | the SMS template | A separate Notify template for the SMS digest. |
| `TRELLIS_SYNC_NOTIFY_EMAIL_TEMPLATE_ID` | none | Notify e-mail template (placeholders `((subject))` and `((body))`); set, e-mail goes through Notify instead of SMTP. |
| `TRELLIS_SYNC_NOTIFY_RATE` | 60 | Chat operations / mention notices (each recipient counts) per member token per minute in a shared space (`429 collab_rate` beyond; "Collaboration in shared spaces" below). |
| `TRELLIS_SYNC_NOTIFY_SMS_TEMPLATE_ID` | none | Notify text message template (placeholder `((body))`); turns on SMS reminders and digests. |
| `TRELLIS_SYNC_OIDC_ALLOWED` | none | Subjects (`sub`) or verified e-mail addresses allowed to administer, comma-separated. |
| `TRELLIS_SYNC_OIDC_ALLOW_HOSTS` | none | Identity provider or broker hosts the server may reach although they are on a private network (a Keycloak inside your network). |
| `TRELLIS_SYNC_OIDC_CLAIMS` | none | A JSON claims request (OpenID Connect Core 5.5), sent as the `claims` parameter; at most 2000 characters. |
| `TRELLIS_SYNC_OIDC_CLIENT_AUTH` | from the preset, else `client_secret_post` | How the server authenticates to the provider's token endpoint: `client_secret_post`, `client_secret_basic`, `private_key_jwt` or `none`. |
| `TRELLIS_SYNC_OIDC_CLIENT_ID` | none | The client id registered with the identity provider (required with the issuer). |
| `TRELLIS_SYNC_OIDC_CLIENT_SECRET` | none | The client secret, sent as `client_secret_post`; leave unset for a public client (PKCE protects the code either way). |
| `TRELLIS_SYNC_OIDC_HOSTED_DOMAIN` | (none) | Admin sign-in with Google: sent as `hd` and required in the ID token's `hd` claim. |
| `TRELLIS_SYNC_OIDC_ISSUER` | none | Single sign-on for administrators: the identity provider's issuer URL (https; discovery at `<issuer>/.well-known/openid-configuration`). |
| `TRELLIS_SYNC_OIDC_KEY_ID` | the key's RFC 7638 thumbprint | The `kid` of the signing key. |
| `TRELLIS_SYNC_OIDC_LOA_MAP` | none | Extra `acr value=level` pairs, comma-separated (for a broker's own values). |
| `TRELLIS_SYNC_OIDC_MIN_LOA` | none | The lowest eIDAS level of assurance accepted: `low`, `substantial` or `high`. |
| `TRELLIS_SYNC_OIDC_PRESET` | none | Fills in what an identity provider expects for administrator sign-in, unless the matching variable is set. |
| `TRELLIS_SYNC_OIDC_PRIVATE_KEY` | none | The same key as PEM text, when a file is not practical. |
| `TRELLIS_SYNC_OIDC_PRIVATE_KEY_FILE` | none | PEM file with the RSA or EC P-256 private key for `private_key_jwt` (its public half is published at `/admin/oidc/jwks.json`). |
| `TRELLIS_SYNC_OIDC_REDIRECT_URL` | `<public URL>/admin/oidc/callback` | The redirect URL registered with the provider. |
| `TRELLIS_SYNC_OIDC_REQUIRE_ACR` | none | Accepted `acr` values, comma-separated; also sent to the provider as `acr_values`. |
| `TRELLIS_SYNC_OIDC_REQUIRE_AMR` | none | Authentication methods (`amr`, RFC 8176) the ID token must include one of, comma-separated (e.g. `hwk,swk,phr,phrh`). |
| `TRELLIS_SYNC_OIDC_SCOPES` | `openid email profile` | The scopes asked for. |
| `TRELLIS_SYNC_OIDC_TENANTS` | (none) | Admin sign-in with a multitenant Entra issuer: the tenant ids whose ID tokens are accepted, comma-separated. |
| `TRELLIS_SYNC_OIDC_TRUST_MFA` | off | `1`: a single sign-on counts as both factors (your provider enforces MFA). |
| `TRELLIS_SYNC_OIDC_UI_LOCALES` | none | Sent to the provider as `ui_locales` (e.g. `cy` for Welsh). |
| `TRELLIS_SYNC_OIDC_USERINFO` | on with a preset | `1` reads the provider's userinfo endpoint after sign-in (e-mail address, name); `0` does not. |
| `TRELLIS_SYNC_OIDC_VTR` | `Cl.Cm` with a One Login preset | GOV.UK One Login vectors of trust, comma-separated; the ID token's `vot` must be one of them. |
| `TRELLIS_SYNC_OUTGOING_HOSTS` | (any public host) | The only hosts this server may contact for a library, separated by commas: `api.github.com`, `*.googleapis.com`. |
| `TRELLIS_SYNC_PAIR_CLAIM_FAIL_MAX` | 10 | New pairing requests per client IP, and wrong pairing codes per library, in each `TRELLIS_SYNC_RATE_WINDOW_MS` (`429` beyond; reaching the wrong-code limit locks the library's pairing, see `TRELLIS_SYNC_PAIR_LOCK_STEPS`; wrong codes also count toward `TRELLIS_SYNC_AUTH_FAILURE_MAX`); how long a pairing request lives (10 minutes). |
| `TRELLIS_SYNC_PAIR_CLAIM_MAX` | 20 | Claims (right or wrong codes) per library in each rate window; claimed pairing requests in progress per library; claims per library per hour. |
| `TRELLIS_SYNC_PAIR_LIBRARY_HOURLY` | 20 | Claims (right or wrong codes) per library in each rate window; claimed pairing requests in progress per library; claims per library per hour. |
| `TRELLIS_SYNC_PAIR_LIMITER_KEYS` | 10000 | How long (seconds) the library's pairing stays locked after the wrong-code limit, escalating with each lock (the last step repeats; back to the first after a day without a lock; the library's devices get a "Several wrong pairing codes were entered" notice); keys kept per pairing limiter (the oldest go past it). |
| `TRELLIS_SYNC_PAIR_LOCK_STEPS` | 60,300,900,3600 | How long (seconds) the library's pairing stays locked after the wrong-code limit, escalating with each lock (the last step repeats; back to the first after a day without a lock; the library's devices get a "Several wrong pairing codes were entered" notice); keys kept per pairing limiter (the oldest go past it). |
| `TRELLIS_SYNC_PAIR_MAX_PENDING` | 500 | "Add me again" pairing requests (with `prev`) per client IP per hour; open pairing requests per client IP; open pairing requests on the whole server (`503` with `Retry-After` past it). |
| `TRELLIS_SYNC_PAIR_PENDING_PER_IP` | 5 | "Add me again" pairing requests (with `prev`) per client IP per hour; open pairing requests per client IP; open pairing requests on the whole server (`503` with `Retry-After` past it). |
| `TRELLIS_SYNC_PAIR_PENDING_PER_LIBRARY` | 3 | Claims (right or wrong codes) per library in each rate window; claimed pairing requests in progress per library; claims per library per hour. |
| `TRELLIS_SYNC_PAIR_POLL_MAX` | 30 | Status reads (one every 2 s) and protocol steps per pairing request and side per minute; wrong `X-Pair-Secret` values that cancel a request. |
| `TRELLIS_SYNC_PAIR_RATE_MAX` | 10 | New pairing requests per client IP, and wrong pairing codes per library, in each `TRELLIS_SYNC_RATE_WINDOW_MS` (`429` beyond; reaching the wrong-code limit locks the library's pairing, see `TRELLIS_SYNC_PAIR_LOCK_STEPS`; wrong codes also count toward `TRELLIS_SYNC_AUTH_FAILURE_MAX`); how long a pairing request lives (10 minutes). |
| `TRELLIS_SYNC_PAIR_READD_MAX` | 5 | "Add me again" pairing requests (with `prev`) per client IP per hour; open pairing requests per client IP; open pairing requests on the whole server (`503` with `Retry-After` past it). |
| `TRELLIS_SYNC_PAIR_SECRET_FAIL_MAX` | 5 | Status reads (one every 2 s) and protocol steps per pairing request and side per minute; wrong `X-Pair-Secret` values that cancel a request. |
| `TRELLIS_SYNC_PAIR_STEP_MAX` | 10 | Status reads (one every 2 s) and protocol steps per pairing request and side per minute; wrong `X-Pair-Secret` values that cancel a request. |
| `TRELLIS_SYNC_PAIR_TTL_MS` | 600000 | New pairing requests per client IP, and wrong pairing codes per library, in each `TRELLIS_SYNC_RATE_WINDOW_MS` (`429` beyond; reaching the wrong-code limit locks the library's pairing, see `TRELLIS_SYNC_PAIR_LOCK_STEPS`; wrong codes also count toward `TRELLIS_SYNC_AUTH_FAILURE_MAX`); how long a pairing request lives (10 minutes). |
| `TRELLIS_SYNC_PEER` | (none) | The other server of the pair. |
| `TRELLIS_SYNC_PEER_CHECK_MS` | 15000 | How often a primary asks its peer's `/v1/health`. |
| `TRELLIS_SYNC_PORT` | 8787 | Alias of `PORT`. |
| `TRELLIS_SYNC_PREVIEW_RATE_MAX` | 60 | Link previews per token per minute (`0` = no limit). |
| `TRELLIS_SYNC_PRIMARY_URL` | (none) | On a standby: the public URL of the primary, named in its `503 standby` answers so clients and operators know where to go. |
| `TRELLIS_SYNC_PROOF_WINDOW_S` | 120 | How far a proof's time may be from the server's, in seconds (30–900). |
| `TRELLIS_SYNC_PUBLIC_API` | off | `1` turns on the public, versioned API at `/api/v1` with personal access tokens. |
| `TRELLIS_SYNC_PUBLIC_URL` | derived from the request | Base for generated calendar, MCP and broker URLs, e.g. `https://sync.example.com`. |
| `TRELLIS_SYNC_PUBLISH` | on | `off` turns off publishing to the web (`/v1/publish`, `/p/<slug>`). |
| `TRELLIS_SYNC_PUBLISH_MAX_BYTES` | 6 MB | Largest published copy (a page with its inlined images, a view, a form). |
| `TRELLIS_SYNC_PUBLISH_MIN_FILL_MS` | 2500 | A public form answer sent sooner than this after the form was served is refused (anti-spam time trap). |
| `TRELLIS_SYNC_PUBLISH_VIEW_MAX` | 300 | Public page views per client IP per minute. |
| `TRELLIS_SYNC_RATE_MAX` | 600 | Request limit per IP for the API routes (`/v1`, `/dav`, `/mcp`, `/broker`, `/calendar`, `/push`, `/hooks`; `0` disables it). |
| `TRELLIS_SYNC_RATE_WINDOW_MS` | 60000 | Request limit per IP for the API routes (`/v1`, `/dav`, `/mcp`, `/broker`, `/calendar`, `/push`, `/hooks`; `0` disables it). |
| `TRELLIS_SYNC_READY_TIMEOUT_MS` | 2000 | Time the `/ready` probe write may take before the answer is `503 disk`. |
| `TRELLIS_SYNC_READ_BUDGET_MB` | 100 | A secret that reads more than this in an hour, or ten times its busiest hour of the last 30 days if that is more, is paused until the owner resumes it (`0`: never). |
| `TRELLIS_SYNC_READ_NOTICE_MB` | 10 | A secret that reads more than this in an hour, and more than five times its busiest hour of the last 30 days, gives the library's devices a notice (`0` turns that notice off). |
| `TRELLIS_SYNC_RELAY_MAX_BATCHES` | 2000 | Sealed batches the encrypted relay of an end-to-end encrypted sync space keeps. |
| `TRELLIS_SYNC_RELAY_MAX_BYTES` | 32 MB | The same bound in bytes. |
| `TRELLIS_SYNC_REPLICA_ALLOW_HTTP` | off | `1` allows the replication API and `TRELLIS_SYNC_REPLICA_FROM` / `TRELLIS_SYNC_PEER` over plain http to a host that is not loopback (a private network without TLS). |
| `TRELLIS_SYNC_REPLICA_FROM` | (none) | On a standby: the primary's base URL (`https://…`; plain http only to loopback or with `TRELLIS_SYNC_REPLICA_ALLOW_HTTP`). |
| `TRELLIS_SYNC_REPLICA_RECONCILE_MS` | 1800000 | How often a standby compares its whole copy with the primary's manifest (`0` = only at start). |
| `TRELLIS_SYNC_REPLICA_RING` | 10000 | Changes the primary keeps in memory for standbys; a standby further behind does a full resync. |
| `TRELLIS_SYNC_REPLICA_SCAN_MS` | 60000 | How often the primary scans the data directory for changes no writer reported (`0` = never). |
| `TRELLIS_SYNC_REPLICA_TOKEN` | (none: replication off) | The shared secret of the replication API (`/v1/replica/*`), at least 32 characters, the same on the primary and the standby. |
| `TRELLIS_SYNC_REQUIRE_PROOF` | `enrolled` | Device proofs (docs/SECURITY-MODEL.md "5h"). |
| `TRELLIS_SYNC_ROLE` | `primary` | `standby` runs this process as a warm standby of `TRELLIS_SYNC_REPLICA_FROM`: it copies the primary's data directory, answers clients `503 standby` and runs no background jobs ([Warm standby](../server/README.md#warm-standby)). |
| `TRELLIS_SYNC_SAAS` | off | `1` turns on [hosted accounts](../server/README.md#hosted-accounts): self sign-up with e-mail and passphrase, cookie sessions, organisations, the GDPR export and account deletion (`/account/api`). |
| `TRELLIS_SYNC_SAAS_ALLOW_HTTP` | off | `1` lets the account routes answer over plain HTTP on a non-loopback address (only behind a TLS proxy that does not set `X-Forwarded-Proto`; never on the open internet). |
| `TRELLIS_SYNC_SAAS_APP_ORIGINS` | none | Exact origins (comma-separated) of the app served elsewhere or in a native shell, e.g. `https://app.example.com,capacitor://localhost`, that may use the account screen against this server: CORS without credentials and bearer sessions (docs/saas.md). |
| `TRELLIS_SYNC_SAAS_DELETE_GRACE_DAYS` | 7 | Days between an account deletion request and the hard delete (cancel possible until then). |
| `TRELLIS_SYNC_SAAS_INVITE_MAX` | 50 | Organisation invitations per account per day. |
| `TRELLIS_SYNC_SAAS_NAME` | `Trellis` | The service name in account e-mails and the app's account screen. |
| `TRELLIS_SYNC_SAAS_ORGS_MAX` | 5 | Organisations an account may own; seats per organisation on the free plan (members plus open invitations; `0` = unlimited). |
| `TRELLIS_SYNC_SAAS_ORG_SEATS` | 0 | Organisations an account may own; seats per organisation on the free plan (members plus open invitations; `0` = unlimited). |
| `TRELLIS_SYNC_SAAS_ORIGIN` | its origin | WebAuthn relying-party id and the allowed origins (comma-separated) of passkey sign-in. |
| `TRELLIS_SYNC_SAAS_PASSKEY_UV` | `required` | `preferred` accepts passkeys without user verification (PIN or biometrics). |
| `TRELLIS_SYNC_SAAS_RESET_MAX` | 5 | Passphrase reset requests per client IP per hour; `0` turns the limit off. |
| `TRELLIS_SYNC_SAAS_RP_ID` | host of `TRELLIS_SYNC_PUBLIC_URL` | WebAuthn relying-party id and the allowed origins (comma-separated) of passkey sign-in. |
| `TRELLIS_SYNC_SAAS_SECRET` | `DATA_DIR/_saas.key` | Key (at least 32 characters) that signs account links, session CSRF values and passkey challenges. |
| `TRELLIS_SYNC_SAAS_SIGNIN_MAX` | 20 | Sign-in attempts per client IP per 15 minutes (each address also 10 per 15 minutes); `0` turns the limit off. |
| `TRELLIS_SYNC_SAAS_SIGNUP` | on | `0` closes self sign-up (existing accounts keep working; invitations to organisations still need an account). |
| `TRELLIS_SYNC_SAAS_SIGNUP_MAX` | 5 | Sign-ups per client IP per hour; `0` turns the limit off. |
| `TRELLIS_SYNC_SEAL_KEY_FILE` | `DATA_DIR/_imap.key` | The key that seals stored integration credentials, in a file outside the data directory (32 bytes, 64 hex digits or base64; made there when it is missing). |
| `TRELLIS_SYNC_SECRETS_JOURNAL_MIN` | 5000 | From this many secrets on, secret changes are appended to `_secrets.journal` instead of rewriting `_secrets.json`. |
| `TRELLIS_SYNC_SECURITY_CONTACT` | the project's advisory form | Contact named in `/.well-known/security.txt` (`https:` or `mailto:` only; any other value stops the server at start). |
| `TRELLIS_SYNC_SERVER_KEY_FILE` | `DATA_DIR/_server-key.json` | The server's identity key (made on first start, mode 0600). |
| `TRELLIS_SYNC_SIGNAL` | off | The [signalling relay](../server/README.md#signalling-relay-for-direct-sync) of direct sync between devices (`/v1/signal`). |
| `TRELLIS_SYNC_SIGNAL_ONLY` | off | The [signalling relay](../server/README.md#signalling-relay-for-direct-sync) of direct sync between devices (`/v1/signal`). |
| `TRELLIS_SYNC_SIGNAL_RATE` | 30 | The [signalling relay](../server/README.md#signalling-relay-for-direct-sync) of direct sync between devices (`/v1/signal`). |
| `TRELLIS_SYNC_SIG_V1` | off for a new data directory, on for an existing one | Signed answers in the older v1 form for clients that do not ask for v2 (`X-Trellis-Sig-Version: 2`). |
| `TRELLIS_SYNC_SMTP_FROM` | the user name, else `Trellis <trellis@localhost>` | Sender, e.g. `Trellis <trellis@example.com>`. |
| `TRELLIS_SYNC_SMTP_HOST` | none | SMTP server for e-mail reminders and digests. |
| `TRELLIS_SYNC_SMTP_PASS` | none | AUTH PLAIN or AUTH LOGIN credentials. |
| `TRELLIS_SYNC_SMTP_PORT` | 587 (465 with `_SECURE`) | SMTP server for e-mail reminders and digests. |
| `TRELLIS_SYNC_SMTP_SECURE` | off | Implicit TLS (port 465). |
| `TRELLIS_SYNC_SMTP_STARTTLS` | `auto` | `auto` upgrades when the server offers STARTTLS, `require` insists, `off` never upgrades. |
| `TRELLIS_SYNC_SMTP_TLS_REJECT_UNAUTHORIZED` | on | `0` accepts self-signed SMTP certificates (local relays only). |
| `TRELLIS_SYNC_SMTP_USER` | none | AUTH PLAIN or AUTH LOGIN credentials. |
| `TRELLIS_SYNC_SOURCE_ALLOW_HOSTS` | (none) | Host names or addresses that task-source base URLs (a self-hosted Jira, GitLab, Gitea, Redmine, OpenProject …) may use even when they are on a private network. |
| `TRELLIS_SYNC_SPACES` | off | `1` turns on [shared spaces](../server/README.md#shared-spaces): `/v1/spaces…`, `POST /v1/join` and member tokens. |
| `TRELLIS_SYNC_SPACES_MAX` | 20 | Spaces one server token may create; members (active and pending) per space. |
| `TRELLIS_SYNC_SPACE_CREATORS` | every server token | Comma-separated sha256 hex digests of the server tokens that may create spaces. |
| `TRELLIS_SYNC_SPACE_MAX_MEMBERS` | 50 | Spaces one server token may create; members (active and pending) per space. |
| `TRELLIS_SYNC_STATUS_PAGE` | off | `1` serves a public status page (HTML without script, JSON, Atom feed of incidents) with component states, uptime over 24 h / 7 d / 90 d and operator-posted incidents and maintenance; see docs/OPERATIONS.md "Hosted service: status page and abuse controls". |
| `TRELLIS_SYNC_STATUS_PATH` | `/status` | Where the status page is served (`<path>`, `<path>.json`, `<path>/feed.atom`): 1 to 3 segments of `a-z 0-9 _ -`, not a path the server already uses (`/v1`, `/admin`, `/p` …). |
| `TRELLIS_SYNC_STATUS_TITLE` | `Service status` | The status page's heading and feed title (at most 80 characters). |
| `TRELLIS_SYNC_STORAGE_QUOTA_BYTES` | 2 GB | Storage budget per namespace over all attachments, capture recordings and large-attachment blobs, reserved before each upload (`507` past it). |
| `TRELLIS_SYNC_TALK_POST_MAX` | 5 | Visitor comments on a published view per IP per view per 10 minutes. |
| `TRELLIS_SYNC_TALK_VIEW_MAX` | 60 | Visitor comments per published view per hour. |
| `TRELLIS_SYNC_TOKENS` | none | Comma-separated bearer tokens, each 20–512 characters of `A-Z a-z 0-9 . _ ~ + / = -`. |
| `TRELLIS_SYNC_TOKENS_FILE` | none | File with tokens, one per line (`#` comments allowed). |
| `TRELLIS_SYNC_TOKEN_DAYS` | 90 | How many days a new API token or MCP secret lasts when its maker does not say (`0`: for good). |
| `TRELLIS_SYNC_TOKEN_HASHES` | none | Comma-separated sha256 hex digests of tokens, accepted like `TRELLIS_SYNC_TOKENS` without the server configuration holding the token itself. |
| `TRELLIS_SYNC_TOKEN_RATE_MAX` | 1200 | Request limit per token (server token, API token or capture token) in the same window, from any address (`0` disables it). |
| `TRELLIS_SYNC_TRUST_PROXY` | off | Trust `X-Forwarded-For`, `-Proto` and `-Host`. |
| `TRELLIS_SYNC_UNSPLASH_KEY` | (none) | An Unsplash **Access Key**. |
| `TRELLIS_SYNC_UPSTREAM_IDS` | off | `1` (with `TRELLIS_SYNC_TRUST_PROXY`): the proxy in front sets its own `X-Request-Id` and trace context, overwriting a client's; its id is logged as `upstream_rid` (16–64 characters of `[A-Za-z0-9_-]` only) and its `traceparent` continued. |
| `TRELLIS_SYNC_VAPID_PRIVATE_KEY` | generated | Web Push key pair (base64url P-256). |
| `TRELLIS_SYNC_VAPID_PUBLIC_KEY` | generated | Web Push key pair (base64url P-256). |
| `TRELLIS_SYNC_VAPID_SUBJECT` | `mailto:trellis@<public host>` | Contact sent to push services in the VAPID token. |
| `TRELLIS_SYNC_VOTE_MAX` | 30 | Visitor votes on a published view per IP per view per 10 minutes. |
| `TRELLIS_SYNC_VOTE_VIEW_MAX` | 300 | Visitor votes per published view per hour, from every address (security review v80) |
| `TRELLIS_SYNC_WEBDAV_ALLOW_HOSTS` | none | WebDAV hosts the relay may reach although private or plain http (a NAS on the LAN). |
| `TRELLIS_SYNC_WEBDAV_PROXY` | on | `0` turns off the web page's WebDAV relay (`/v1/webdav`). |
| `TRELLIS_SYNC_WEB_CSP` | on | `off` serves the web app's pages without their Content-Security-Policy (troubleshooting only; the API's own headers stay). |
| `TRELLIS_SYNC_WEB_DIR` | `./web` (Docker), else `../dist/web-pwa` or `../dist/web` | Static Trellis web build served at `/` (API, CalDAV, calendar, MCP and broker routes keep priority). |
| `TRELLIS_SYNC_WITNESS_LEASE_MS` | 10000 | The write lease's length (1000 to 120000); renewed every third of it, and counted by the holder for 80 % of it from the request's send time. |
| `TRELLIS_SYNC_WITNESS_TOKEN` | (none) | The secret the two servers and the witness share, 32 to 512 characters; required with `TRELLIS_SYNC_WITNESS_URL` and by `trellis-sync-server witness`. |
| `TRELLIS_SYNC_WITNESS_URL` | (none: no arbiter) | The witness (`trellis-sync-server witness`) that grants the pair's write lease; set on both servers. |
| `TRELLIS_WITNESS_DATA_DIR` | `./witness-data` | `trellis-sync-server witness`: the folder of its lease state (`witness.json`: epoch and holder). |
| `TRELLIS_WITNESS_HOST` | `0.0.0.0` | `trellis-sync-server witness`: its listen address. |
| `TRELLIS_WITNESS_PORT` | 8789 | `trellis-sync-server witness`: its port. |
| `UV_THREADPOOL_SIZE` | 16 | Threads for file reads, fsync and crypto (Node default 4, too few for many libraries: docs/CAPACITY.md). |

### `trellis` CLI and local MCP helper (10 variables)

| Variable | Default | Purpose |
| --- | --- | --- |
| `TRELLISRC` | `<config dir>/trellisrc` | The CLI's settings and aliases file. |
| `TRELLIS_CONFIG_DIR` | `$XDG_CONFIG_HOME/trellis`, else `~/.config/trellis` | Where the CLI keeps its login and settings. |
| `TRELLIS_MCP_FILE` | none | A Trellis backup file the local MCP helper serves instead of a server. |
| `TRELLIS_MCP_FOLDER` | none | A sync folder the local MCP helper serves instead of a server. |
| `TRELLIS_MCP_WRITE` | off | `1` lets the local MCP helper change tasks (it is read-only by default). |
| `TRELLIS_PASSPHRASE` | none | Passphrase of an end-to-end encrypted library, for the CLI (else it asks). |
| `TRELLIS_SYNC_TOKEN` | none | Token for the local MCP helper. |
| `TRELLIS_SYNC_URL` | none | Sync server address for the local MCP helper (`trellis-mcp`). |
| `TRELLIS_TOKEN` | from `trellis login` | Token for the `trellis` CLI (not replaced by `trellis setup-key rotate`). |
| `TRELLIS_URL` | from `trellis login` | Sync server address for the `trellis` CLI. |

<!-- env-reference:end -->
