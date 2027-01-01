# Trellis security model

Wave 11 security pass (prefix `w11x`), updated with the red-team findings on commit 41aa02e (CRY-01 to CRY-04, SRV-01, SRV-02).
Reporting a vulnerability: [SECURITY.md](../SECURITY.md).

Trellis is a local-first task and notes app. The app (`app/`) keeps its data on the device and syncs it through a provider the
user picks: the self-hosted Trellis Sync server (`server/`), a WebDAV folder, Google Drive, Dropbox or OneDrive, or a local
folder. The server is optional and small: Node built-ins and a short, named list of npm packages (today `jose`, for compact JWS;
CONTRIBUTING.md "Dependencies of the server"), one namespace per token.

Tests for everything below: `server/test/security-*.test.js` (SEC-Hxx headers and CORS, SEC-Lxx limits and quotas, SEC-Ixx
input, tokens and audit), `server/test/ssrf.test.js`, `app/test/render-safety.test.js` (W11X-Uxx, sync crypto and ZIP caps),
`app/test/render-safety.smoke.js` (W11X-Sxx, XSS, plug-ins, secrets, data safety) `app/test/sync-crypto.test.js` and, for the round-2 crypto fixes, `app/test/redteam-crypto2.test.js` (RC2-Uxx) and
`app/test/redteam-crypto2.smoke.js` (RC2-Sxx); for document conversion (red team round 7), `app/test/odf-sanitiser.test.js` (ODF-S01…S07, including a fuzz of namespace permutations), `server/test/convert.test.js` (CV-S12…S15) and the `office.rs` tests.

## Finding a topic

Sections 1 to 5 describe the design; the later sections were added as each feature or review landed, so one topic can sit
in several places. By topic:

| Topic | Sections |
|---|---|
| Sign-in, tokens, devices and accounts | [Server (`server/`)](#server-server), [§5d](#5d-devices-per-device-credentials-remote-removal-and-pairing-package-j-devices), [§5f](#5f-hosted-accounts-package-p-accounts), [§5g](#5g-billing-and-the-administration-consoles-package-p-billing), [§5h](#5h-server-identity-signed-answers-and-proof-of-possession-transport-hardening), [Wave G, package collab: sealed chat attachments and the recovery phrase as the account](#wave-g-package-collab-sealed-chat-attachments-and-the-recovery-phrase-as-the-account); fixes in [Security audit fixes (December 2026)](#security-audit-fixes-december-2026) ("Server authentication and accounts") |
| Request validation, limits and abuse | [Inbound gate: validation before the execution path](#inbound-gate-validation-before-the-execution-path), [Connect endpoint: outside providers, declared as data](#connect-endpoint-outside-providers-declared-as-data), [Server reliability fixes (December 2026)](#server-reliability-fixes-december-2026), [Package p-edge: public status page, abuse controls, abuse reports](#package-p-edge-public-status-page-abuse-controls-abuse-reports) |
| Outgoing requests and integrations | [Server, MCP and project features (December 2026)](#server-mcp-and-project-features-december-2026) (sealed credentials), [Wave H: Google Tasks two-way sync (package h-gtasks)](#wave-h-google-tasks-two-way-sync-package-h-gtasks), [Round 10 clean-room build, wave D (server and native shells)](#round-10-clean-room-build-wave-d-server-and-native-shells) (IMAP capture), [Wave 13 C: page titles, calendar feeds, Dropbox attachments, offline speech](#wave-13-c-page-titles-calendar-feeds-dropbox-attachments-offline-speech), [Round 10 clean-room wave E: Dropbox revoke on sign-out, sync-move file check, safe links](#round-10-clean-room-wave-e-dropbox-revoke-on-sign-out-sync-move-file-check-safe-links), [Taskwarrior round 4: plug-in attributes, user shortcuts, more issue trackers](#taskwarrior-round-4-plug-in-attributes-user-shortcuts-more-issue-trackers) (issue trackers); fixes in [Security audit fixes (December 2026)](#security-audit-fixes-december-2026) ("Integrations and outgoing requests") |
| Sync encryption, merge and the live channel | [§5](#5-end-to-end-sync-encryption), [§5a](#5a-device-identity-signed-batches-and-the-signed-roster-foundation-for-p2p-sync-and-e2e-spaces), [Live channel hardening (red team round 9)](#live-channel-hardening-red-team-round-9), [Sync, search and dictation features](#sync-search-and-dictation-features); fixes in [Security audit fixes (December 2026)](#security-audit-fixes-december-2026) ("Sync integrity", "Spaces, live and merge") |
| Shared spaces, sharing and roles | [§5b](#5b-end-to-end-encrypted-shared-spaces-step-s8) to [§5b⁗](#5b-spaces-and-people-ws4-g9-g10-g11-g12), [Shared spaces red team (round S11)](#shared-spaces-red-team-round-s11), [Security review of the parity features (round v80)](#security-review-of-the-parity-features-round-v80), [Security review of the deferred-items wave (package e-sec)](#security-review-of-the-deferred-items-wave-package-e-sec) |
| Direct sync between devices | [§5c](#5c-direct-sync-between-devices-steps-p4p7a), [§5d](#5d-devices-per-device-credentials-remote-removal-and-pairing-package-j-devices) |
| The app: untrusted text, CSP, tabs | [App (`app/`)](#app-app), [Client inbound boundary](#client-inbound-boundary), [Page security, storage and AI (December 2026)](#page-security-storage-and-ai-december-2026); fixes in [Security audit fixes (December 2026)](#security-audit-fixes-december-2026) ("App: records and rendering", "Content Security Policy and third-party code") |
| Data on the device and the app lock | [Data safety](#data-safety), [App lock (PIN or passphrase)](#app-lock-pin-or-passphrase), [Places on tags and the Nearby list (G14)](#places-on-tags-and-the-nearby-list-g14) |
| What a break-in can take | [§5j](#5j-assumed-breach-what-a-break-in-can-take) |
| Plug-ins | [§6](#6-plug-in-sandbox), [Taskwarrior waves A and B (red team round 11)](#taskwarrior-waves-a-and-b-red-team-round-11), [Taskwarrior round 3, sliced import, hook limits (red team round 12)](#taskwarrior-round-3-sliced-import-hook-limits-red-team-round-12), [Taskwarrior round 4: plug-in attributes, user shortcuts, more issue trackers](#taskwarrior-round-4-plug-in-attributes-user-shortcuts-more-issue-trackers) |
| AI and the MCP connector | [Server, MCP and project features (December 2026)](#server-mcp-and-project-features-december-2026), [Page security, storage and AI (December 2026)](#page-security-storage-and-ai-december-2026) ("AI session rule") |
| Desktop and mobile shells | [Round 10 clean-room build, wave D (server and native shells)](#round-10-clean-room-build-wave-d-server-and-native-shells), [Round 10 clean-room wave A: installed fonts, rename in the row, copy actions](#round-10-clean-room-wave-a-installed-fonts-rename-in-the-row-copy-actions), [Wave H: the offline speech engine](#wave-h-the-offline-speech-engine); fixes in [Security audit fixes (December 2026)](#security-audit-fixes-december-2026) ("Desktop", "Android") |
| Cluster, standby and operations | [§5e](#5e-cluster-routing-proxy-nodes-and-the-control-node-package-o-scale), [§5i](#5i-the-message-bus-rabbitmq--kafka), [Page security, storage and AI (December 2026)](#page-security-storage-and-ai-december-2026) (operations, cluster, warm standby); fixes in [Security audit fixes (December 2026)](#security-audit-fixes-december-2026) ("HA and deploy") |
| What is still open | [§7](#7-known-residual-risks), [Security review of 25 December 2026](#security-review-of-25-december-2026), and the "Residual" or "Still open" paragraphs at the end of many sections |

## 1. Assets

| Asset | Where it lives | Why it matters |
| --- | --- | --- |
| Tasks, projects, areas | Device storage (localStorage / IndexedDB / Firestore in the artifact); sync snapshots; `DATA_DIR/<ns>/data.json` on the server | The user's plans, people, dates. Confidentiality and integrity. |
| Notes and pages | The same snapshots (`pages`), attachments under `DATA_DIR/<ns>/attachments/` | Free text, often more sensitive than tasks. |
| Sync tokens | Server config (`TRELLIS_SYNC_TOKENS`, or only hashes with `TRELLIS_SYNC_TOKEN_HASHES`); device settings (`w5dServer`, platform secrets) | A server token reads and writes the whole namespace. |
| API, capture and path-secret tokens | `DATA_DIR/_secrets.json` as sha256 only; shown once at creation | Scoped access (read / write / capture, projects, expiry); calendar feed, MCP, broker, e-mail-in and webhook URLs. |
| AI provider keys | Browser: AES-GCM ciphertext in localStorage under a non-extractable IndexedDB device key (`app/js/ai/ai-writer.js`); apps: platform secret store | Billing and the user's AI account. |
| Sync encryption passphrase and keys | Never stored. Derived keys in memory; raw keys in device meta (`syncEncKeys`) only with "Remember on this device" | Everything end-to-end encrypted depends on them. |
| Integration credentials | Server: `DATA_DIR/<ns>/integrations.json`, `w10i.json`, `dav-accounts.json`, `workspace.json`, `chat-notify.json`, `omniproject.json`, `imap.json` (task-source tokens, OAuth tokens, app passwords, webhook signing secrets); file mode 0600, the credential fields sealed with AES-256-GCM under `DATA_DIR/_imap.key` (`src/sealed-secrets.js`). The Slack incoming-webhook URL is not sealed | Access to GitHub, Jira, Microsoft 365, Google, Nextcloud and similar, and the ability to sign webhooks. |
| Server keys | `DATA_DIR/_vapid.json` (Web Push), `DATA_DIR/_w10i.key` (push action URLs), mode 0600 | Forged push actions or notifications. |

## 2. Actors

| Actor | Trusted with | Must not be able to |
| --- | --- | --- |
| **Device owner** | Everything on their device and in their namespace | n/a (the user) |
| **Server token holder** (each configured token = one namespace) | Full read/write of that namespace, token management, integrations | Reach another namespace, the server's files, or other hosts on the server's network (SSRF) |
| **API token holder** (read / write / capture scopes, optional project list, expiry) | What the scopes and projects allow | Manage tokens, secret URLs or integrations; read outside its projects; sync the whole library without read+write |
| **Capture-only token holder** (phone shortcut, `tcap_`) | Adding plain Inbox tasks (and a voice recording) | Read anything; create projects or set tags, contexts, priority or dates (SRV-02); fill the disk (SRV-01) |
| **Shared-space member** (member token `tmem_`, one space, a role read from `space.json` on every request; only with `TRELLIS_SYNC_SPACES=1`) | Within that space: every member receives the live channel and sends presence and cursors on it (S6); viewer reads and pulls; commenter also adds, edits and deletes its own comments (`POST …/comments`); editor writes; admin also manages invites and members below admin and publishes the space's content; owner everything, incl. admins, transfer, delete | Reach another namespace (personal or another space); use capture, tokens, secret addresses, integrations, push, webhooks or outgoing-fetch routes; push as a viewer or commenter; speak for another member's HLC node or write a clock naming it (plain spaces, S4); change settings outside `settingsAllow`, `createdBy`, or another member's comment; push encrypted data into a plain space; send live edit messages below editor, speak as another member on the live channel or reach another space's live streams; keep any access after removal (tokens revoked, role re-checked under the namespace lock); grant admin unless owner |
| **Member of an end-to-end encrypted space** (step S8: a member token plus this device's identity key in the space's signed roster) | As above for its role, but enforced by the other members' devices: its batches and snapshots are taken only while the roster gives its kid editor or above, its comment ops only for its own comments while it is commenter or above, its live ops only as an editor; it holds the space key of each epoch it was a member in | Forge another member's batch, comment or roster change (signatures); add members, raise its own role or rotate without the role the roster requires; read anything written after its removal (no wrap for the new epoch, token revoked); be believed about who wrote a field: **attribution among editors is advisory** (batches carry whole records, so an editor's batch holds other members' edits) |
| **Server of an end-to-end encrypted space** (step S8) | Storing and relaying sealed batches, snapshots, roster ops, key wraps, comment ops and live messages; enforcing roles on its routes | Read records, comments or live messages; add a member or a key (it cannot sign roster ops, the roster is pinned to the genesis named in the invite link, and admins' devices let a link member in only with a proof made with the space key); hand a device a key of its own (wraps are used only if an admin signed them in the roster); replay, reorder, move or withhold batches unnoticed (per-node seq, chain, signed vectors); roll back a snapshot (per-writer counter). It can still: see sizes, timing, who posts, member names and roles, the space's name; withhold everything (availability); keep serving old ciphertext to a removed member it colludes with (old epochs only) |
| **Webhook / e-mail caller** (knows a secret URL) | Adding Inbox tasks through that URL | Anything else; growing the library past the record ceiling |
| **App or page opening a `trellis://` link** (any program on the device, any web page, the hosted app's `?link=`) | Showing a list, task or project; asking to be paired (`trellis://pair`, a dialog the user answers); filling the capture sheet with text (`trellis://share`: the system share sheet, the share target; nothing is added until the user presses Add); once paired, adding tasks with its provider token (create only, rate- and batch-limited, "Ask each time" by default) | Adding anything without a provider token or the URL token; changing, completing or deleting anything without the URL token; getting a token back on a web, script, data or file address; reaching a handler with an unchecked parameter |
| **Other users on a shared server** | Their own namespaces | Read, guess or exhaust another namespace (disk, rate limits) |
| **Malicious plug-in** | The plug-in API it was given (pasted: the documented API; package: its manifest permissions) | Touch the page, its storage, the sign-in or the sync keys; reach the network without the `network` permission (package plug-ins) |
| **Malicious imported file** (backup JSON, Notion / Obsidian / ZIP export, ICS, plug-in ZIP) | Becoming data | Run script, pollute prototypes, exhaust memory (ZIP bombs) |
| **Malicious web page** | Nothing | Read API answers cross-origin, frame the app, run script through rendered content |
| **Hostile network** (an open Wi-Fi, a hostile ISP, a corporate TLS-inspection box or a rogue CA that issues a valid certificate for the server's name) | Nothing, or a position in the path with a certificate the device's TLS accepts | Read or change sync traffic, replay an answer, or reuse a token it sees: TLS first; end-to-end encryption on top for the data, which is the default for every remote sync provider (a server not on this device, WebDAV, Dropbox, OneDrive, Google Drive; section 5, "End-to-end encryption by default"); the server's identity key pinned per server address and checked on every answer (a substituted or altered answer is a hard stop, §5h); a device credential bound to the device's key, so a copy is useless elsewhere (§5h); HSTS and `426` against downgrades to plain http. A person who explicitly confirms "Continue without end-to-end encryption" for a destination keeps the signature and binding checks but not the confidentiality, and the app keeps saying "Not end-to-end encrypted" until encryption is on |
| **Device on the same local network** (step P7a, only while "On this network" is on in the desktop app) | Seeing that a Trellis app listens (address, port, a random name) | Connect or sync without being paired, learn device ids or keys (even if it saw a pairing or sync code), recognise the group's devices (also once removed: the keys follow the epoch), crash the app with a malformed packet, use the native bridge to reach other hosts |
| **Malicious sync server or files provider** (red team CRY) | Storing the user's (encrypted) data | With E2E on: read it, inject or delete records, roll it back, learn which task is tracked, crash the client |

## 3. Trust boundaries

1. **Browser page ↔ the rest of the web.** The app's own origin; CDN scripts (marked, DOMPurify, SortableJS, KaTeX, Mermaid) in
   the artifact build, vendored copies in the PWA / desktop / mobile builds.
2. **Rendered content ↔ the app.** Everything a user, an import, an AI model, a link preview or another device wrote is data and
   is rendered through escaping renderers and the sanitiser.
3. **Plug-in frame ↔ the app.** `<iframe sandbox="allow-scripts">` (no same origin) and a checked postMessage API.
4. **Device ↔ sync provider.** TLS; with sync encryption on, the provider only ever sees authenticated ciphertext. With a
   Trellis Sync server also at the application layer, independent of the TLS certificate (§5h): every answer is signed by
   the server's identity key, which the device pinned on first use (or received from the device that paired it), and every
   request made with a bound device credential carries a proof made with the device's own non-extractable key. A man in the
   middle with a valid certificate can still drop traffic and, before the first contact, present its own key (TOFU), but it
   cannot alter or replay an answer to a device that pinned the real key, nor reuse a credential it saw.
5. **Client ↔ server API.** Bearer tokens per namespace; scopes; per-IP and per-token limits; body limits. Every request is
   validated by the inbound gate before any handler runs (§4, "Inbound gate").
6. **Server ↔ outgoing requests to user-supplied URLs** (webhooks, Slack, Web Push, task sources, calendar feeds, link previews,
   plug-in downloads): `server/src/safe-fetch.js` only.
7. **Server process ↔ disk.** `DATA_DIR` per namespace, path checks, atomic writes, mode 0600/0700.
8. **Routing proxy ↔ nodes ↔ control node** (cluster mode, §5e). The node token; only over TLS or private addresses; headers
   the nodes believe are set by the proxy and stripped from clients; internal paths never forwarded.
9. **Outside input ↔ the client's code paths.** Deep links, native events, messages, push, shares, files, pastes, sync and
   peer data, AI and integration answers, the address's hash: checked by one validator where they arrive ([Client inbound
   boundary](#client-inbound-boundary)).
10. **Server processes ↔ message broker** (only with `TRELLIS_BUS=amqp|kafka|hybrid`, §5i). Every message is an HMAC-signed
    envelope under `TRELLIS_BUS_KEY`; jobs are also sealed (AES-256-GCM). A consumer checks size, signature, topic, age and
    schema before any handler runs. TLS to the broker unless it is on loopback or the operator says otherwise.

## 4. Mitigations

### Server (`server/`)

| Threat | Mitigation | Where |
| --- | --- | --- |
| Clickjacking, MIME sniffing, referrer leaks | Every answer: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; sandbox` (JSON, attachments, calendars) | `src/security.js` `applyBaseHeaders`, `src/request-stages.js` (stage `headers`) |
| Downgrade to http | `Strict-Transport-Security: max-age=63072000` (two years) on TLS sockets, behind a trusted proxy that reports https (`TRELLIS_SYNC_TRUST_PROXY`), when `TRELLIS_SYNC_PUBLIC_URL` is `https://…`, or with `TRELLIS_SYNC_HSTS=1`; never from an untrusted `X-Forwarded-Proto`. `includeSubDomains; preload` only with `TRELLIS_SYNC_HSTS_PRELOAD=1` (hard to undo: see server/README.md). An authenticated request (a bearer or Basic credential, a pairing secret or a new pairing request, an admin or account cookie) over plain http from a public address is answered `426 https_required` before any credential is checked, unless `TRELLIS_SYNC_ALLOW_HTTP=1` (a start-up warning either way on a non-loopback plain-http listener without a trusted proxy or an https public address); loopback and private addresses (RFC 1918, CGNAT / Tailscale 100.64/10, link-local, IPv6 ULA) keep working. A token sent once over a public plain-http path is still exposed (the 426 only refuses the request and tells the client); a device credential bound to its key is not usable from that copy (§5h) | `src/security.js` `overTls` / `applyBaseHeaders`, `src/transport-sec.js` `plainPublic`, `src/request-stages.js` (stage `signing`), `test/mitm-binding.test.js` MB-08 / MB-09 |
| XSS in the served web app | CSP for HTML pages with a fresh nonce on every `<script>` per answer (`script-src 'self' 'nonce-…'` + the three CDN hosts; no `unsafe-inline`/`unsafe-eval` for scripts), `object-src 'self' blob: https:` (blob: PDF previews, PDFs by web address; no `data:`), `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'self'`, `worker-src 'self' blob:`. `connect-src *` because the app talks to whatever sync server, CalDAV / WebDAV folder or AI endpoint its user sets. A 304 carries no CSP, so a cached page keeps the policy whose nonce it holds. `sw.js` and assets carry no CSP (it would limit the service worker). Plug-in srcdoc frames inherit the policy; their scripts carry the page nonce. | `src/webapp.js`, `src/security.js` `webAppCsp` / `injectNonce`, `app/js/integrations/plugins.js` `cspNonce` |
| CORS abuse | Only listed origins are echoed (with `Vary: Origin`); `*` echoes the caller's origin because `Authorization` needs it, but credentials (cookies, HTTP auth) are never allowed: auth is a bearer token the page must hold | `src/app.js` `corsHeaders` |
| Large bodies | Every route that reads a body has a limit, checked on `Content-Length` and while streaming: snapshot `TRELLIS_SYNC_MAX_BODY`, JSON `TRELLIS_SYNC_MAX_JSON_BODY`, MCP and broker `TRELLIS_SYNC_MAX_MCP_BODY` (4 MB), attachments and capture audio `TRELLIS_SYNC_MAX_ATTACHMENT_BYTES`, presence 16 kB, push actions 4 kB, e-mail in 10 MB | `src/http-util.js` `readBody`, `src/request-stages.js`, `src/handlers/sync.js` (snapshot, delta), `src/handlers/capture.js`, `src/handlers/tools.js` (conversion), `src/handlers/attachments.js`, `src/w10-*.js` |
| Brute force, floods | Failed authentications per IP (`TRELLIS_SYNC_AUTH_FAILURE_MAX`); requests per IP on API routes (static web-app files exempt: PWA installs behind one NAT); requests per token from any address (`TRELLIS_SYNC_TOKEN_RATE_MAX`). The address is the socket peer, or behind `TRELLIS_SYNC_TRUST_PROXY` (1 / N proxies) the X-Forwarded-For entry the outermost trusted proxy appended (the N-th from the right; the leftmost entries are the client's own and never used); IPv6 clients are counted per /64 | `src/request-stages.js` `API_PATH`, `src/compose.js` `perToken`, `clientIp`, `src/security.js` `createLimiter`, `forwardedIp`, `ipKey`, NSS-04 |
| Disk exhaustion (SRV-01) | One storage budget per namespace over all of `attachments/` (files, capture audio, blobs), `TRELLIS_SYNC_STORAGE_QUOTA_BYTES` (2 GB). Bytes are reserved under the namespace's quota lock against a running total before streaming, committed with the real size, released on failure, freed on delete; concurrent uploads can't pass it (the earlier blob quota was a check-then-write race). `507` past it. | `src/quota.js`, `src/handlers/attachments.js`, `src/app.js` capture, `src/blob-store.js` `blobPut` |
| Library growth through creates | The record ceiling `TRELLIS_SYNC_MAX_ITEMS` applies to every server-side create (REST, capture, e-mail in, incoming webhooks, CalDAV, MCP), not only to uploads; `507`, nothing written | `src/service.js` `mutate` |
| Library growth through merges (SRV2-03) | The record ceiling also holds for the merged result of an upload, so several uploads of distinct records can't add up past it; `data.json` has its own size budget per namespace, `TRELLIS_SYNC_MAX_DATA_BYTES` (100 MB), checked on every write (shrinking writes pass). `507`, nothing written | `src/service.js` `putData`, `src/store.js` `update` |
| Event-loop stalls through merges (R5-02) | The per-item / per-block merge is linear (map lookups, no `indexOf` in loops); one upload may need at most `TRELLIS_SYNC_MAX_MERGE_ITEMS` (300,000) items and text lines of fields merged per item in records both copies hold, else `413` before the merge (a 92 MB upload of 500-block notes is refused after a 42 ms count instead of blocking for about 37 s) | `src/merge.js` `mergeWork`, `src/service.js` `putData` |
| Delta-log growth through node ids and acks (R6-02) | The delta log (`delta.json`, parsed on every delta request) only remembers nodes that took the snapshot exchange (`PUT /v1/data?delta=`, write scope): pulls add no node (a write-capable request from an unknown node gets `fallback: "stale"`; a read-only token is never a known node). At most `TRELLIS_SYNC_DELTA_MAX_NODES` (200) known nodes / `_MAX_NODE_BYTES` (256 KB), least recently seen evicted (they take the snapshot exchange like stale nodes); a stored ack keeps only the log's own nodes, clamped to its positions; past `TRELLIS_SYNC_DELTA_MAX_LOG_NODES` (1,000) distinct nodes with entries the log starts a new epoch. Red team PoC: 600 pulls from fresh node ids with 1000-key acks grew `delta.json` to 7 MB and every delta request to 266 ms; now 0 nodes added and ~1.5 ms, and 600 nodes registered by snapshot exchanges stay at 200 nodes / 24 KB | `src/delta.js` `fitNodes`, `trimAck`, `tooManyNodes` |
| Delta seq poisoning (R6-01) | A node's `seq` in the delta log advances only through entries appended under that node; `PUT /v1/data?delta=<node>:<seq>` is a claim used for that node's own push only up to the vector it sends, so naming another device's node cannot skip its pushes or force it onto snapshots. Each device sends a random node key (`key`, `?dk=`); its SHA-256 is bound to the node id on first use, and pushes, sealed batches, acks and claims under a bound node need it (`fallback: "node_key"`). Works with one token shared by several devices. Red team PoC: a forged `?delta=victim:9e14` made the victim's next push `applied=0` for ever; now it is applied (`applied=1`, vector 2) | `src/delta.js` `owner`, `claim`, `handle` |
| Far-future timestamps (SRV2-01 / SRV2-02) | Every time a client can push into a merge (record times, `savedAt`, tombstones, `settingsMeta`, `settingsTombstones`) is clamped to now when more than 5 minutes ahead, on the uploaded and the stored copy (stored values heal at the next merge); `savedAt` / tombstone values must be epoch ms. The CalDAV sync-token is capped at the server's now, and a future token gets `DAV:valid-sync-token` (full resync) | `src/merge.js` `clampFuture` / `mergeTombstones`, `src/caldav.js` `lastChange` |
| Capture tokens doing more than capture (SRV-02, SRV2-04) | Capture-only tokens (and API tokens without `write`) add the text as typed: Inbox, no project, no quick-add (no new projects, tags, contexts, priority or dates). An idempotency replay (`captureId`, e-mail Message-ID, incoming-webhook `id`) answers `{replayed, id}` only, never the stored task, unless the caller may read that task (full token, or an API token with `read` on its project) | `src/service.js` `capture({restricted})` / `emailIn`, `src/handlers/capture.js`, `src/v1.js` (the capture-only check), `src/push-hooks.js` `hookIn` |
| Timing attacks on tokens | Server tokens: `crypto.timingSafeEqual` over sha256 digests of every configured token; CalDAV basic auth the same; broker signatures and push action URLs `timingSafeEqual`; API / capture / path secrets are looked up by their sha256 (no comparison of the secret itself) | `src/auth.js` `authenticate` / `basicToken`, `src/broker.js`, `src/push-hooks.js`, `src/store.js` `lookupSecret` |
| Token theft from disk | API, capture and path-secret tokens are stored as sha256 only and shown once. Server tokens may be configured as hashes (`TRELLIS_SYNC_TOKEN_HASHES`), so no plaintext token needs to sit in the server's configuration | `src/store.js`, `src/config.js` |
| Unaccountable token changes | Every token and secret-address creation and revocation (API, capture, calendar, MCP, broker, e-mail in, incoming webhooks), and every other security event (below), is written to `DATA_DIR/_audit.log` (JSON lines, mode 0600; rotated past `TRELLIS_SYNC_AUDIT_MAX_BYTES`, default 10 MB, keeping `TRELLIS_SYNC_AUDIT_KEEP` older files, default 5, so it cannot fill the disk) and the structured log: seq, time, event, actor (admin / device / token id or a 12-character namespace prefix), coarse client address (/24, /48), user agent, result, target, kind, id, label, scopes, expiry; never a secret (strings also pass the log scrubber) | `src/audit-log.js`, `src/security.js` `auditSecrets` |
| Admin power held by a long-lived shared key (l-auth) | Server administration (every library's devices and tokens, revoking, setup-key rotation, the audit log, spaces) is a separate administrator account at `/admin`: password (scrypt N=2^15, 16-byte salt) **and** a second factor, TOTP (RFC 6238, HMAC-SHA1, 30 s, ±1 step, each step used once) or one of 10 single-use recovery codes (SHA-256); optional OpenID Connect sign-in (below). Once an administrator has a second factor the setup key is bootstrap-only: bootstrap closed (`409`), `POST /v1/setup-key` `403 admin_required`; the host's CLI (`trellis-sync-server admin reset-mfa / create`) is the emergency path. Until then the setup key works as before and the server warns at every start | `src/admin.js`, `src/totp.js`, `src/admin-cli.js`, `src/devices.js`, `test/admin-second-factor.test.js` |
| Guessing admin passwords and codes | Wrong passwords: the per-IP failed-authentication limit plus 10 per name per 15 minutes (`429 locked`); unknown names cost the same scrypt work; wrong codes: 5 per administrator per 15 minutes, then the code step is locked (`429 mfa_locked`, Retry-After) even for the right code, and per IP; a code step lasts 5 minutes; failures and lock-outs audited (the typed name is never logged) | `src/admin.js` |
| Stolen or forged admin sessions | Random 256-bit tokens stored as SHA-256; `HttpOnly; SameSite=Strict` cookie (`__Host-` + `Secure` over https), or a bearer token for scripts; 12 h idle, 7 d absolute, listed and revocable; a step-one session only reaches the code step; cookie writes need `X-Trellis-CSRF` (per-session random value), a JSON body and this server's `Origin`; `/admin` never answers CORS; sign-in over plain http refused except on loopback or with `TRELLIS_SYNC_ADMIN_ALLOW_HTTP=1`; the page has a CSP without inline script or style and builds its DOM with `textContent` | `src/admin.js`, `src/admin-page.js`, `test/admin-second-factor.test.js` LA-09 / LA-10, `app/test/admin-page.smoke.js` |
| Single sign-on abuse (OIDC) | Authorization Code + PKCE (S256), 256-bit state (one use, 10 minutes, bound to the browser by a `SameSite=Lax` cookie) and nonce; discovery `issuer` must match; ID token a compact JWS of three non-empty base64url parts with a JSON object as claims, RS256 / ES256 only (never `none` / HMAC), key by `kid` from the JWKS (fetched again once unless exactly one key fits), signature, `iss`, `aud` / `azp`, `exp` / `iat` / `nbf` (60 s skew), `nonce`; subject or verified e-mail on `TRELLIS_SYNC_OIDC_ALLOWED`; provider https only (loopback http allowed), reached through the SSRF-safe fetcher (a provider on a private address, loopback included, needs `TRELLIS_SYNC_OIDC_ALLOW_HOSTS`; redirects refused); TOTP still asked after SSO unless `TRELLIS_SYNC_OIDC_TRUST_MFA=1` | `src/oidc.js`, `src/int-gov-oidc.js`, `src/oidc-core.js` (the checks both share), `test/admin-oidc.test.js` (a local fake provider), `test/oidc-tokens.test.js` (one table of bad tokens run against both clients) |
| Phished admin second factor (m-webauthn) | Passkeys and security keys (WebAuthn) as the second factor: the browser binds each signature to the page's origin and the RP id, so a look-alike site cannot relay it. The server verifies everything with node:crypto and a small CBOR decoder (definite lengths, no tags or floats, depth 16, every length checked; fuzzed): attestation object (fmt "none"; others accepted as "unverified", their statement not checked), clientDataJSON type / challenge (32 random bytes, single use, 3 minutes, bound to the session) / origin (`TRELLIS_SYNC_ADMIN_ORIGIN` or the request's own) / never `crossOrigin`, RP id hash (`TRELLIS_SYNC_ADMIN_RP_ID` or the host name), UP and UV flags (UV required unless `TRELLIS_SYNC_ADMIN_PASSKEY_UV=preferred`, then recorded), COSE keys EC2 P-256 / ES256 and RSA ≥ 2048 / RS256 only, the signature over authenticatorData ‖ SHA-256(clientDataJSON), the signature counter (not going up while both are non-zero: refused, audited `admin.passkey-clone-suspected`). Same lock-out as the code step. A full session confirms a new passkey with a current factor; the last second factor cannot be removed. Sessions record `amr` (`pwd`/`oidc`, `otp`, `hwk`, `swk`, `rec`) | `src/webauthn.js`, `src/admin.js`, `test/admin-webauthn.test.js` MW-01…05, `test/webauthn-refusals.test.js` (each refusal code), `scripts/fuzz/targets/webauthn.js`, `app/test/admin-passkeys.smoke.js` |
| TOTP or recovery codes used where phishing resistance is required (m-webauthn) | `TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT=1`, a server setting switched on the admin page (audited `admin.policy`) or a per-administrator flag: TOTP refused (`403 phishing_resistant_required`, audited) once a passkey exists; without one, password + TOTP only opens passkey enrolment (15 minutes). Recovery codes stay break-glass: audited `admin.recovery-used` `{bypass: "phishing-resistant"}`, a 30-minute session limited to the Account tab (passkeys, administrator list) with a warning banner, lifted only by a passkey sign-in. With single sign-on trusted for MFA, the ID token's `amr` must include `hwk` / `swk` / `phr` / `phrh` (or `TRELLIS_SYNC_OIDC_REQUIRE_AMR` / `_ACR`, `acr_values` sent), else refused and audited `reason: "amr"` / `"acr"`; `amr` / `acr` recorded in the session and the audit line | `src/admin.js`, `src/oidc.js` `amrCheck`, `test/admin-webauthn.test.js` MW-06…10 |
| Audit log tampering | Each line carries the previous line's SHA-256 (`prev`) and its own (`h`), across rotated files; `_audit.head` holds the newest `{seq, h}`; `trellis-sync-server audit verify`, the admin page and the backup tool's `verify` find edited, deleted, inserted, moved and cut lines. A write that fails (full disk, permissions) is logged at error level (code and place only) and counted in `trellis_audit_write_failures_total`, so a stopped audit log is visible | `src/audit-log.js`, `src/backup.js`, `test/audit-log.test.js` |
| Path traversal | Attachment paths: at most 8 segments matching `[A-Za-z0-9][A-Za-z0-9._-]*`, no `..`, resolved under the namespace root; blobs: 64 hex characters; web-app files: resolved under the web root, no dot-segments or NUL; page, task and project ids looked up as own properties only | `src/handlers/attachments.js` `attachmentPath`, `src/blob-store.js`, `src/webapp.js`, `src/pages.js`, `src/trellis.js`, `src/areas-sections.js`, `src/caldav.js` |
| Prototype pollution | JSON bodies parsed without `__proto__` / `constructor` / `prototype` keys and within size, depth and value-count limits (the app's `safeJSON`, vendored from app/lib/sync-merge.js; webhook, e-mail-in, broker, push-action, signed-token and safe-fetch bodies too); uploaded snapshots and MCP arguments stripped in place; the merge (app engine and fallback) skips those keys and reads own properties only | `src/security.js` `safeJsonParse` / `stripProtoKeys`, `src/http-util.js`, `src/service.js`, `src/merge.js`, `src/mcp.js` |
| MCP abuse | Batches of at most 50 messages, and none at all when the request names protocol 2025-06-18 or later; capture text ≤ 20 000 characters; search query ≤ 1000; list pages ≤ 200; snapshot strings parsed prototype-safe; a named secret in `Authorization: Bearer` on `/mcp` (or the legacy path secret) + Origin check (claude.ai / claude.com or `TRELLIS_SYNC_CORS_ORIGINS`); scopes (`read`, `capture`, `write`) and project limits enforced per tool on the server, not left to tool annotations; every `tools/call` audited (`mcp.call`: secret name, tool, argument digest, size, outcome) | `src/mcp.js`, `src/request-stages.js` `mcpRoute` |
| CalDAV abuse | Bodies ≤ `TRELLIS_SYNC_MAX_JSON_BODY`; iCalendar ≤ 50 000 lines, nesting ≤ 12, ≤ 5000 components (`413`); XML read with regular expressions only (no DTDs, no entity expansion) | `src/ical.js` `parse`, `src/caldav.js` |
| SSRF | Every outgoing request to a user-supplied address resolves the name, refuses private / loopback / link-local / CGNAT / multicast / mapped addresses, pins the socket to the checked address (no DNS rebinding), caps size and time; redirects re-checked or refused. Operator allow-lists for LAN hosts. | `src/safe-fetch.js`, `test/ssrf.test.js` |
| Plug-in downloads | Through `safe-fetch.js`, 2 MB cap | `src/push-hooks.js` `fetchPlugin` |
| Document conversion (LibreOffice) | Off unless the operator sets `TRELLIS_SYNC_LIBREOFFICE` (an absolute soffice path, or `auto` to opt in to detection). `read` scope (project-limited and capture tokens refused), per-token rate limit, body cap, ODF signature check (stored `mimetype` first; text / spreadsheet / presentation only), ZIP caps (entries, sizes, ratio; no encrypted or `..` / absolute / backslash names); the package is sanitised before soffice sees it and re-packed. `clean()` is namespace-aware (red team R7-01: it used to match literal prefixes, so `xmlns:xl="…/xlink"` + `<style:background-image xl:href="file:///…">` got a server file into the PDF): every name is resolved to {namespace URI, local name} and every rule applies to the resolved name; a package that binds a known namespace to a non-canonical prefix, re-binds a standard prefix, declares a default namespace or a near-miss of a known URI (which LibreOffice may normalise) is refused, as are DTDs, entities, encodings other than UTF-8 and processing instructions other than the XML declaration (removed); namespaces the writers don't use are stripped with their content; macros, scripts, event listeners, objects, forms, DDE, database fields, linked sections / tables / fonts / templates, formulas, formula conditions, `xml:base`, external cell references and every URI attribute (`*:href` on background / fill / header / bullet / font images and elsewhere, `text:url`, `*-url` / `-uri` / `-src`, `draw:engine`) that is not a picture in the package (or a web / mail link on `text:a`) are removed; `settings.xml` and the old manifest are dropped. soffice runs without a shell, with fixed file names in a fresh 0700 directory, a fresh profile per run whose registry disables macros and active content, link updates and recalculation, trusts no location and removes the http / https / WebDAV / CMIS content providers (so no URL can be fetched), a minimal environment (no server secrets; proxies, and LibreOffice's own proxy setting, at a closed port; `file://` never goes through a proxy), and, on Linux, a sandbox detected at start-up (bubblewrap, else unshare + chroot): read-only system directories, an empty `/tmp`, the run directory as the only writable path, no network, its own PID namespace, the data directory never visible (`TRELLIS_SYNC_CONVERT_SANDBOX`, `_REQUIRED` refuses to convert without one, `_BIND` adds read-only paths); a wall-clock timeout that kills the process group, a concurrency limit with a bounded queue; the run directory is removed after every run and stale ones at start-up. Output is returned as an attachment under a fixed name. | `src/convert.js`, `app/lib/odf.js` `clean()`, `test/convert.test.js` CV-S12…S15, `app/test/odf-sanitiser.test.js` |
| Shared-space members doing more than their role (plan 2.3) | One default-deny gate (`authorizeMember`) runs before every `/v1` route for a member token: the first entry of `POLICY` matching the method and path names the lowest role allowed or `{deny: reason}`; no entry → `403 space_forbidden`. The role is read from `space.json` on every request and re-checked under the namespace lock by every write and delta request (`requestGuard`), so a removal or demotion refuses requests already in flight. Space namespaces (`sha256("space:" + id)`) are never configured namespaces, so path secrets and CalDAV cannot reach them. A member's delta node and `?delta=` claim must be one of its registered nodes. Route coverage: `test/space-authz.test.js` discovers every `/v1` route family in the source and fails until it has a `POLICY` entry, checks every family × path × method × role against the plan's matrix, and checks that no route before the gate honours a member token | `src/space-authz.js`, `src/spaces.js`, `src/security.js` `requestGuard`, `src/v1.js` |
| Space content leaking into personal sync, or the other way (S3) | A space is a workspace with its own delta engine, HLC node (`ws:<id>:hlcNode`), op-log entries (`ws`) and sequence; the personal engine sees neither its entries nor its records, personal snapshots (every provider, file sync) and exports leave space records and areas out (exports: unless the person turns it on), purges of space records are the space's tombstones only. Records applied from a space always get its workspace (a member cannot place a record in someone's personal library); records the personal sync applies lose a space workspace; an apply that names a record of the other side is ignored; local writes cannot move a record across the boundary. The server gives every record in a space namespace the space's workspace. The member token lives in the vault; the `#join=` secret is read from the fragment and removed from the address at once; plain-http hosts are refused except this machine. Residuals: the workspace entry (space name, host, space id, never the secret) syncs among the person's own devices; an id collision between a personal and a space record keeps both sides as they are on the device but the two servers keep their copies | `app/js/spaces/spaces.js`, `app/js/sync/crdt.js`, `app/js/sync/sync-delta.js`, `src/service.js` `claim`, `app/test/crdt-converge.test.js` CC-17, `app/test/spaces.smoke.js` |
| Rendering other members' content (S3) | Members are untrusted users: their records pass the same cleaning (`cleanData` at the Store seam: colours, URLs; if the cleaner did not load, the seam refuses every record write) and renderers (DOMPurify profile, class allow-list, quiet media, `user-content-` ids) as any synced note; in a space workspace remote images in notes are held behind a "load image" button, so a member cannot plant a zero-click beacon; member names and ids in the members screens are escaped | `app/js/security/client-hardening.js`, `app/js/spaces/spaces-ui.js` |
| Editors forging content in a plain space (S4) | `src/space-content.js` on every write path of a member's request (delta, `PUT /v1/data`, REST): settings keys only from `settingsAllow` (never `syncedPlugins` / `workspaces`, so no plug-in reaches other members); `createdBy` = the pusher on create, immutable after; nothing a clock of another member names may win the merge or land in the stored copy (red team R8-01 / R8-02): every pushed `_clk` entry the record's reference copy (the stored copy, or the copy the server held when it purged the record: src/space-grave.js `grave.json`) does not hold, and that is not one the server held and let go of with the same value (superseded, collected or purged: a fingerprint in the space's server-private `seen.json`; an outdated copy trashed or restored whole, a tombstone collected since), must name one of the pusher's registered nodes, except a foreign entry the merge settles in the reference copy's favour (not newer than its entry; a removal older than its newest write for an item it has no entry for; a write up to the purge of a purged record), and the merged result is checked again so an admitted entry only loses (an item stays or stays removed, a purged record stays purged unless the pusher's own edit revives it with the server's own entries and values); values are bound to clocks (a changed value under the reference copy's clock, or without a clock, is refused); a stale reference copy is taken over only by a copy whose newest clock is the pusher's; a current-clock record cannot be replaced by a clockless or stale copy, and a clockless copy names only the pusher in `modifiedBy`; a purge (no body) of an id the server never held, or whose last writer is another member, must come from a request naming one of the pusher's nodes; so clock-node attribution ("last edited by") is authoritative; sealed batches and encrypted envelopes are refused (their content could not be checked). Commenters write only through `POST /v1/spaces/:id/comments` (own comments only, stamped by the server with the commenter's node); viewers and commenters' devices never push (a pull-only sync) and put local edits back; the device's key guard makes every contenteditable editor of a space record read-only below editor, modals (Peek) and embeds included (red team R10-05). Publishing a space's content needs admin; a server-token publish naming a space's workspace is refused, and one whose ref names a live record of a space the same token created is refused too: that ref check is best-effort (other people's spaces are never consulted, so it is no cross-tenant oracle; red team R10-02 / R10-03) and the app enforces the rule, including for client-built copies such as saved-filter views, which never carry a space's records (red team R10-01). Residual: an editor may still change any field of any record (that is the role); attribution of a field is "who wrote its newest clock", not a signature (end-to-end spaces: S8); the server's memory is bounded (2,000 purged records / 4 MB, 90 days; the 50,000 most recent entries let go of): past it an honest device reviving an old purged record, or bringing back a long-superseded version whole, is refused (stricter, never laxer) | `src/space-content.js`, `src/space-grave.js`, `src/spaces.js` `comments`, `src/space-authz.js`, `test/spaces-enforce.test.js`, `app/js/spaces/spaces.js` `roleGuard` / `pullOnly` |
| Invite guessing and membership abuse (spaces) | Invite secrets are 128 bits, in the URL fragment of the app's link (never in logs or `Referer`), stored and looked up as sha256; they expire (≤ `TRELLIS_SYNC_INVITE_MAX_TTL`), run out (`maxUses`) and can be revoked. Failed joins count per IP and per space (`TRELLIS_SYNC_JOIN_FAILURE_MAX` / `_SPACE_MAX`, then `429` even for the right secret) and toward the failed-auth limit. Admins cannot grant admin or manage admins (invites, role changes, approvals, removal); ownership moves only by transfer. Removal is immediate: `space.json` first, then the token, then the member's nodes and node keys leave the delta log. Every membership change and failed join is audited without secrets | `src/spaces.js`, `test/spaces-members.test.js` |
| Live channel of shared spaces (S6) | `/v1/live` is a member route of the gate (viewer+); the route refuses `op` / `changed` below editor (`403 live_forbidden`). A message is at most 4 KB (checked on `Content-Length` and while streaming) and 8 levels deep (counted before `JSON.parse`), then rebuilt field by field from a fixed schema (ids, block ids, bounded integers, finite coordinates, short text without control or bidi characters; anything else dropped) and stamped with the sender's member id and name from `space.json`, so a member cannot speak as another, inject markup fields, or reach another space (streams are keyed by the token's space namespace) or its own member's streams. Rate per member token (`TRELLIS_SYNC_LIVE_RATE`, malformed messages count), stream caps per member, per space and per process, slow subscribers skipped then closed. Nothing is stored (memory only, 30 s), so the channel cannot fill the disk or change the library. Removal and deletion close the member's streams at once (`bye`), and every 25 s ping re-checks membership. The app treats every field as hostile: names and context text set with `textContent` after stripping control and bidi characters, ids pattern-checked and `CSS.escape`d, colours from a fixed palette by member id, never from a message. Whiteboard cursors (step S9) carry only `rec`, finite `canvas {x, y}`, ≤ 50 element ids and `out: true`; the app re-checks them, draws them clipped to the board and drops one after 15 s without news. Residuals: cursors and presence are not signed (spoofing within the member's own identity, e.g. a false position, is low impact, plan 2.7); members of a space see which records the others have open; end-to-end spaces relay only `changed` until S8 seals live messages (`403 live_e2e`); one server process only (several processes need a shared bus) | `src/live.js`, `src/space-authz.js`, `src/spaces.js` `memberDelete` / `destroy`, `app/js/spaces/live.js`, `test/live.test.js` LV-01…08, `app/test/live.smoke.js` |
| Warm standby: the replica token and API, what a standby holds, fencing (package n-ha) | Off unless `TRELLIS_SYNC_REPLICA_TOKEN` is set (32 to 512 characters, unset: `/v1/replica/*` answers 404). The token is compared in constant time (sha256 of both sides, `timingSafeEqual`), is a separate secret from every library token (a library or admin token never opens the API, the replica token opens nothing else: client routes on a standby answer `503 standby`), has its own lock-out (10 failures in 15 minutes per address, then `429` even for the right token) and request cap, needs HTTPS unless loopback (`TRELLIS_SYNC_REPLICA_ALLOW_HTTP` for a trusted network) and is audited (`replica.connect` at most every 10 minutes per address, `replica.fail` on every refusal; never the token). `GET file?path=` takes only strict relative paths (no empty, `.` or `..` segment, no backslash, NUL or leading dot, at most 16 segments) whose real location is exactly inside DATA_DIR: a symlink anywhere on the way is refused and the file is opened with `O_NOFOLLOW`; `_server.lock`, `_replica.json`, `_epoch.json`, `_admin-local.json`, temp files, `_before-*` and `models/` are never listed or served. A standby checks every answer the same way (paths, 64-hex sha256, sizes, rising seqs; fuzz target `replica`), writes a file only when its sha256 matches, and never follows a primary with a lower epoch than its own. A standby holds exactly what the primary holds, the same sealed envelopes and keys (`_admin.json`, device keys, the server key): protect it like the primary. Administrator sessions on a standby stay in its own `_admin-local.json`; account changes there are refused. Promotion needs shell access to the data directory or a signed-in administrator with a full session (`{confirm: true}`), and is audited (`ha.promote`). Fencing: the epoch (`_epoch.json`, fsynced) is on every answer (`X-Trellis-Epoch`); a primary with `TRELLIS_SYNC_PEER` fences itself when its peer is a primary with a higher epoch (`503 fenced`, kept across restarts, audited `ha.fenced`); devices refuse an answer from a lower epoch than they have seen (`X-Trellis-Min-Epoch`, `409 stale_epoch`). Optional witness (`TRELLIS_SYNC_WITNESS_URL`, `trellis-sync-server witness`): a primary takes writes only while it holds the witness's time-bounded write lease (otherwise `503 standby` with reason `no_lease`, jobs paused), counted from the request's send time for 80 % of its length so the holder stops before the witness can hand it on; a promotion needs the witness's grant with takeover (refused `409 lease_held` while the old primary's lease runs), which raises the epoch above every epoch the witness granted, so the old primary fences itself on its next renewal. The witness token is its own secret (32 to 512 characters, constant-time compare, 20 failures per 15 minutes per address (an IPv6 client by its /64), HTTPS unless loopback) | `src/ha.js`, `src/ha-feed.js`, `src/replica-pull.js`, `src/witness.js`, `src/config.js` `haConfig`, `test/ha.test.js`, `test/ha-fence.test.js`, `test/ha-witness.test.js`, `app/js/sync/trellis-sync-http.js` `createFailoverProvider`, `app/test/sync-failover.test.js`, `scripts/fuzz/targets/replica.js` |
| Metrics leaking data or opening a door (package o-ops) | Off unless `TRELLIS_METRICS=1`; a separate listener (default `127.0.0.1:9464`), never the API port, answering only `GET`/`HEAD /metrics` with timeouts; any non-loopback address needs a bearer token (16+ characters, from a file preferably) or the server refuses to start, and the token is compared in constant time (sha256 of both sides, `timingSafeEqual`). Label values come only from fixed lists (route groups, status classes, operations, roles, job names); everything else passes `safeLabelValue`, which turns IP addresses, long hex runs, token-shaped strings (`t…_` prefixes, 20+ alphanumerics) and anything outside `[A-Za-z0-9_.:/-]{0,48}` into `other`; every metric has a series cap (excess counted, never stored). No paths, library ids, tokens, addresses or user agents appear in the output. Compose binds it inside the container only; the Helm NetworkPolicy admits only the monitoring namespace | `src/metrics.js`, `src/node-metrics.js`, `test/metrics.test.js`, `test/node-metrics.test.js`, `deploy/test/container.test.js` |
| Forged log correlation and trace injection (package o-ops) | `X-Request-Id` is taken from the request only when it came through the trusted proxy (`TRELLIS_SYNC_TRUST_PROXY`; in cluster mode the routing proxies are to be trusted through the node token once that code lands) and matches `[A-Za-z0-9._:-]{8,128}`; otherwise the server makes a random id. The same rule holds for `traceparent`. Traces (opt-in, `TRELLIS_OTLP_TRACES_URL`, no credentials in the URL, the auth header from a file) carry only the method, route group and status; the export queue is bounded and never blocks a request | `src/obs.js`, `test/observability.test.js` |
| Container escape and tampering (package o-ops) | The image is `FROM scratch` (node, its C/C++ runtime, the CA bundle, the server: no shell or package manager), pinned by digest, runs as UID 1000; Compose runs it with a read-only root, a `noexec` tmpfs `/tmp`, all capabilities dropped, `no-new-privileges`, pids and memory limits and an init; the Helm chart sets the same (`runAsNonRoot`, seccomp `RuntimeDefault`, no service-account token except the control node, whose Role reaches only its Lease) and its `values.schema.json` refuses a weakened securityContext; pods pass the `restricted` Pod Security Standard (tested on k3s). Secrets are files (Docker secrets, Kubernetes Secret volumes `0440`), never in a ConfigMap, image layer or chart default; the build CA for a TLS-inspecting proxy is a BuildKit secret. Release images are scanned (fixable HIGH/CRITICAL fail), signed keyless (cosign) and carry SBOM and provenance attestations | `server/Dockerfile`, `server/docker-compose*.yml`, `deploy/helm/trellis/`, `.github/workflows/container.yml`, `deploy/test/` |
| Requests cut by a restart (package o-ops) | SIGTERM drains: `/ready` 503 `draining`, `Connection: close`, jobs and replication stop, streams get a reconnect hint, open requests finish within `TRELLIS_SHUTDOWN_GRACE_MS`, the data-directory lock is released, exit 0 | `src/drain.js`, `src/server.js`, `test/drain.test.js`, `deploy/test/container.test.js` |
| Encrypted namespaces | The server stores the envelope (v1 or v2) as-is, needs `If-Match` to replace it, and refuses REST / MCP / CalDAV reads with `409` | `src/service.js` |
| Public pages (`/p/<slug>`) leaking more than the published item | The device uploads a separate plain copy of the one item (built by `app/js/notes/docs-publish.js`: the page's own Markdown and images, a view's rows, a form's fields); the server stores it apart and never reads the library for a public request; 192-bit slugs looked up by hash; unpublish / new link / expiry act at once; unknown slugs count as failed authentication; listing needs `read`, changes need `write`, project-limited and capture tokens are refused | `src/publish.js`, server/test/publish.test.js PUB-S01, S03, S04, S07 A page published with its sub-pages (`tree:<id>`, `app/js/notes/docs-publish-tree.js`) is still one such copy: hidden sub-pages and what is under them, trashed pages and pages of another workspace or space are left out on the device, and the server's shared-space refusal resolves a `tree:` reference to its first page like `page:` (`refRecord` in `src/compose.js`; `test/redteam-r10.test.js`). |
| XSS on public pages | Rendered on the server by `vendor/doc-render.js`: all uploaded text escaped, only fixed tags, http(s) / mailto links, raster `data:` images; CSP `default-src 'none'` with a per-response style nonce, no script source at all, `frame-ancestors 'none'`, `sandbox` on read-only pages; noindex, no-referrer, no-store | `app/lib/doc-render.js`, `src/publish.js`, PUB-S02 |
| Form spam and abuse | Honeypot field, HMAC-signed time token (minimum fill time, one day maximum), 32 KB body, field length caps, choice and e-mail checks, per-IP-per-form and per-form rate limits; answers become Inbox tasks without quick-add parsing (no projects, tags or dates from strangers); the reply is a fixed page | `src/publish.js`, PUB-S05 |
| Visitor votes and comments on published views (spam, XSS, tracking) | Off by default and switchable per view (doc.interact; off: no forms, `sandbox` back, posts refused 403); no account and no script: plain forms posting to the page (CSP unchanged except `form-action 'self'` while on, no `sandbox` then, like intake forms); honeypot, HMAC time token (comments also the minimum fill time), 32 KB body, name ≤ 60 and comment ≤ 1000 characters with control characters dropped, shown as escaped plain text (never links or Markdown), per-IP-per-view and per-view rate limits for comments and for votes (`TRELLIS_SYNC_VOTE_VIEW_MAX`, 300 an hour from every address together), ≤ 1000 shown or hidden comments per view and 100 per item, and separately ≤ 200 comments waiting for approval per view (new ones then refused with a polite page; the owner's list and moderation answer say `heldFull`), ≤ 5000 votes per view in all (taking a vote back always works); one vote per item per visitor address (IPv6: per /64), stored only as an HMAC under the server key; the vote / comment token is bound to the address that fetched the page and lasts two hours; talk files count against the namespace's storage budget (507 past it); row keys travel and show only while votes or comments are on, and the app sends per-publication opaque keys (HMAC of the task id under a salt kept with the publication on the publishing device), never task ids; owner moderation (hide / show / delete, optional approve-first) needs a write token or the space admin role; the talk file goes with unpublish | `src/publish.js`, `src/quota.js`, `app/js/notes/docs-publish-talk.js`, server/test/publish.test.js PUB-S08, PUB-S09 |
| Publishing from an end-to-end encrypted library | The library stays an encrypted envelope; the app uploads the plain copy only after the user ticks a warning; form answers are queued for the device instead of being written into the library | `app/js/notes/docs-publish.js`, `src/publish.js`, PUB-S06, test/docs-publish.smoke.js DXP-02 |
| Command-line client (`trellis`, run over SSH): token or passphrase leaking, terminal escape injection, downgrade, oversized answers | The token and passphrase never come from argv (`--token` / `--passphrase` are refused): `trellis login` reads the token from a no-echo prompt (or one line of standard input), the passphrase comes from a no-echo prompt or `TRELLIS_PASSPHRASE`; neither is printed, logged or put in an error message. `~/.config/trellis/config.json` and `state.json` are written 0600 in a 0700 directory, and a file with any group / other permission bit (or another owner) is refused, never read; only an opt-in derived encryption key (`--store-key`), never the passphrase, may be stored. https only: plain http to a non-loopback host is refused unless `--insecure-http` (which warns every run); redirects are not followed. Answers are read up to 16 MB (80 MB for the snapshot) and parsed with the safe JSON parser. Task text is untrusted: every escape sequence (CSI, OSC incl. OSC 52 / 8, DCS, 8-bit C1 forms), control character and bidi override is stripped before it reaches the terminal, in tables, `info`, the TUI and status lines. Edits use `If-Match`; the encrypted path re-merges on `412` with the app's merge and refuses an older sealed copy from a writer it has seen (rollback). `--data-dir` (on the server host) is read-only | `src/cli.js`, `src/cli/{config,http,term,envelope,backends,tui}.js`, test/cli.test.js CLI-07..13, cli-encrypted.test.js, cli-tui.test.js CLI-T-02 |

### Inbound gate: validation before the execution path

Code: `server/src/inbound.js` (the validator and gate), `server/src/inbound-routes.js` (the table). Tests: `test/inbound-routes.test.js`
(IG-01..06: coverage), `test/inbound-gate.test.js` (rejections). The gate is an **allow-list that fails closed**. A request that no
entry describes never reaches a handler.

- **One table for every surface.** Each entry is `[methods, pattern, spec]`. It lists the query keys allowed and the body: none,
  JSON with a schema, a declared JSON passthrough, raw bytes (signed webhooks, e-mail, DAV, cluster) or a live/signal message. The
  table covers the public routes, `/v1/*`, `/api/v1/*` (generated from `int-api.js`'s own route list), `/admin/*`, `/account/api/*`,
  billing, the replica API, `/_cluster/**`, `/dav/**` and the static app (a catch-all `GET` that excludes every API prefix).
  IG-01/02 fail when a handler gains a path or a family that the table lacks, and when the table keeps an entry no handler serves.
  IG-03 fails for any passthrough, raw or subtree entry without a written reason.
- **Stage 1 (head), before routing.** This runs in the server callback, before the cluster pre-route, the edge abuse checks and
  every router. It checks:
  - the method (an allow-list; others get 405), the URL (at most 8 KB, else 414) and percent-encoding;
  - control characters in decoded path segments;
  - the query: at most 64 keys, key syntax, no prototype keys, values at most 8 KB, no control characters, and only the keys the
    entry allows;
  - the known headers' syntax and size, with no control characters in any header;
  - the matched entry (none: 404 `route_unknown`; wrong method: 405 `method_not_allowed` with `Allow`). A path that only the
    static app's catch-all knows answers 404, as it did before the gate;
  - the declared body: none allowed, a content type outside the entry's list (415 `input_type`), or a declared length over the
    entry's limit (413 `input_too_large`).
- **Stage 2 (body).** Bytes are read once through `http-util.readBody`, which checks them against the matched entry before it
  returns them. The parser checks depth before `JSON.parse`. A reviver rejects `__proto__`, `constructor` and `prototype` keys,
  control characters other than tab, CR and LF, and too many nodes or keys. Then the schema runs: types, required and unknown keys
  (unknown keys are refused unless the schema allows extras), lengths, ranges, enums and patterns. Identifiers are normalised to
  NFC and may not hold any control character. Values come back as prototype-free objects, and handlers get that value, not their
  own parse.
  - `/v1/*` routes served after authentication are validated eagerly in `v1()` (`gate.prepare`). This happens after the bearer
    check, the shared-space role gate and the scope check, and before any handler. Their stage-1 refusals (unknown route, method
    or query key, content type, declared size) wait for that point too. So the order stays as it was before the gate: 401, then
    403, then the gate's 400/404/405/413/415. A client without a credential cannot probe the schemas. Public `/v1` entries
    (e-mail-in, join, pairing, the abuse challenge, replication) are refused at stage 1 like every other public route.
  - Other routes are validated at the point the handler first reads the body, still before the handler uses it.
  - Live and signal messages are validated per message type through `checkMessage` (one schema per type; an unknown type is
    refused with the channel's own code).
- **Errors.** 400 `input_invalid`, 413 `input_too_large` (with `limitBytes`), 415 `input_type`, 404 `route_unknown` and 405 `method_not_allowed`,
  or the route's established code (`invalid_delta`, `live_bad_message`, `signal_bad`), with a stable `reason` and the field name
  only. Neither the response nor the log line ever echoes the offending value.
- **Schemas cannot fail open by typo.** Each schema builder throws at start-up on an option it does not know.
- **Echoed and third-party fields.** A task or project sent back as the API returned it carries server-managed keys (`id`, `v`,
  `createdAt`, …). These are declared `S.ignored`: accepted after the generic checks, then left out of what the handler gets.
  The capture webhook is the one body declared `extra: "drop"`, because watches, Shortcuts and automations add their own form
  fields. Unknown keys there pass the generic checks and are dropped, never passed on. Every other unknown key is refused.
- **What is coarser, and why.** 66 entries are declared passthrough (`PASS(reason)`): snapshots, deltas, envelopes, plug-in and
  integration settings, step-up proofs, MCP JSON-RPC. They keep the generic checks (depth, size, prototype keys, control
  characters), and their handlers keep their own deep validation. 18 entries take raw bytes, either because the bytes are verified
  as a signature (Stripe, Slack, hooks), or because they are parsed by a strict protocol module (e-mail, DAV, cluster). `_cluster/**`
  and `dav/**` are subtree entries: the head checks apply, and the node token and DAV parser decide the rest. The cluster
  control-node, proxy and witness listeners are separate servers with their own routers and node-token authentication; this gate
  does not cover them.
- **Messages from the bus** (§5i) go through the same validator. `server/src/bus/topics.js` is an allow-list of topics, each with
  a closed `S.obj` schema. The bus checks a payload against it before it publishes, and again before a handler sees a consumed
  message, after the size, signature, age and decryption checks. A topic that is not listed can be neither published nor
  consumed. IG-06 fails when a topic lacks a closed, bounded schema, or when the source names a topic that is not in the list.

### Connect endpoint: outside providers, declared as data

Code: `server/src/connect.js` and `server/src/connect-providers.js`. Tests: `server/test/connect.test.js` (CN-01..12). Guide:
server/README.md, "Connecting a new provider".

- **Off by default, per library.** Only the library's own token can turn it on (`PUT /v1/connectors`) or manage
  connections. API tokens, capture tokens and member tokens are refused (scope check, role gate POLICY `connectors/**`).
  Turning it off refuses every call at once and keeps the connections.
- **One credential per connection.** The token (`tcon_`, 256 bits) is shown once, kept as SHA-256 (secret kind `connect`),
  and carries scope `connect:<provider>`. It always has an expiry (at most a year) and an optional project restriction, can
  be rotated or revoked, and records its last use. `authenticate()` does not accept kind `connect`, so the token is useless
  on every other route. A token for another provider is `403`.
- **Signatures.** An optional HMAC-SHA256 signing secret (`tsig_`) covers timestamp, nonce, method, path and the exact body
  bytes. The timestamp must be within ±5 minutes; a nonce is single use per connection for 10 minutes (bounded memory); the
  compare is constant time. The signing secret must be readable to verify, so it sits in `_secrets.json` (0600) and is never
  listed or logged. The manifest can require signatures.
- **Order: nothing runs on unchecked input.** The gate comes first (path patterns, headers including the signature
  headers' shapes, `application/json`, 64 KB). Then: the provider, the failed-sign-in throttle, the token, expiry, provider
  match, the library switch, the connection's rate limit, the body read once, the signature, the gate's generic JSON checks
  and the operation's exact schema (unknown keys refused), the Idempotency-Key, and only then the operation.
- **Manifests are data.**
  - Input fields are flat and typed.
  - A map value is exactly `{from}` (a declared field) or `{const}` (a literal checked against its target's type).
  - Nothing is evaluated: there are no paths, expressions or templates, and template-looking literals are refused.
  - Targets are an allow-list. `projectId` and server-managed fields are not among them.
  - A built-in manifest that does not validate stops start-up. A custom connection's definition is validated when it is
    made, and again (failing closed) on every call.
- **Blast radius.**
  - Updates and comments reach only records the connection created (`ext.connection`). A manifest may widen that to
    `records: "project"`, which needs a project-limited connection and stays inside its projects. Tasks made elsewhere
    answer `404`, not `403`.
  - Per-connection rate limit (at most 120 a minute), at most 20 connections per library, the server's per-IP limits and
    failed sign-in throttle.
- **Provenance.**
  - Created tasks carry `activity[0].by: "connector"` and `ext: {system: "connector", provider, connection}`.
  - The app's client-side hardening (`app/js/security/client-hardening.js` `RTC.ext`) already holds any task with `ext`
    set for external-content rendering. Its `by` pattern (`webhook|capture|email|imap|form`) does not list `connector`
    yet; adding it there would make the `by` signal count on its own.
- **Audit.** `connect.call` for every authenticated call (result, status, code), plus `connect.enable`, `connect.disable`
  and `connect.connection.create`, `.rotate` and `.revoke`. No bodies, tokens or signing secrets are logged.
- **Residual.**
  - Idempotency keys and seen nonces are kept in one process's memory. A restart, or another node in a cluster, does not
    know them: a replay inside the 5-minute window could pass there once.
  - The signing secret is stored readable (0600), as webhook secrets are.

### App (`app/`)

| Threat | Mitigation | Where |
| --- | --- | --- |
| XSS through rendered Markdown / HTML | Renderers escape by construction (the page editor's block parser, list rows, cards). Markdown notes, comments, AI answers and chat go through `notesMarkdownHTML` (marked + DOMPurify, or the escaping fallback) and then a final scrub that removes scripts, frames, unsafe objects, event handlers, script URLs, `srcdoc`, `<base>` / `<meta>` / `<link>` while keeping the renderers' rich markup. Pages fall back to the allow-list sanitiser `TrellisSanitize.html` (allow-listed tags and attributes, http(s) / mailto / tel / attachment links, raster / blob / http(s) images, `data-*` only where the caller allows) when DOMPurify didn't load. Link-preview cards set text with `textContent` and keep only https images. Plug-in dialogs escape every string. | `app/js/security/sanitizer.js` (`TrellisSanitize`), `app/js/tasks/markdown-notes.js`, `app/js/notes/pages.js`, `app/js/notes/editor.js`, `app/js/notes/link-previews.js`, `app/js/tasks/rich-notes.js` |
| A renderer letting something through | DOM safety net: a MutationObserver strips inline event handlers, `javascript:` / `vbscript:` / `data:text/html` URLs, `srcdoc`, stray `<iframe>`, unsafe `<object>` / `<embed>`, and late `<base>` / `<meta http-equiv>` from everything added to the page (plug-in frames in `#oxPluginHost` and the Settings bookmarklet the app generates for this page's address excepted) | `app/js/security/sanitizer.js` `scrub` |
| Transclusion | `![[Note]]` embeds render the source with the page editor's escaping renderer, read-only, depth- and cycle-guarded, and pass the safety net | `app/js/notes/wikilinks.js` (builder A), W11X-S04 |
| AI that writes or sees more | Model calls only through `AFA` (the provider the user set up or claude.ai's consent); none in the sandbox or while the lock is shown, and string prompts are redacted first (`W11X.redact`). The check and the redaction run inside each function that calls a model (`aiGate` in `app/js/core/core-state.js`: the text sampler `CAP.sample`, image generation, speech to text), so a new caller cannot skip them; an architecture test fails on a provider call outside those functions (`app/test/ai-gate.test.js`). Speech to text fetches an attachment only from this page's origin or a `data:` / `blob:` address. Changes the model proposes (AI chat "Make changes", starter space, whiteboard tasks) are a review list: ids must name live records of the open workspace, nothing is written before Apply, and Undo reverts it. Page chat context reads only text files the user picks, local or same-origin attachments and a bounded summary of the open workspace after a dialog (an end-to-end encrypted space needs an extra tick). "Make it real" HTML is cleaned (no script, frame, form, handler or outside address), carries a `default-src 'none'` CSP and shows in an `iframe sandbox=""` that the safety net admits only for that exact document | `app/js/ai/ai-writer.js` (`gate`), `app/js/ai/ai-build.js`, `app/js/ai/ai-context.js`, `app/js/ai/ai-canvas.js` (`cleanHTML`), AIB-01…07 |
| Malicious imports | Every untrusted JSON text in the app (imports, paste, clipboard, sync, peers, plug-ins, URL parameters, API answers, localStorage) goes through one parser, `SafeJSON` (app/lib/sync-merge.js; CONTRACT.md "Safe JSON"): size checked first, depth and value count counted before `JSON.parse`, prototype keys dropped, never throws; raw `JSON.parse` is ratcheted (app/test/arch.test.js ARCH-5); backup JSON parsed without prototype keys; sync snapshots parsed without them and stripped before a merge; ZIP reading capped (20 000 entries, 200 MB total, 100 MB per entry and at most 200:1 compression for files over 1 MB by default, enforced while inflating even when the directory lies); plug-in ZIPs 200 entries / 4 MB; restoring a backup keeps this device's own value for the settings keys that reach the network, add CSS or run a plug-in (sync, AI, integrations, custom CSS, plug-in list — `SettingsFile.restoreSafe`), taking only library content and preferences from the file | `app/js/io/importers.js`, `app/js/sync/sync.js` `parseSnapshot` / `dropProtoKeys`, `app/js/io/zip.js`, `app/js/integrations/plugin-packages.js`, `app/js/io/settings-file.js` `restoreSafe`, `app/js/review/flows-data.js`, `app/test/restore-settings.test.js` |
| URL scheme (`trellis://`, `web+trellis:`, `?link=`) | One allow-list gate before any handler (`FixesUI.gate`, app/js/core/url-scheme.js): known actions and parameter names only, a duplicate, unknown or prototype key refuses the whole link; every value typed and length-capped (title 1,000, notes 20,000, names 200, 50 tags, ids, dates, tokens in their exact format), NFC, no NUL / control / line-separator characters (tab and newline only in notes and multi-line lists), well-formed Unicode; `x-success` / `x-error` / `x-cancel` only with an app callback scheme (never http(s), javascript, data, file, blob, vbscript, intent or trellis). The json command's items are parsed by `SafeJSON` (256 KB, depth 10, 20,000 values, prototype keys refuse the link) and checked against an exact schema. Creating (add, add-project, json create, paste) needs a paired link provider's token or the URL token: providers are paired through a confirmation dialog (`trellis://pair`, one at a time, the name escaped and capped at 40), their 32-byte tokens (`crypto.getRandomValues`) are stored only as SHA-256 in device meta (never synced, exported or backed up), compared in constant time, expire after 7 to 365 days, can be revoked, are create-only, and are limited to 30 links a minute and 50 items a link; "Ask each time" (the default) shows every link's tasks before adding. update and json updates need the URL token, as before. Tasks a link adds are marked (activity `by: "link"`) so remote images in them wait for a click (`RTC.ext`) | `app/js/core/url-scheme.js`, `app/js/core/link-providers.js`; `app/test/link-providers.test.js` LPV-01…16, `app/test/link-providers.smoke.js` LPS-01…02 |
| Plug-ins | See section 6 | `app/js/integrations/plugins.js`, `app/js/integrations/issue-sources.js`, `app/js/integrations/plugin-packages.js` |
| Secrets in logs, toasts, backups, exports | The AI key and passphrase are never part of the data that is exported, backed up or synced (device-only storage). On top of that, the app learns its own credentials from its requests (Authorization / API-key headers, `?key=`), the AI key field, platform secret fields (their handlers register the typed value themselves, as they are defined after the redaction module loads) and the sync passphrase (in memory only), and redacts them and well-known key shapes (`sk-…`, `AIza…`, `tapi_` / `tcap_` / … Trellis tokens, `whsec_`, GitHub / GitLab / Slack tokens, `Bearer …`) from toasts, on-screen status messages, console output and the debug log | `app/js/security/redaction.js` §3, W11X-S08 |
| PWA treated as a native app | The installed web app (`TRELLIS_PLATFORM: "pwa"`) is a browser page; only Tauri / Capacitor (or the desktop / mobile builds) count as the native apps, so the direct server provider is offered in the PWA | `app/js/sync/server-on-web.js` `apps()` (same fix as `app/js/platform/web-push-settings.js`) |

| Window titles for check-ins (desktop, off by default) | `activity_start` (declared in build.rs, granted to the main window only) asks the person in a system dialog before a kind of work (mail, documents, calls) is watched for the first time, so page code alone cannot switch it on; switching it off forgets the consent. Every two seconds the native side reads the title of the window in front and drops it unless it is one of the allowed kinds; other titles and private browser windows never reach the page, nothing is written to disk or a log, and no window content is read. Loading the page stops the watcher. The page takes the event through the inbound boundary (`native.activity`), treats the title as untrusted text (the subject of an e-mail is written by someone else) holds it in memory only and forgets it with the answer, at the end of the day, or when the page closes: what is written says which kind of work it was, never the title, unless the person saves it as the name of a new task. The notification and the live region name no title. A page that was taken over could still read the titles of the kinds the person allowed while the option is on. | `desktop/src-tauri/src/activity.rs`, `front_window.rs`; `app/js/review/checkin-desktop.js`; CKW-xx |
| Native LibreOffice bridge (desktop) | `office_convert` (declared in build.rs, granted to the main window only) takes the raw ODF bytes and re-checks them before soffice runs: a stored `mimetype` first naming the expected kind, stored entries only, part names limited to content / styles / meta / manifest / pictures, no DTDs, scripts, event listeners, objects, forms, DDE, linked sections / tables / fonts / templates or formulas in any tag; the XML is checked by resolved namespace (aliased or re-bound prefixes, default namespaces, near-miss URIs, undeclared prefixes and namespaces Trellis doesn't write are refused), and every URI attribute (`*:href`, `text:url`, `xml:base`, `draw:engine`, external cell references, office schemes anywhere) may only name a package picture or (on links) http(s) / mailto; then soffice runs without a shell in a fresh 0700 temp directory with fixed names, a fresh macro-free profile without network content providers, an empty environment (proxies at a closed port), a 90 s timeout that kills its process group, and the directory removed. The app re-packs its file through `TrellisOdf.clean()` first. | `desktop/src-tauri/src/office.rs`, `app/js/platform/platform.js` |
| Injection through office exports | ODT / ODS / ODP / DOCX / XLSX are written by the app's own writers: every user string is XML-escaped (illegal XML characters dropped), links keep only http(s), mailto and #fragments, spreadsheet text is always a text cell (ODS `office:value-type="string"`, XLSX inline strings) and no formula is ever written, so `=`, `+`, `-`, `@` values stay text; web images in a page are linked, never fetched. | `app/lib/docmodel.js`, `app/lib/odf.js`, `app/lib/ooxml.js` |

### Client inbound boundary

Everything the client receives from outside its own code is checked at the point it arrives, by one validator, before any
handler acts on it: `app/lib/inbound.js` (`TrellisInbound`; named shapes for AI answers in `app/lib/inbound-schemas.js`,
loaded on first use; API in CONTRACT.md "Inbound boundary"). The rule is **allow-list, reject by default, fail closed**:

- A value matches its shape exactly or is refused whole. Objects are rebuilt from the keys the shape names (`extra: "drop"`
  for third-party answers that carry fields the app never reads, `"reject"` for Trellis's own messages), so prototypes,
  getters, class instances and unknown keys never cross. `__proto__` / `constructor` / `prototype` keys refuse the value
  (sync snapshots drop them instead, as before). Strings have no C0 / DEL control characters unless the shape says they are
  multi-line (tab, LF, CR) or a file / paste body (only NUL refused: file formats carry other controls as data); no unpaired
  surrogates; ids are NFC with no bidi controls. Depth, node count, total characters, list and map sizes are capped.
- URLs are parsed, not matched: allowed schemes (https only by default; loopback http only where a local server is
  expected), no embedded credentials, no controls or backslashes, optional origin / host allow-lists.
- A refused value is counted under its family (`TrellisInbound.stats()` / `recent()`: family, code, path, time; never the
  value, which may be private or hostile). The caller then does nothing (listeners), shows its generic fallback (a push shows
  the generic reminder text; a refused share field is empty) or reports a plain error (`bad_input`, `bad_file`, `bad_reply`).
- The JSON of every fetched answer (the sync server, GitHub, GitLab, Dropbox, Planka, photo search) is read with
  `TrellisInbound.answer`: 16 MiB (64 MiB for a file through the WebDAV relay), depth 64, no prototype keys. A list that can't be
  read is an error, never an empty list. `app/test/inbound-coverage.test.js` IBC-05 refuses `r.json()`.
- No pattern may take time that grows with the square of the text: `npm run lint:regex` refuses the shapes it knows and
  `app/test/regex-speed.test.js` times every pattern of the app and the server on texts made from its own parts. A /regex/ typed in
  a search is tried one start at a time against the clock (`app/test/search-regex.test.js`), because a saved search can come from
  someone else.
- The desktop app asks before it opens a bookmark's file or runs its command, and shows each argument apart. Text with line
  breaks or invisible characters, which could hide what is approved, is refused (`native13::shown_as_is`).
- If the validator is missing where it should be loaded, the code that needs it does not use the input (the push handler
  shows the generic reminder; the share target keeps no fields). The only optional use is the server's vendored copy of
  `app/js/integrations/sources.js`, which falls back to SafeJSON's limits.

| Entry | Check | Where |
| --- | --- | --- |
| Deep links (`trellis://`, `web+trellis:`), launch parameters, OAuth return | `deepLink` (scheme, parameter names, one value per name, id / route / size checks); launch parameters `LP` (and `LAUNCH_MAX` for a later launch into an open window) | `app/js/platform/platform-pure.js` `parseDeepLink`, `app/js/platform/platform.js` `handleLaunchParams`; `app/js/platform/pwa-plus.js` `launchURL` |
| Native bridge (Tauri events, Capacitor notification actions, the native queue, local API bodies) | per-event shapes (`NOTIF_ACTION`, `QUEUE_ITEM`); JSON through `TrellisInbound.json` | `app/js/platform/platform.js`, `app/js/platform/native-shell.js` |
| postMessage, service-worker messages, BroadcastChannel, `storage` events | `guard` / `accept` after the origin / frame-source check; signals whose payload is never read are allow-listed in the coverage test with the reason | `app/js/integrations/plugin-runner.js` (`CALL`), `app/js/io/export-zip.js`, `app/js/io/trello-handoff.js`, `app/js/security/applock.js`, `app/js/platform/pwa-sw.js`, `app/js/platform/web-push-settings.js` |
| Push and `notificationclick` | `PUSH`; addresses then limited to this origin or a subscribed sync server | `app/js/platform/web-push.js` |
| Share target | text fields ≤ 20,000 characters; files by `fileMeta`, type and total size | `app/js/platform/pwa-sw.js` `parseShare` |
| Address `#hash` (routes, `#task=`, `#join=`) | `route`, `id`, the join pattern | `app/js/core/main.js`, `app/js/tasks/interact.js`, `app/js/spaces/spaces.js` |
| Imported, dropped, pasted and opened files (the launch queue) and text | `fileText` (size, name, NUL / binary refused), `dragId`, `pasteText`; pasted HTML then goes through the sanitiser | importers, settings file, ZIP, whiteboard, notes, quick add, attachments |
| Sync pull, backups | `SNAPSHOT_IN` / `BACKUP_IN`: collections must be maps / lists of records, clocks numbers | `app/js/sync/sync.js` `parseSnapshot`, `app/js/io/importers.js` `backup` |
| Live channel, P2P frames | event names and event data (`EV_NAME`, `LIVE`); peer frames are bytes of at most one frame (`FRAME_IN`, `RECV`), then `lib/peer-proto.js` checks each message | `app/js/sync/live-push.js`, `app/js/spaces/live.js`, `app/js/spaces/peer-rtc.js`, `app/js/spaces/p2p-lan.js` |
| AI replies | per-provider shapes (`ai.openai`, `ai.anthropic`, `ai.gemini`, `ai.image` with https / base64 only, `ai.transcript`, `ai.models`) | `app/js/ai/ai-writer.js` `replyJSON`, `app/js/ai/voice-capture.js`, `app/js/platform/platform-ai.js` `aiText` |
| Integration answers, calendar feeds | `TrellisInbound.json` with a generic `any` shape (JSON-like, capped, no prototype keys); feeds as text without NUL, capped | `app/js/integrations/sources.js`, `app/js/integrations/issue-providers.js`, `app/js/calendar/ics-fetch.js` |

**Enforcement.** `app/test/inbound-coverage.test.js` scans `app/js` for listeners of outside data (`message`,
`onmessage`, `storage`, `hashchange`, `paste`, `drop`, `push`, `notificationclick`, native events, the launch queue) and
for the named entry functions, and fails when one neither calls the validator nor is on its commented allow-list. Unit
tests: `app/test/inbound.test.js`.

**Not covered yet (residual).** `app/js/core/url-scheme.js` (the web `?link=` and `trellis://` actions in the page) is being
rebuilt separately and does not call `TrellisInbound.deepLink` yet. Answers from the user's own sync server and the
first-party services Trellis calls (accounts, attachments, docs publishing, signalling, recovery, link titles) still use
SafeJSON's limits and per-field checks, not declared shapes. Integration answers get the generic shape, not one per
provider. Pasted HTML relies on DOMPurify and the sanitiser above, not on a shape.

#### Input never runs

Notes, imports, synced records, links, answers from other services and everything else that comes from outside is text. It is
shown, never run. Renderers escape it and the sanitiser cleans rich text (the rows above); under both lies one rule that does
not depend on a renderer being right, because the browser applies it wherever text would become code
(`require-trusted-types-for 'script'` in the page's, the server's and the desktop shell's policy; `app/js/security/no-code.js`):

| Where | What is let through |
| --- | --- |
| HTML written into the page | the same markup without scripts, `on…` handlers, `srcdoc`, script links, `<base>` and `<meta http-equiv>`; markup that holds none of these is not changed |
| Text as a script (`eval`, string timers, `on…` attributes, script text) | nothing |
| Script and worker addresses | the app's own script files and the pinned library files; a `blob:` only when the app's own code made it with `NoCode.codeUrl` |
| A whole document in a frame (HTML preview, AI mock-up, plug-in) | only through `NoCode.frame`, which refuses a frame that is not sandboxed or could reach this page |

The page's policy allows the plug-in loader by its hash, so its text would run wherever it was planted; it now does nothing
outside a sandboxed frame. Pages written for the person to keep (HTML export, slides) carry a policy without scripts.

What runs on purpose, and who decides: a plug-in's code, in its own sandboxed frame, after the person added and allowed that
exact code on this device (section 6); a speech runtime the person chose, checked by its SHA-256; a project bookmark's
command, in the desktop app, when this computer or a linked one signed it ("Signed bookmarks" below) and after a question
that shows the exact command each time. None of them starts from a note.
A browser without Trusted Types (before Safari 26 and Firefox 148) keeps the other layers: the CSP without inline scripts and
`eval`, the sanitiser and the DOM safety net.
Tests: `app/test/no-code.smoke.js`, `app/test/no-code.test.js`, `app/test/csp-hashes.test.js`, `app/test/fuzz-sanitizer.smoke.js`.

#### Signed bookmarks

A project bookmark can hold a file path or a command for the desktop app, and bookmarks sync, so their text may come from
anyone who can write to the library (a stolen sync token, a member of a shared space, a hijacked page). The desktop shell
therefore opens one only if this computer, or one the person linked to it, signed exactly that text
(`desktop/src-tauri/src/signed_marks.rs`, `app/js/projects/bookmark-link.js`):

| Point | How |
| --- | --- |
| Key | Ed25519, one per computer, made on first use, in the system's keychain under a service name no page command reads. It never leaves the shell; without a usable keychain nothing is signed or opened |
| Signing | `bookmark_sign` shows the target in a native question, then signs the bookmark's id, kind and target, each with its length in front. A hijacked page can ask, but the person sees what it asks for |
| Opening | `bookmark_open` checks the signature in the shell, then asks again with the exact target and the name of the computer it was added on. No signature, changed text, another bookmark's signature or an unknown computer: refused, with no way round |
| Linking | Each computer trusts only keys its person confirmed. Commit, answer, reveal through the synced library, then the same six digits on both screens, each in a native question. Whoever swaps a key on the way must commit before seeing the other nonce, so the digits match once in a million tries, and each try is a question on the screen |
| The list | `linked-computers.json`, signed by the computer's own key: a list something else wrote counts as empty. Removing a computer stops its bookmarks on this one only |

What it does not do: a signature says where a bookmark was typed, not that it is safe; whoever controls a linked computer, or
runs programs as the person there, can sign with its key. A task's file link or attachment (`attachment_open_path`) is not
signed: it opens documents and folders only, never a program, after its own question. Bookmarks added in a browser or on a
phone are not signed and do not open. Tests: `signed_marks.rs` (signatures, linking, a key swapped on the way, the list),
`app/test/bookmark-link.smoke.js`, `app/test/wave5-big.smoke.js` W5B-S08, `app/test/no-code.test.js` NCU-04.

#### Known senders

A message's shape says nothing about who sent it, so each channel also names its senders, in code, and refuses anyone else
before it reads the message. A channel that is not in the list takes nothing.

| Channel | Who may send | Enforced by |
| --- | --- | --- |
| Service worker, `message` | a page inside the app's own folder (a shared host can serve other apps from the same origin) | `app/src/lib/inbound.js` `SENDERS`, "page" |
| Page, service-worker messages | this app's service worker | `SENDERS`, "worker" |
| BroadcastChannel (changed records, lock, encryption switched, Trello sign-in) | a page of this origin; the browser names no sender, so a message only makes the tab read its own storage again, lock or reload, and a Trello token is taken only by the tab that started the sign-in | `SENDERS`, "tab"; `trello-handoff.js` `waiting` |
| Plug-in calls; the web clipper | the running plug-in's own frame; the window that opened the clipper, with its nonce | `plugin-runner.js`, `export-zip.js` |
| Workers | the page that started them (the browser gives nobody else the port) | the browser |
| Desktop events | the shell, to the main window by name; the capture window may emit nothing and hands over its text with one command | `desktop/src-tauri/capabilities/`, `SENDERS`, "shell" |
| Message bus between server processes | the roles named for the topic (`from` in `server/src/bus/topics.js`): only the control node announces a new map, only a server queues mail, webhooks and pushes, a proxy publishes nothing | `server/src/bus/index.js`, when sending and, from the signed envelope, when receiving |
| The app's data store and security stages | the named origins; the named files | `app/js/core/store.js`, `Pipes.claimSecurity` |

What this does not do: another page of the same origin can post on a BroadcastChannel (it can also read the app's storage, so
host the app on an origin of its own), and a server process that holds `TRELLIS_BUS_KEY` can name any role in its envelopes.
Tests: `app/test/known-senders.test.js`, `server/test/bus-core.test.js` BC-04 and BC-13, `scripts/build-web.test.js`.

### Data safety

| Problem | Fix | Where |
| --- | --- | --- |
| A permanent delete that never went to the Trash came back (the merge keeps a live copy edited within 30 s of a delete) | `purgeTask` and `AppflowyPages.purge` on a never-trashed record stamp its tombstone just past the delete window after this device's newest operation on it: every copy this device saw loses, a later edit elsewhere still wins | `app/js/core/core-tasks.js` `purgeStamp` / `purgeTask`, `app/js/notes/pages.js` `purge`, W11X-S10 |
| The restore summary counted only tasks, projects and areas | Pages and slip-box notes are counted too | `app/js/io/importers.js` `backup`, `app/js/review/flows.js`, W11X-S11 |

### App lock (PIN or passphrase)

`app/js/security/applock.js`, `app/lib/applock.js`; formats in app/CONTRACT.md "App lock"; tests LK-01…13, LKU-01…04, W13N-03b,
W10I-U01b, server PRE-03. Encryption at rest, asked for at the first start: `app/js/security/atrest-setup.js`, `atrest.js`,
`atrest-side.js`, `app/lib/atrest.js`; app/CONTRACT.md "Encryption at rest"; tests ARD-01…07, AR5-01…15, ARU-01…08, ARS-01…07
(below, "Encrypted at rest").

What it is: a **privacy screen**, and, with a passphrase and encryption at rest (the default the first start offers), the way
to the encrypted data as well. While the page is locked nothing of the library is
drawn or left in the DOM, the window title is neutral, notifications carry no task text, and the app's shortcuts do nothing; it
opens locked, locks after the chosen idle time and (by default) when the page is hidden. The App lock section in Settings says
so in one line: the lock hides Trellis on this device but doesn't encrypt data on disk, and sync and backups keep running while
it is locked.

| It protects against | It does not protect against |
| --- | --- |
| Someone picking up an unlocked device or an open tab and reading or changing tasks through the app | Anyone who can read the browser profile or disk: tasks, pages and files stay **unencrypted** in localStorage / IndexedDB, exactly as without a lock |
| Shoulder-surfing of the window title, the screen or a notification while the app is locked | Developer tools, extensions or other scripts on the same origin: they can read the data or simply delete the lock record from localStorage |
| Guessing the PIN through the lock screen: three free attempts, then 15 s doubling per attempt up to one hour, and the counter survives a reload | Offline guessing: a 4–6 digit PIN is a tiny search space; the PBKDF2-SHA256 hash (600,000 iterations, 16-byte salt) only slows each guess. A passphrase is much stronger |
| Notification previews: in-page notifications, reminders the native shells schedule, and Web Push from the sync server (private previews, and the service worker's own check of the lock) | OS reminders scheduled before the lock was set until they are rescheduled; a push sent by a sync server that ignores the private-previews preference to a browser whose service worker could not read the lock flag (no IndexedDB in the worker) |
| **Encrypted at rest** (asked for at the first start; passphrase locks only): a copy of the browser profile or disk, a stolen powered-off device, a backup of the profile folder: tasks, projects, pages, settings, the op log, automatic backups, page history and large attachments are AES-256-GCM ciphertext under a data key that only the passphrase unwraps (or the lock's passkey, through its WebAuthn PRF output, once the passphrase has enrolled it) | Script running in the unlocked page (it sees the plaintext); a weak passphrase (offline guessing costs one PBKDF2-SHA256 run of 600,000 iterations per guess); what stays plain (record ids and counts, sizes, device meta outside the vault, the AI chat history, folder backups; see below); a device taken while unlocked |

Decisions:
- **The PIN does not gate decryption.** The existing at-rest encryption protects other things: the sync passphrase (section 5)
  encrypts what leaves the device, and the secrets vault (`app/js/security/secrets-and-allowlists.js`) seals tokens with a non-extractable device key.
  Neither encrypts the local library, so tying the PIN to them would add no protection for the data on this device and would make
  a forgotten PIN lose sync access too. The lock and the sync passphrase stay separate; the lock is per device and never synced.
- **Forgotten PIN = erase this device.** There is no recovery path that bypasses the PIN in the app (it would make the lock
  pointless against the "picked-up device" threat). "Forgot it?" warns, then erases every Trellis store of the origin on this
  device and reloads; synced copies elsewhere remain, so setting up sync again brings the data back. Anyone with the device can do
  this, which is accepted: it destroys the local copy, it does not reveal it.
- Background sync keeps running while locked (records are written, not drawn), so a locked device stays current; so do
  scheduled backups.
- **Push notifications while locked show generic text** (owner decision). Setting, changing or removing the lock re-sends this
  device's push subscription with a private-previews preference (`prefs.private`) and the generic words in its language; the
  sync server then builds that device's Web Push from no task data: title "Trellis", body "You have a reminder." (no title,
  notes or time; `server/src/push-hooks.js` `pushReminders`). The preference goes to every server the subscription was turned on
  with (each with its own workspace's token), not to whichever server the open workspace uses. As a second layer the page stores a lock flag in IndexedDB
  (`trellis-lockflag`) that the service worker reads on every push and, while it says locked, rewrites any task text to the
  generic text, in the notification and in its stored data (`app/js/platform/web-push.js`); a flag it cannot read counts as
  locked (fail closed). Residual: the server still holds
  the library (it builds reminders from it); a device whose subscription could not be re-sent (offline, no server) relies on the
  service-worker layer until its next start.
- **Notification actions stay while locked** (owner decision 3). Complete and Snooze remain on a locked device's notifications:
  they post to the per-reminder action URL without opening the app or showing task text. Anyone holding the locked device can
  complete or snooze the reminder they see, which the owner accepted for convenience.
- Review round 19: no app listener sees keys, clipboard events or drops while locked (a window capture guard that runs before
  the keyboard presets' own window listener); a locked tab never opens because its lock record vanished (erased or removed in
  another tab: it reloads, writing nothing back after an erase); Lock now locks every tab; the desktop tray tooltip shows no task
  titles while locked.
- **Encrypted by default** (owner decision). At the first start, before the quick tour, a dialog asks for a passphrase (12
  characters or more, the strength rules of section 5, a box to tick that it was saved), sets it as the app lock (after 15
  minutes without use; not each time the page is hidden, which would ask for it at every switch of window) and encrypts. Going
  without is possible but has to be confirmed on a page that says who can then read the data. Escape is no answer: the
  question returns at the next start. The answer stays on this device (`trellis-atrest-ask-v1`). Settings → App lock shows
  "Not encrypted" with a button until encryption is on. A device with a passphrase lock but plain data is asked for that
  passphrase; one with a PIN lock is not asked (Settings explains). If encrypting fails the new lock is taken away again and
  the data stays as it was. Residual: what was written before the answer was plain on the disk for that time, and deleted
  storage can sometimes be recovered from a disk. The dialog does not open under browser automation (`navigator.webdriver`),
  like the quick tour; that only leaves the question unasked, it never turns encryption off.
- **Encrypted at rest** (also Settings → App lock → "Encrypt this device's data with the lock passphrase"). Only a
  passphrase lock can turn it on: a PIN of 4–12 digits has at most 10^12 values and an attacker holding the disk tries each
  offline at the cost of one PBKDF2 run, so the section explains that and refuses. A random 256-bit AES-GCM data key is wrapped
  by a key derived from the passphrase (PBKDF2-SHA256, 600,000 iterations, 16-byte salt; the record names its KDF, so a
  memory-hard KDF such as Argon2id can be added as `AtRestCore.KDFS.argon2id` without a format change). The library moves to
  the IndexedDB database `trellis-atrest` as sealed records bound to their collection and id (AES-GCM associated data), the
  plain copies are erased, and the side stores are sealed (automatic backups, page history, large attachment chunks; and, in
  `app/js/security/atrest-side.js`, AI chats, the notifications inbox, calendar feeds kept for offline use, link previews,
  recent items, mentions seen and the debug log) or kept
  in memory only (recovery snapshots, the Taskwarrior undo journal). The storage seam is the backend choice
  (`TrellisStorage.choose`): nothing loads before unlock, so before unlock sync is refused (`locked`), no reminder fires from
  the page and no backup runs; OS-scheduled reminders and Web Push already carry generic text while a lock is set, and push
  needs no plaintext on the device. Locking reloads the page so the key and the plaintext leave memory. Turning it on and off
  is crash-safe: a state field in the wrap record says which copy is authoritative, the other is written and read back
  before one record write commits, and a start after a crash keeps the whole copy (AR5-04). A forgotten passphrase means
  "Forgot it? → Erase": there is no recovery key. Changing the passphrase re-wraps the same data key; turning it off writes
  the plain stores back and deletes `trellis-atrest`. Unlock of 10,000 tasks in headless Chromium: about 1.5 s to ready (85 ms
  derivation, 0.75 s opening records); turning it on for 10,000 tasks about 2 s.
  **What stays plain, and why:** record ids, record counts and sizes (IndexedDB keys; hiding them would need padding and an
  index of its own); device meta (sync settings, op-log and delta bookkeeping, tombstones: read synchronously at start, before
  unlock; its credentials are sealed by the secrets vault); the lock record's hash and the wrap record (they must be read to
  unlock); display settings and pictures set as list backgrounds; files shared to the installed web app until they are added
  (its service worker stores them and has no key; for the same reason it is given no calendars to fetch while encryption is
  on); the slip-box and Obsidian links (their databases hold only a handle to the folder; the notes are the files in the
  folder the user chose, which Trellis does not encrypt); a folder backup and
  downloaded backups or exports (the user chose where they go); a live Markdown folder; the names (never values) in
  `trellis-vault-native`. In the desktop and mobile apps the same applies to their local IndexedDB backend.
  **Passkey unlock with encryption at rest** (tests ARU-07, ARU-08, AR5-11, AR5-12): the lock's passkey can open the sealed
  data only through a key it derives, never by skipping the derivation. Enrolment needs the current passphrase (Settings →
  App lock: adding a passkey while encryption is on, or "Let the passkey open it" for a passkey added before): the page makes
  a fresh 32-byte PRF input, asks for an assertion that evaluates the WebAuthn PRF extension (`prf.eval.first`), opens the
  data key with the passphrase and wraps the same key a second time under `HKDF-SHA256(PRF output, salt = the PRF input,
  info "trellis-atrest-v1|prf-kek")` (AES-GCM key wrap, associated data bound to the credential id). The wrap record keeps
  it next to the passphrase wrap: `wraps: [{kind: "prf", id, salt, iv, ct}]`, no PRF output or other secret. "Use passkey" on
  the sealed lock screen asks for an assertion with the stored PRF input, checks it as below, derives the KEK from the
  output and unwraps the data key; a damaged wrap, another authenticator, a cancelled or unverified assertion opens nothing.
  The passphrase wrap stays as the fallback. Consistency: a new passphrase re-wraps the same data key, so the passkey wrap
  stays valid and is kept; removing the passkey removes its wrap; turning encryption off deletes the record and every wrap
  (turning it on again makes a new data key, so the passkey is enrolled again). Where the browser or authenticator gives no
  PRF output, the passkey is still added for the screen, no wrap is written, and "Use passkey" stays hidden while the data
  is sealed (Settings says so). Residual: anyone holding the device and passing its user verification (fingerprint, face or
  device PIN) opens the data, as the passphrase does; the PRF secret lives in the authenticator, so offline guessing of
  the wrap is not possible. Biometrics in the native shells (no plugin ships) stay hidden while the data is sealed.
- **Passkey unlock** (round 10, FULL-MINDWTR 302; tests R10C-06, LKU-05). Where the browser has a user-verifying platform
  authenticator (Touch ID / Face ID, Windows Hello, an Android screen lock; a secure page: https or localhost), Settings can add a
  WebAuthn passkey next to the PIN or passphrase, after the current one is typed (adding a way in is a change to the lock). The
  lock record keeps the credential id and its public key (SPKI, ES256 or RS256), never a secret. "Use passkey" on the lock screen
  asks the authenticator with `userVerification: "required"` and a fresh 32-byte challenge, and the page checks the assertion
  itself: client data type, challenge and origin, the RP id hash, the user-present and user-verified flags, and the signature over
  authenticatorData ‖ SHA-256(clientDataJSON) with the stored key. **Without encryption at rest the passkey only gates the
  screen**, exactly as the PIN does: there is no at-rest key for it to unwrap (see the first decision above). With encryption
  at rest on, it also has to unwrap the data key through its PRF output ("Passkey unlock with encryption at rest" above),
  and without such a wrap it is hidden while the data is sealed. The PIN or passphrase keeps working (a lost device authenticator does not lock anyone out); "Forgot it?" is
  unchanged; removing the lock removes the passkey. Same residual as the PIN: anything that can run script on the origin or edit
  its storage can delete the record, and a passkey adds no protection against that; the authenticator's own attempt limits apply
  to it instead of the PIN back-off.


### Places on tags and the Nearby list (G14)

A tag can carry a place, `settings.tagMeta[tag].place = {lat, lng, r}`, and the Nearby page lists the available tasks of
tags whose place is around the device (js/projects/places.js, the "places" Lazy group of js/projects/tags.js). A place
is personal and can reveal where someone lives or works, so the feature is built privacy-first:

- **Off by default.** Settings → Choose how Trellis works → Features → Nearby (`featPlaces`). While it is off the code does
  not load, the sidebar entry and the tag details' Place… button are hidden, and nothing reads the position.
- **The position is read only while the app is open.** It is read with `watchPosition` only while the Nearby page is on
  screen and the tab is visible, and the watch stops when the person leaves the page or hides the tab. It is also read once
  when the person clicks "Use my current location" in the place editor. Trellis asks the browser only on that click or on
  "Show what's nearby", unless the browser already granted permission. There is no background tracking, no geofencing, no
  notification and no location history.
- **The position never leaves memory.** It is not written to localStorage, IndexedDB, the settings, the activity log or
  diagnostics, and it is never synced or sent. Only a place the person saves on a tag is stored.
- **No third-party map or geocoding.** A place is typed or pasted: "lat, lng", a `geo:` URI or a maps link that contains
  coordinates. Only the link's text is read and nothing is fetched. The preview is an SVG drawn on the device. The CSP is
  unchanged.
- **Strict validation.** Coordinates must be plain decimals in range (latitude -90 to 90, longitude -180 to 180, rounded to
  6 decimals). The radius must be whole metres from 25 to 50,000. A stored place is read only through `Places.valid`, so a
  malformed or hostile value from another device or a tampered server is ignored. Only numbers reach the SVG, and every
  text is escaped.

**Where a place goes.** It syncs with the rest of `tagMeta` (settings group "tags") to the person's own devices: sealed when
end-to-end sync encryption is on, readable by their own sync server otherwise, like any other tag field. It is in the
person's own full backup. It is **not** exposed to other people:
- A shared space's sync carries records only. Personal settings (`SYNC_KEYS`, `tagMeta` among them) are neither sent nor
  applied there, so space members never see a member's places.
- A guest on a project (G11) reads only the server's fixed guest fields (`guestTask`: title, notes, status, dates,
  comments). These include no tags and no settings.
- A published view, form or page, and its standalone HTML export, show tag names only, never `tagMeta`.
- The settings file (Settings → Data, for sharing a setup with others) refuses `tagMeta` (js/io/settings-file.js
  `LIBRARY`).
- The plug-in API's `tags.tree` returns names and nesting only.
Tests: app/test/places.test.js (parsing and validation), app/test/places.smoke.js (off by default, the editor's validation,
Nearby with a fake position, permission denied, no outside requests, a place synced but absent from a published copy, the
settings file and a space's sync).

## 5. End-to-end sync encryption

Code: `app/js/sync/sync.js` (`Keyring`, `encryptText`, `openEnvelope`, `runServerSync`, `runFileSync`, `SyncEnc`). Review result and
changes in wave 11:

| Property | Before (≤ 41aa02e) | Now |
| --- | --- | --- |
| Cipher | AES-256-GCM, WebCrypto | unchanged |
| KDF | PBKDF2-SHA256, 310 000 iterations (OWASP 2021 level; OWASP 2023 suggests 600 000), random 16-byte salt per sync space | unchanged default (raising it would lock out devices on older versions); iterations now read from the envelope, validated as an integer in 310 000 … 10 000 000 (no silent clamp of huge values, CRY-04); a device derives a separate key for another iteration count (`salt#iterations` key ids). **Package l-crypto (2.0.0-beta.1):** new salts use **Argon2id** m = 64 MiB (65,536 KiB), t = 3, p = 1 (RFC 9106 section 4's second recommended setting with one lane, since WebAssembly runs one thread; above OWASP's 19 MiB / 2 passes), stored as `kdf: {name: "argon2id", m, t, p}` and bound into the associated data `[format, v, "argon2id", m, t, p, salt, iv]` (v3 adds node, seq). Read side: exactly those four keys, integers in m 19,456 … 262,144 KiB, t 2 … 8, p 1 … 4, else refused, never clamped (a hostile server cannot make a device allocate gigabytes). Library: hash-wasm 4.12.0 `argon2.umd.min.js` (MIT, WebAssembly embedded), pinned with its SHA-384 (`scripts/build-web.js` VENDOR, `server/scripts/vendor.js`), loaded on the first derivation only (`app/lib/kdf.js`). The page runs it in a same-origin worker (`app/js/sync/kdf-worker.js`): the page's CSP has no `wasm-unsafe-eval`, and the UI keeps running (measured 0.26–0.32 s in headless Chromium, 0.23–0.42 s in Node). Fallbacks: the main thread (vendor copy, then the CDN pin with SRI), then `kdf_unavailable`: new salts then use PBKDF2 at **600,000** iterations (`ENC_ITER_NEW`, the interim default) and Argon2id data says it cannot be opened on this device. **Migration:** PBKDF2 envelopes still open (key ids `salt` / `salt#iterations`; Argon2id keys are `salt#argon2id:m:t:p`). When the passphrase is given (unlock, turning encryption on) while the write key is PBKDF2, the device prepares an Argon2id key under a new salt and moves to it at its next write, once the passphrase proved right (compared with the held key, or it opened data); the old salt is retired and the key generation goes up by one, so every other device follows (below). Older versions read an Argon2id envelope as `bad_file` "key-derivation settings Trellis doesn't accept" and never write over it: server sync stops before its push, delta sync stops, file sync lists the file as skipped and still writes its own (`app/test/key-derivation.test.js` LCR-05, the base commit's `sync.js`). The `trellis` CLI reads and writes both (`server/src/cli/envelope.js`, stored key `encKey {salt, kdf | iterations, key}`); a stored key for a salt the library left gives a clear message to set the passphrase once (`--store-key` keeps the new key). The recovery phrase is the passphrase, so it follows the same path; its sign-in token stays HKDF (128 bits of entropy). The app lock keeps PBKDF2-SHA256 600,000 (package l-atrest owns that derivation; a documented exception); new lock passphrases follow the strength rules |
| Nonce | 96-bit random IV per encryption | unchanged (random IVs are safe far beyond the number of sync writes a key sees) |
| Header integrity | format, version, salt, IV and KDF outside the authenticated data (CRY-04) | v2 envelopes bind `[format, v, kdf.name, kdf.hash, kdf.iterations, salt, iv]` as AES-GCM associated data |
| Writer metadata | none | inside the ciphertext: `{deviceId, savedAt, ctr}`, `ctr` a monotonic counter per writing device; the server sees no device id |
| Plaintext injection (CRY-01, High; round 2 CRY-R2-01, High) | `decode()` returned any non-envelope text, so a server or files provider could serve a plain snapshot that was merged and re-encrypted. Round 1 kept one exception, the first sync after turning encryption on (`migrate`), which a server could abuse to inject or delete records, and keep open by failing the push | with encryption on, plain data from the server or a folder is **never** merged, the first sync included (`plaintext_rejected`). What a device migrates is its own local state, which every sync uploads anyway; server sync drops a plain server copy and replaces it with the sealed copy (If-Match), with a toast unless it is the first pull after turning encryption on (the `migrate` flag now only silences that expected warning and ends after one pull); file sync skips plain files, lists them and shows a toast. Other devices keep their data and add it when they turn encryption on with the same passphrase (they read the sealed copy, merge their local state, write it back sealed). The message no longer suggests turning encryption off and on |
| Rollback / replay | not detected | the highest `ctr` seen per writer is kept on the device, with the IV of the envelope that carried it; an older envelope from the same writer, or a different envelope with the same counter (CRY-R2-02), is refused (`rollback`, visible error); once a v2 envelope was seen, v1 envelopes (no counter) are refused the same way. Turning encryption off keeps the salt and this state (`seen`, `seenIv`, `ctr`, `seenV2`), so after turning it on again with the same passphrase an old sealed copy can't be replayed (CRY-R2-01) |
| Backward compatibility | v1 | v1 envelopes still decrypt on a device that never saw v2; the server accepts both |
| Presence leak (CRY-02) | live presence sent task id, start time, device id and device name in clear | with E2E on: an opaque device id (derived from the device id and the salt) and only "tracking yes/no"; the details travel in the encrypted snapshot (`app/js/tasks/attachments-server.js` `wireDevice`) |
| Download size (CRY-03) | none: a hostile server could crash the client | sync texts over 50 MB (`TrellisSync.setMaxBytes`) and snapshots over 200 000 records are refused before parsing; the HTTP client (`maxBytes`, default 50 MB) and WebDAV reads check `Content-Length` and stop while streaming |
| Salt choice (CRY-R2-03, Low) | a device without a salt adopted the salt the server's envelope named (unauthenticated) as its writing salt, and kept it even when the sync failed: a server could give every victim one salt and crack weak passphrases with one precomputed dictionary | a device makes its own random salt; a salt named by the sync data is only used to try to read. It joins another salt only after an envelope under it opened (proof the salt came from a device with the passphrase) and only while it has written nothing under its own; the joined salt is saved on the device (`syncEnc.salt`) only once a write under it succeeded. Joining an existing library therefore still ends with one shared salt |
| Attachment blobs (CRY-R2-04, Medium) | large-attachment blobs went to the server in the clear, named by the SHA-256 of the file (the server could read them and confirm a known file) | with encryption on, a blob is sealed before upload: AES-256-GCM under a key derived from the sync key (HKDF-SHA256, info `trellis-blob-enc-v1`), IV = HMAC-SHA256(key derived with info `trellis-blob-iv-v1`, file)[0..12], body `TRB1` + IV + ciphertext; it is named by the SHA-256 of that body (the server's hash check is unchanged). The attachment record carries `blobEnc: {v: 1, salt}` inside the sealed snapshot. Nothing uploads while encryption is on but locked. Blobs uploaded with encryption off (no `blobEnc`) download as before, checked against their plain SHA-256; a plain body under a sealed record is refused (`app/js/sync/sync.js` `sealBlob` / `openBlob`, `app/js/tasks/attachments-server.js`) |
| Future timestamps in the client merge (server round 2 SRV2-01/02 follow-up) | the device merge used raw times, so with E2E or file sync (no server to clamp) one far-future `updatedAt`, tombstone, `savedAt` or settings stamp won every merge for ever | `mergeSnapshots` clamps every time more than 5 minutes ahead to now on both sides first (record times incl. ISO strings and `tsdAt`, tombstones, `savedAt`, `settingsMeta`, settings tombstones, settings item `updatedAt`, page block stamps), like `server/src/merge.js`; a device's own far-future tombstones are re-sent clamped; a far-future `savedAt` never wins the file-sync device pick (`clampFuture`) |
| Key rotation | only by turning encryption off (plain data on the server for a moment) and on | Settings → Sync → "Change sync passphrase" (`SyncEnc.rotate`): a new salt and key, used from the next write; keys for older salts stay so older data still opens; other devices ask for the new passphrase when they meet the new salt. **Package l-crypto: complete rotation.** The current write key's **generation** (`gen`, an integer) and the salts it replaced (`retired`, up to 32) are sealed in the meta of every envelope and batch, so the server cannot change them. A rotation (or an Argon2id upgrade) writes generation n + 1 and retires the old salt. A device that opens data under a salt it is not writing with and whose sealed generation is higher (ties: the greater salt string, so devices converge) **follows**: it writes only under that salt from then on, retires its old one, seals the whole snapshot again (meta `deltaSnap`) and re-registers its device credential keeping the other devices (Hooks `"syncEnc:switched"`, `rekeyKeep`). A retired salt is never written or followed again, a lower generation never moves the write key (a server replaying older data gets `rollback` or a read-only open), and a `retired` list is taken only from data sealed under the device's current write key (an old key's holder cannot retire the new salt). Older keys stay read-only; Settings → Sync shows how many and when one last opened data, with **"Forget old keys"** (two clicks): afterwards data under them says `bad_file` "sealed with an older key that this device has forgotten". New passphrases (and the app lock's passphrase, not its PIN): at least **12 characters**, not one of the 10,000 most common passwords (zxcvbn list, MIT), no e-mail address and no name Trellis knows (workspaces, this device, the sync and WebDAV hosts, e-mail addresses in settings), and an estimate of at least 40 bits; a strength meter and "Generate a passphrase" (six recovery-phrase words, about 66 bits); existing shorter passphrases still unlock (`app/lib/pass-strength.js`, `app/js/security/pass-ui.js`, Lazy group `passcheck`). Tests: `app/test/key-derivation.test.js` LCR-01…09, `app/test/key-derivation.smoke.js` LCS-01…04, `server/test/cli-encrypted.test.js` CLI-E-06…08 |
| Delta sync, encrypted (sealed batches; `app/js/sync/sync.js` `sealBatch` / `openBatch`, `app/js/sync/sync-delta.js` `encSync`, `server/src/delta.js`) | — | with encryption on, delta sync never sends a plain entry: each device's changes since its last batch (the whole records its op log names, purges, settings keys) are sealed as one **envelope v3** `{format, v: 3, kdf, salt, iv, data, node, seq}` under the same key as the snapshot. `node` (the device's HLC node id, 10 random characters) and `seq` (its own batch count, kept across relays) are in clear so the server can store and relay batches by node and seq, and they are AES-GCM associated data with the header; inside: `{node, seq, prev, vector}` + payload, `prev` = the IV of the sender's previous batch, `vector` = what it had applied. The server stores and hands out batches without merging (it cannot read them), refuses another envelope under a used seq or a seq that does not follow on (`409 seq_conflict`), accepts the very same envelope again (a lost answer), and never accepts a batch under another node's name. A device opening a batch refuses: a plain object (`plaintext_rejected`), a seq at or below the last one applied from that node or carried by an authenticated snapshot (`replay`, the very same envelope again is skipped), a seq past the next one (`gap`: a dropped batch; two batches of one device reordered show the same way), a batch that does not authenticate (`tampered`: moved to another node or seq, changed), a batch whose `prev` is not its predecessor's IV (`fork`), and an answer in which a later batch of any device says its sender had applied a batch of another device the server did not deliver (`withheld`). The server's coverage vector for a snapshot without a complete sealed vector is only a claim (R6-03, section 7). The state (`bseq`, `bprev`, `bpend`, `bseen`, `bseenIv`) is kept with the rest of the replay state and survives turning encryption off and on. Compaction: a device uploads a fresh sealed snapshot whose sealed meta carries the vector of batches it covers (`PUT /v1/data?vector=` tells the server, which drops those batches; it never accepts more coverage than it holds), so a device that falls back to the snapshot takes the coverage from the authenticated snapshot, not from the server. Tests: app/test/sync-delta-enc.test.js (DE-01…11, a hostile server simulated by changing its answers), server/test/delta.test.js (DS-15…18) |

**What still leaks to the sync provider with E2E on:** the size of the encrypted snapshot and of attachments, when and how often
devices write, the number of device files (file providers name them `trellis-sync-<deviceId>.json`), with delta sync the size of
each sealed batch, the HLC node id of the device that sent it and its batch count (so the number of devices and how often each
syncs, as before, but per batch), the salt and KDF
parameters, client IP addresses, and the "tracking yes/no" bit. Large-attachment blobs uploaded while encryption is on are
sealed, but their size, when they are uploaded, and whether two attachments are the same file (deterministic sealing, so
the server stores a file once) still show. Files the server took before encryption was turned on, or under an
older key (large attachments, page versions, voice notes sent to `/v1/capture`), are sealed again after a sync
(app/js/tasks/attachments-reseal.js): by the device that attached them at once, by any other after a day; the old copy is
deleted three days later, so it stays readable on the server until then (reseal-plain.smoke.js RSP-01). Smaller
attachments kept inside task records travel in the sealed snapshot. Files put on the server directly through the REST
attachments API and that no record names as above are not covered by E2E. When a library becomes encrypted the server also
drops the webhook events still waiting, which held task titles and notes (e2e-leftovers.test.js ELO-01). Backups made
before then keep what they held.

**What E2E does not protect against:** a provider that withholds data or serves the newest copy it has to some devices only
(denial of service, not forgery): the counter catches an older or different copy from a writer the device has seen, and
since the freshness signals (below) a server that keeps serving the latest copy it chose to keep (freeze), or hides one
device's writes, is noticed within the warning threshold (3 days by default) when the conditions below hold; but it cannot
be prevented, and an old genuine copy from a writer this device has never seen is still taken (first contact has nothing to
compare with), so a deletion made on an isolated device can be hidden until that device's own copy arrives; a compromised device; a weak passphrase (new passphrases need 12 characters and pass a
blocklist and strength estimate since package l-crypto, but passphrases set before keep working, and a person can still
choose a guessable one that passes).

**Withholding and freezing: freshness signals** (code: `js/sync/freshness.js`, the keyring hook `onFresh` in
`js/sync/sync.js`, the heartbeat batch in `js/sync/sync-delta.js`; formats in app/CONTRACT.md "Freshness signals"; tests
test/sync-freshness.test.js SFR-xx, test/sync-freshness.smoke.js SFS-xx). A server or a man in the middle can hide newer
data from a device; without a signal that is indistinguishable from nobody having written anything. Each device now keeps,
on the device only (meta `syncFresh`):

| Signal | Source and rule |
| --- | --- |
| Last confirmed write per device | Only what the library's own keyring opened and authenticated: a v2 envelope's sealed `{deviceId, ctr}` after the rollback checks, and the sealed mark `fr = {v, d, s, n, c, p, k}` every envelope and sealed batch now carries (writer's device id, its server device id, name, a counter = max(last + 1, now) on its clock, when it last pulled, and the newest counters it holds for up to 32 other devices: relayed, still sealed, shown as "passed on by another of your devices"). A mark whose `d` differs from its envelope's sealed `deviceId` is ignored; a counter more than a day ahead is refused. Shared spaces' and direct-sync keyrings do not feed it. The server's words never count |
| The server's claim | GET /v1/devices (only with a device credential of its own, at most every min(6 h, threshold / 3)): each `lastSeenAt` aged against the list's own entry for this device (stamped at that request), so the server's clock is not trusted either. Kept apart and shown as "server says last seen"; matched to a device only through the server id in that device's sealed mark |
| Heartbeat | A device that wrote nothing acknowledged for threshold / 3 (at most 12 h) seals an empty batch with its mark at its next delta sync (a few hundred bytes; it merges nothing, its key space is the device's own node stream, so it can't conflict). A snapshot exchange writes at every sync anyway. No extra request: it rides the sync the device makes anyway, inside the server's rate limits |
| Direct sync | With a direct-sync group open, each active peer's last contact this device verified with that peer's own key (a batch or a signed HAVE, js/spaces/peer-sync.js) is listed too (display only; direct sync has its own withheld checks, section 5c) |
| "silent" warning | The server says device X synced within the threshold, yet the newest authenticated write or heartbeat from X is older than its claim by more than the threshold (or, for a device listed for longer than the threshold, none ever arrived) |
| "frozen" warning | No fresh server list (another provider, or no credential): a device whose marks arrived at least every 2 × heartbeat stays at one counter for longer than the threshold while this device synced 3+ times over at least half of it |
| "own" warning | Another device's sealed mark says it pulled more than margin (threshold / 6, at most 1 h) after one of this device's acknowledged writes, yet holds an older counter for this device: the write never reached it (with If-Match on every upload, an honest server can't produce this) |

The warnings are quiet lines in Settings → Sync's status area, each dismissible per incident (an incident is the device and
the evidence it was raised on; newer evidence that is still stale raises a new one); Settings → Sync → "Last confirmed
writes" lists every device with a lock (confirmed end to end) or a cloud (the server's word only) and the threshold (1, 3,
7 or 14 days). Without sync encryption nothing is authenticated: the section says the times are the server's word, and no
warning is raised. Nothing leaves the device but the mark inside channels that were already sealed. Residual: first contact
(an old copy from a device never heard from); a device that is genuinely off looks the same as a withheld one ("frozen"
says so, "silent" needs the server to claim activity, which a server hiding data may simply stop doing: a server that also
hides the device from its device list leaves only "frozen" and "own"); devices on older versions write no mark (their
envelopes still count by their sealed counter, but they relay nothing and can't be matched to the server's list, and a
chain through one can raise "own"); clock skew beyond the margin; signals take up to the threshold to appear; a device
locked behind its passphrase is reported "silent" while it signs in (the warning names that possibility); everything is
detection, not prevention.

**Keys remembered on the device** ("Remember on this device", wave L). The remembered sync keys (device meta `syncEncKeys`)
are never stored raw: on the web they are sealed in the secrets vault (AES-GCM under a non-extractable key kept in the
IndexedDB database `trellis-vault`; localStorage holds only ciphertext), and in the desktop and mobile apps they live in the OS
keychain / secure storage (Tauri `secret_*`, Capacitor: `SecureStorage` on Android, `SecureStoragePlugin` on iPhone and iPad, entry `vault:meta:[ws:<id>:]syncEncKeys`). The
same holds for this device's sync-server token and device credential (`w5dServer` `token`, `devCred`, `devGuid`), the delta
node key (`deltaNodeKey.key`) and Plane pull-request tokens (vault `plx:<project>`, moved from plain localStorage at the first
start). A copy of the profile without the IndexedDB key cannot open them (AR4-02); "Forget" removes the sealed copy and the
keychain entry (AR4-04, AR4-05); backups, exports, recovery snapshots and sync snapshots never carry them. Residual: script running in
the page can use the keys (non-extractable stops copying them out, not using them); a browser without IndexedDB / WebCrypto
keeps them in memory only, so they are not remembered there.

**End-to-end encryption by default for remote providers** (package e2e-default; code `app/js/sync/sync.js` `SyncE2E`,
`app/js/sync/sync-settings.js`, `app/js/sync/e2e-setup.js`). Before, encryption was optional and off until someone turned it on,
so whoever could break TLS on the path (a TLS-terminating proxy, a corporate CA, a rogue certificate) or ran the provider saw
and could change the sync data. Now:

- **Which providers.** Remote: a sync server whose address is not this device (`selfhosted-web`, `selfhosted`; loopback is
  `localhost`, `*.localhost`, 127.0.0.0/8, `::1`), a WebDAV folder (same rule), Dropbox, OneDrive, Google Drive and the
  claude.ai connector to a server. Not covered, so unchanged: the folder provider (a folder on this device; whatever syncs that
  folder is outside Trellis), a loopback server, direct device-to-device sync (its own encryption, section 5c) and provider ids
  Trellis does not know (a plug-in's). A server on the local network (192.168.x, a `.local` name) counts as remote: it is
  another machine, and TLS to it is the kind most often intercepted or left unchecked.
- **Setup.** The first sync to a remote destination is held before anything is sent (Hooks `"sync:before"`, before device
  registration; error `e2e_choice`) and a dialog asks for a sync passphrase: the strength rules of package l-crypto, a
  confirmation, Generate, "Remember on this device" as before; "This library already has a sync passphrase" takes an existing
  one without the rules (older passphrases keep working). A new passphrase over a location already sealed under another one is
  refused (the data does not open), encryption is turned off again on that device and the dialog asks for the library's
  passphrase, so a second device cannot fork the library under a new key by mistake.
- **Skipping** needs the secondary action "Continue without end-to-end encryption" and a confirmation saying who can then read
  and change the data (the provider, and anyone who breaks or intercepts the connection, for example a TLS-inspecting proxy or
  a forged certificate). It is recorded for that destination (provider and address) in device meta `e2eChoice`, never synced,
  so another server or WebDAV folder asks again, and the app does not ask again at each start. Escape or a click outside is not
  a choice.
- **Existing plain syncs** keep working: the same dialog is offered once by itself (it never holds the sync); Escape brings it
  back at the next start, the confirmed "Keep syncing without end-to-end encryption" ends it. The marker "Not end-to-end
  encrypted" stays in the shell's sync label and in Settings → Sync while a remote destination is not encrypted, whatever was
  chosen; it opens the same flow and nothing opens by itself after the choice. Plain shared spaces on a remote server show the
  same marker on their screen, and creating a space on a remote server has "End-to-end encrypted" ticked by default.
- **Other devices.** A device that joins a library already sealed is asked for the passphrase (the dialog, or Settings → Sync
  once a sync found the location sealed); when one device turns encryption on, the server refuses the others' plain uploads
  (`409 encrypted`; file providers: the sealed files do not open), their next sync stops with "The sync data is encrypted…",
  marks the location sealed (`remoteSealed`, now also for file providers) and the marker asks for the passphrase.
- **Nothing leaves the device.** The passphrase and the keys stay in the existing flow (`SyncEnc.enable`, derivation on the
  device); the recorded choice holds a destination name and times, no secret; there is no telemetry.
- **What the skip path means.** The data on such a destination is protected only by TLS and by the provider's own access
  control, exactly as every sync was before. With E2E on, the server's task API, capture, calendar feed and connector search
  still stop working (unchanged trade-off, said in the dialog for servers). Tests: `app/test/e2e-default.test.js` E2D-01…05,
  `app/test/e2e-default.smoke.js` E2S-01…07 (a local server served as `https://trellis-remote.test` through a Playwright
  route, `app/test/e2e-lib.js`).

### Signed key changes (the library's sync key)

The generation rule above stops a server: it cannot forge a sealed number. It did not stop someone who knows an **old
passphrase** and can write to the sync location. They could seal data under a new salt, with a key from that old
passphrase and a higher generation; a device on which the old passphrase was typed once followed it, wrote its library
under a key they know, and never followed the real key again. Changing the passphrase on a timer does not help: a
change was authenticated only by a key made from a passphrase.

**The rule now** (`app/js/sync/sync-rot.js`; the gate is `cfg.mayFollow` in `Keyring.learn`, `app/js/sync/sync.js`): a
device follows a new write key only when the change is **signed by a device it trusts**.

- Every device has a signing key (`app/js/spaces/identity.js`: ECDSA P-256, not extractable, in IndexedDB). Its
  fingerprint is shown in Settings → Sync.
- The device that changes the key (Change sync passphrase, or the move to Argon2id) signs a record: old salt, new
  salt, new generation, its public key and name, and the fingerprints it trusts. The last three records are sealed in
  the mark of everything the devices write (`fr.rot`, next to the freshness mark of `app/js/sync/freshness.js`).
- A device trusts a fingerprint in four ways only: its own; the ones the approving device handed over when it was
  paired (in the pairing box, authenticated by the compared code, §5d); the signer and the signers list of a change it
  followed; a signer the person confirmed on this device. A key is never trusted because data names it.
- Data under a new salt with a higher generation is used only once a record for **exactly that salt and generation**
  verifies with a trusted signer (a sealed generation far above the signed one is refused, so a device can no longer
  be frozen that way). Until then the sync stops with a message and nothing sealed under that salt is merged.
- No record, or an unknown signer: Settings → Sync asks once, with the signer's name and fingerprint to compare on
  the other device. **Use the new key** trusts the signer; **Ignore it** refuses that salt for good.

**Files after a key change** (`app/js/tasks/attachments-reseal.js`). A large attachment's server copy is sealed under a
key made from the sync key of the time. After a key change the device that attached the file seals it again under
the new key and uploads it (any other device does so a day later if it is still under an old key); the record then
names the new copy. The old copy is deleted from the server three days later, once no record names it, so a device
that was offline can still fetch it meanwhile.

**Residual.**

- A device set up by typing the passphrase (or before this version) trusts no other device, so it asks at the first
  key change it meets; the person's comparison of the fingerprint is the check. Pair devices (§5d) to avoid the
  question. An older app version follows by generation alone, as before.
- A device that joins a library for the first time takes the key its passphrase opens.
- Someone with an old passphrase and write access can still make devices ask, and a device that ignores their key
  cannot use what the location holds until an honest device writes again: denial of service, not disclosure.
- The first data written after the automatic move to Argon2id can go out before its record is signed; a device that
  meets it asks, and reads the record from the next write.
- Data already sealed under a retired key stays readable with that key until every device has written again and
  "Forget old keys" was used; a file's old server copy for three days. A file attached before sync encryption was
  turned on stays a plain server copy.

Tests: `app/test/sync-rot.test.js` ROT-01 to ROT-06, `app/test/sync-rot.smoke.js` RTS-01 to RTS-04,
`app/test/device-pairing.smoke.js` JDS-02 (a paired device trusts the approver).

### 5a. Device identity, signed batches and the signed roster (foundation for P2P sync and E2E spaces)

Code: `app/js/spaces/identity.js`, `app/js/sync/sync.js` (Keyring `channel()`, `sealBatch4` / `openBatch4`), `app/lib/roster.js`
(vendored to the server, which verifies e2e spaces' roster ops with it since step S8). docs/P2P-MULTIUSER-PLAN.md step P1;
formats in app/CONTRACT.md "Identity, envelope v4 and the signed roster". End-to-end encrypted spaces (5b) are the first
transport wired to them; without such a space they add no attack surface.

| Property | Choice and reason |
| --- | --- |
| Algorithms | ECDSA P-256 / SHA-256 for signatures, ECDH P-256 for wrapping, HKDF-SHA256, AES-256-GCM: available in WebCrypto in every browser and WebView Trellis ships in (WKWebView, Android WebView, WebView2) and in node:crypto for the server. Ed25519 / X25519 can be added later as a second `alg`. Signatures are IEEE P1363 (r‖s, 64 bytes), WebCrypto's format, which node:crypto verifies with `dsaEncoding: "ieee-p1363"` |
| Private keys (WEB-03, SUP-05) | generated non-extractable, stored as CryptoKey objects in IndexedDB (`trellis-identity`), never in localStorage, meta, backups or sync. Script running in the app's origin can use them while it runs (same-origin script is game over, as before) but cannot copy them to another machine |
| Fingerprint (kid) | base32 of SHA-256(SPKI(sign) ‖ SPKI(dh)), 26 characters = 130 bits: a second-preimage on a chosen kid costs about 2^130. Keys are self-certifying: a roster op naming a kid with keys whose fingerprint differs is refused, so one kid has one key everywhere |
| Key wrapping | HPKE base mode as RFC 9180 defines it, done by the hpke-js library (`@hpke/core`, joined into `app/lib/hpke.js`; the primitives are Web Crypto's and the device's private key stays non-extractable): DHKEM(P-256, HKDF-SHA256), HKDF-SHA256, AES-256-GCM, info `trellis-wrap-v2`, with the caller's context as associated data (e.g. space, epoch, member, kid), so a wrap for one epoch or space does not open as another and cannot be re-targeted to another recipient. Wraps made before 2.0 (`w1`, our own HPKE-style construction over the same primitives) still open; none is written |
| Envelope v4 | the sender's signature covers the clear header (format, v, channel, epoch, IV, node, seq, kid) and SHA-256 of the ciphertext; the header is also the AES-GCM associated data. Closes "any key holder can forge any node's batch" for the new channels: a group-key holder can still read, but a batch opens only if its kid is in the roster, the node belongs to that kid (the R6-01 class, without trusting a server), the signature verifies, and replay / gap / fork per node pass. Checks run cheapest first, the roster before any crypto, the signature before decryption |
| Channel isolation | each channel (`p2p:<gid>`, `space:<id>`) has its own seq stream, replay state and keys; the channel id is signed and bound, so a batch moved to another channel or to the v3 relay is refused, and v4 never touches the v3 state (`bseq`, `bseen` …) |
| Replay state (CRY-R2-02, SYNC-02) | v3's rule per channel: a seq at or below the last applied (or anchored) is `replay` unless it is the very same envelope; a seq past the next is `gap` (a fresh channel expects seq 1: never empty-and-permissive); a `prev` that is not the previous IV is `fork`. `anchor()` takes positions only from authenticated sources and never lowers them |
| Removal | `remove {kid, cutoff}`: the removed key's batches past `cutoff[node]` are refused even under an old epoch (nodes the cutoff does not name: nothing more), so a removed device is stopped mid-stream without trusting relays; its later roster ops are ignored; `rotate` gives the remaining keys a new epoch key |
| Roster integrity | every op is signed by its author; the linear order is a deterministic function of the op set (topological, then signer precedence owner > admin > others, then HLC, then id), and an op applies only if its signer held the role at its place, so every device computes the same roster and a member cannot raise its own role, add members, or rotate. Precedence before HLC means a backdated op by a lower role still loses to a concurrent op of a higher role. The genesis is pinned at pairing / join, so a second genesis made by anyone else is ignored |
| Parsing (R4-01, R4 / R5 prototype lessons, CRY-03) | roster ops: depth checked on the raw text before `JSON.parse`, 64 KB per op, 32 parents, 32 nodes per key, 2,000 ops, 500 keys, strict field lists; state in Maps; JSON maps read through validated own keys (`__proto__` refused, `constructor` an ordinary node). Envelopes: flat with known fields only, `maxSyncBytes` cap, sealed meta pruned to the depth bound, vector trimmed to roster nodes (R6-02) |

### 5b. End-to-end encrypted shared spaces (step S8)

(Step S11 with P8: the code spaces share with direct sync was reviewed with step P7a's changes; nothing here changed, and a
full red-team round of the space paths is still open: docs/P2P-MULTIUSER-PLAN.md "P8 / S11 status".)

Code: `server/src/space-e2e.js`, `app/js/spaces/spaces-e2e.js` (loaded on demand with `lib/roster.js` and `js/spaces/identity.js` once a
device holds or creates such a space), formats in app/CONTRACT.md "End-to-end encrypted spaces"; fixes Anytype audit item B9.
Plain spaces and personal libraries are unchanged, and nothing of it loads without an e2e space.

| Threat | Control |
| --- | --- |
| Server reads the space | Records travel only as envelope v4 batches and v4 snapshots under the space key `K_s`; comments as sealed ops; live presence, cursors (whiteboard pointers and selections included, step S9: js/spaces/live-board.js sends through the same sealed path), ops and sync answers sealed with `HKDF(K_s, "trellis-live-v1")`, the server keeping no presence for e2e spaces (CRY-02). The server sees ciphertext sizes, timing, who posts, member names and roles and the space's name; a whiteboard pointer adds a timing signal (up to one sealed message per 60 ms while a member moves over a board, one per 10 s while it stays open), so the server can tell that a member is active on something, not where or on which record (`app/test/edgeless-live.smoke.js` ELV-01 inspects every post) |
| Server adds a member | Roster ops are signed and the roster is pinned to the genesis id carried in the invite link (or made on the creating device): a forged add, or a whole other roster, is ignored or refused. Approve mode: the members screen shows the joiner's fingerprint to compare out of band. Link mode: an admin's device adds a link member only with a join proof (HMAC under a key derived from the link's `k_inv`, bound to `[spaceId, epoch, kid, invite tag, role]`), which neither the server nor any member can make (R14-08: it was keyed on `K_s`, which every member holds; the admin's device keeps `k_inv` in its invite record), only for the current epoch and only for an invite that device made and keeps a record of, with that record's role (also sealed in the invite wrap); a rotation drops and revokes pending link invites, so a removed member's old key mints nothing (red team R13-02/03) |
| Back-dated or concurrent roster ops (R13-01, R14-01/02/03/11) | Authority comes from an op's causal past: a removal or role change applies only if its signer held the role in the roster its ancestors give; a removal wins over every op of the removed key it does not descend from, a demotion or transfer over the demoted key's concurrent management ops, except that mutually concurrent removals (or a ring of them) all apply, and a key let in concurrently with its adder's removal cannot remove that remover. The revocations are recomputed each round from what the previous round applied (16 rounds at most); a roster that does not settle is refused (the server answers `409 roster_diverged`, a device refuses it and never stores the ops that would make it so). A rotation's wrap counts only for a member whose add it descends from. HLCs only order: an op stamped no later than a parent is ordered just past it (rosters written at 089888a keep their members). A removed admin (or P2P device) cannot get back in, nor take over by removing its remover on old parents: at worst both are removed (R15: a P2P group's admin key, the genesis, is removed by no other key, like a space's owner). R15 (info): a revoked removal or demotion still holds in the causal past of ops that did not see what revoked it, so a removed key's op never becomes valid through a revocation its signer had not seen; random histories with several admins settle (0 of 3,000 in the red team's fuzzing; a crafted odd cycle of adds by removed admins is still refused as `diverged`) |
| Roster flooding (R15-01/03) | Every roster op is verified when it arrives (signature, self-certifying key, pinned genesis) and never stored otherwise; an op whose signer nobody let in waits in a 256-op memory pool, never stored, gossiped, persisted or used as a parent; only keys an owner or admin (or a key they made admin) let in can sign stored ops, so a member cannot make sock keys; `heads()` names applied ops only, at most 32, so a signer folds many heads in step by step. A signer holds at most 64 stored ops (an admin 600; the owner none) and posts at most 24 a day to the server (an admin 200); past the 2,000-op limit the owner's remove, rotate and checkpoint still go in (128 more). The owner's checkpoint (an owner-signed snapshot of the roster on every head, with the chain of transfers from the genesis to the owner) becomes the root: what came before it, or concurrently, is fenced off and pruned, so a busy space never freezes; a device that holds the history takes it only if it states exactly the roster that history gives and its signer was the owner there; a device that never saw the history checks the owner chain. R16-02: a signer's budget never splits the stored sets (an op an admin's op names is taken past it), and a removal is signed on heads without its target's ops. R16-01: a checkpoint whose past is held only in part is refused; each device keeps what it has seen of the roster (root, n, owner, the ops applied) and refuses a served roster that leaves out an op it saw applied, goes back to an earlier root, or swaps in a checkpoint it cannot verify from history unless the owner it knew signed it (or handed over in its owner chain). R16-08: the server checks the daily budget before verifying anything, verifies the stored roster once per space, and limits a member's refused roster requests to 20 a minute. R16-07: the server takes a checkpoint only once every active member's device speaks the protocol that knows checkpoints (an older device would see the space as its genesis alone); a device that meets an operation type it does not know shows "update the app". R17-01: that protocol version is signed in the device's HAVE, taken by the server only from a statement it verified and never lowered, and the gate waits at most 14 days from the first checkpoint it held, so one member cannot block the roster's compaction for good (trade-off: a device left more than that on a release before R16 sees the space as its genesis alone after the checkpoint) |
| Server lies in its member list (R13-09) | The members screen and every management action come from the verified roster (key, roster name, fingerprint, also in the confirm step); the server's list only maps a key to a member id for display |
| Server swaps key wraps | Anyone can wrap a key to a device's public key, so a device opens a wrap only if the verified roster holds that exact wrap for its kid, signed by an admin (`genesis.wrap`, `add.wrap`, `rotate.wraps`). The one unsigned source is the link invite's `keyWrap`, authenticated with `k_inv`, which never reaches the server |
| Replay, reordering, withholding, moved batches | Per-node seq, prev-IV chain and, since R13, a hash link (`ph`: SHA-256 of the previous batch's signature) and sealed vectors per channel (v3's rules, F-B), node ↔ kid binding from the roster (R6-01 without trusting the server), signatures over header and ciphertext. A withheld batch is detected when a later batch names it; a whole-stream freeze (the server answering nothing new) is not distinguishable from silence (the freshness signals of section 5 cover the personal library, not spaces) |
| Censorship by snapshot vector (R13-05) | A sealed snapshot vouches only for its writer's own nodes; another member's position is a claim with a chain point `{seq, iv}`, used as the position to fetch from only while the relay's HAVE holds that far, dropped when the node's next batch does not follow it, and dropped when it is past every position the authenticated batches of an answer name for that node while those show batches this device lacks (R14-10: a false claim and an inflated HAVE no longer hide a member; the withheld check then runs on the authenticated position) (P2P: within the producer's signed HAVE, used only when the following batch chains; SNAP only after SNAPW) |
| Roster fork, stale epoch (R13-10) | Batches and snapshots seal the writer's roster heads and epoch: a batch under an epoch its writer knew was replaced is refused; one sealed on a stale roster is taken with a visible warning and refused once the rotation is 48 h old on the reader; a device that sees signed data under an epoch its roster lacks stops sealing and says so, when the data is an owner's or admin's (R14-04: an editor's claim is kept with its signer and shown, never stops anyone, and goes when the editor is removed or an admin's later batch shows no newer roster; R15: only members who may write count; R17-03: members' claims never stop anyone however many — two editors no longer stop every device, the owner's included — and the server refuses data sealed under an epoch its roster has not reached; trade-off: a device shown an old roster keeps sealing until an owner's or admin's data under the new epoch reaches it). R15-06: such a batch holds only its writer's node (the rest of the sync goes on, the held batch names its signer); R16-10: it stays held, without its position taken, however long the roster lacks that epoch (a server that withholds a rotation only delays those batches; a member who seals under a made-up epoch holds only her own node until she is removed); R17-02: that holds within two epochs of the reader's roster (a rotation it may not have read yet); a batch under an epoch further on is its writer's bad batch, held for the 48-h grace period then skipped, so it no longer freezes her node for tombstone collection or leaves a lasting warning (a server that hides three or more rotations for 48 h makes those batches drop) |
| Snapshot rollback or forgery | v4 snapshots are signed by an active editor or above and carry a per-writer counter; an older counter, or the same counter with another IV, is refused. A removed or demoted writer's snapshot is not used; an admin's device re-seals its own copy in its place |
| Removed member | `remove {kid, cutoff}` plus `rotate` to epoch + 1 wrapped to the others only; its token is revoked at once (the server stops serving it even old ciphertext); its batches past the cutoff are skipped by every member, even under the old key it still holds; the cutoff is a chain point (seq, IV, signature hash of the last batch the remover applied), so it cannot rewrite batches up to the cutoff for members that had not received them (R13-06); its genuine batches before the cutoff are taken once their hash chain reaches the pinned batch, across as many relay answers as that takes, with one check per batch (R14-06/07). It keeps what it already synced and any old-epoch ciphertext it copied |
| Org removal re-key (hosted accounts) | The server cannot sign a roster op or hold a key, so it does what it can without them: it revokes the removed member's token at once (it gets nothing more, old ciphertext included), marks the space and lists the revoked kids in `rekey` for every member (a visible line on the members screen), and pings members over live; an owner's or admin's device that opens the space removes each listed kid its role may remove (an owner's device for admins) and rotates, as an admin's removal does. Inherent remainder: until such a device comes online, the other members keep sealing new changes under the old epoch key, which the removed person still holds, so anything they copy from elsewhere (another member's device, an old backup) in that window is readable to them; the server can make an admin's device remove a key it lists as revoked (it could already deny that member service), never add one, raise a role or read anything | `src/spaces.js` `removeLibraryMembers`, `src/space-e2e.js` `rekeyDue`, `app/js/spaces/spaces-e2e.js` `maintain`, `server/test/spaces-e2e.test.js` SE2-09 |
| Commenter or viewer writing | The server refuses their batches and snapshots (role gate); members also skip a batch whose signer the roster does not give editor or above, and apply a comment op only to that record's comments, only to the signer's own items, with a counter above the last taken |
| Batch from a non-member | A batch whose signer the signed member list does not hold (`unknown_signer`) is dropped — its content ignored and its place passed, as a removed or demoted member's batch is — so one such batch in the relay never stops the space's sync. Its signer owns no member position, so passing the place loses no member's own data. Integrity failures on a member's own node (`node_not_owned`, `bad_signature`, `tampered`) are still refused, not passed (above) | `app/js/spaces/spaces-e2e.js` `openBatch`, `app/js/sync/sync-channels.js`, `app/test/e2e-spaces-hostile.smoke.js` R13S-05 |
| Editor forging or replaying comments (R13-04, R14-05) | Every comment item is signed by its author's key, with a version its author raises at every change, and checked whenever a batch or snapshot is opened; a deletion is a signed tombstone (in the record's `cmtGone`, or the sealed delete op). An item that does not verify, or is older than the version or tombstone the reader has seen, is replaced by the reader's own copy or dropped; an author member id must be the signer's own. The free-text author label is the signer's own word. R15-02: the versions seen are bounded per signer (1,500 a key), entries of records still on the device are kept before others, and one batch records at most 100 new tombstones of one key, so a member's flood of her own tombstones evicts only her own entries |
| Live channel downgrade or injection (R13-08) | Whether a space is e2e comes from the device's own record, never the server's hello; non-sealed presence, cursor, op, sync and leave events and hello's peers are dropped in an e2e space; nothing is sent in clear (a message that cannot be sealed is not sent); replay counters are kept per key across reloads, apart for signed and unsigned messages (R14-09: a spoofed unsigned presence cannot make a member's signed edits look like replays) |
| Plaintext REST writes (R13-07) | Member tokens get `409 encrypted` from the REST and search routes of an e2e space |
| Hostile member content | Same render guards as plain spaces (remote images held, sanitisers, budgets, `CSS.escape`); sealed live messages are validated after opening like plain ones (live-text ops, each a Yjs update, re-checked by js/spaces/live-edit.js with `TrellisLiveText.validOp`: only plain text of the block, within the limits) |
| Resource exhaustion | Roster: 2,000 ops (plus the owner's 128-op reserve), 64 KB each (a checkpoint 512 KB), depth checked before parsing, 16 ops per POST, per-signer limits and daily budgets (R15-03), checkpoints; comment log: last 2,000 ops, 16 KB each; comment versions bounded per signer (R15-02); live: 4 KB per message and the R9 rate limits; snapshots: `maxSyncBytes` |

**Attribution among editors is advisory.** A batch's sender is authenticated, but batches carry whole records, so a
relaying editor's batch legitimately contains other members' edits; a field clock's node, `createdBy` and "edited by" in
an e2e space are claims, not proofs (per-field signatures are out of scope). Roster changes, comment items and the sender
of each batch are authenticated.

**E2E is only as strong as the served code.** A device runs whatever JavaScript it loaded. When the sync server also serves
the app (`TRELLIS_SYNC_WEB_DIR`; invite links use `location.origin`), a hostile server can serve a changed app that sends
keys or plaintext away, and no check inside the app can catch that. Install the app from a source you trust (the desktop or
mobile builds, or a web host other than the sync server); the e2e note on the create, join and members screens says so.
Publishing an item of an e2e space uploads a readable copy (an explicit tick, never re-published by itself).

Residual (red team R13): a hostile server can still fork the roster view (show one member a roster without a removal) AND
hide every signed batch and snapshot of the newer epoch from that member; its writes then stay readable by the removed
member until it sees newer data, and the others are warned (and refuse it after the grace period) only when they receive
those writes; a link invite made by one admin's device auto-admits only on that device; old (`i1`/`p1`) link joiners wait
for a person; a removed P2P device's batches before its cutoff are not chain-walked by peers (kept unapplied); comment
author labels are the signer's words.

Residual (red team R14): a removed key can still remove its remover by signing on old parents (mutually concurrent removals both apply: neither takes over, and the group's other admins carry on; R15: not when the remover is a P2P group's admin key, which no other key removes); someone holding member keys can craft a roster that does not settle, which every device and the server refuse to store (an attacker that already serves the ops can only make the roster refused on devices that accept them unchecked: none here); comment version tracking is per device (a newer version or tombstone withheld from a device that never saw it is not detected); a P2P batch's chain is still not walked by peers (P2P cutoffs are seq-only). Not done: the signed freshness beacon suggested for the R13-10 residual (owner or admin devices signing `{spaceId, epoch, rosterHeads, at}` at most daily, members sealing only while holding one under 72 h old). It does not fit cleanly: members would stop writing whenever no owner or admin device has opened the space for three days (a common case for small spaces), it needs a new server route and storage per admin, and the newer-epoch half is already covered: an owner's or admin's signed batch or snapshot under an epoch a member lacks stops that member sealing (R14-04). The fork window of the R13 residual above stays.

Residual (red team R15): a checkpoint is trusted on the owner's signature by a device that never saw the history before it (a new member: since R16-01, only a device with no record of the roster at all; one that saw it accepts a checkpoint it cannot verify only from the owner it knew): a hostile server colluding with a former owner that is the genesis key (it transferred ownership away) could show such a device a checkpoint restating the roster, which every device that holds the history refuses (and the honest server never stores); a checkpoint keeps the wraps of the two newest epochs only, so a device that restarts after it cannot open batches or snapshots sealed under older epochs (admins reseal the space's copy at each rotation); an op made concurrently with a checkpoint is fenced off and must be made again (the server answers `409 roster_conflict`); per-signer limits count stored ops, so an admin that made 600 roster ops waits for the owner's next checkpoint (the owner's device makes one at 1,000 ops); a P2P roster's ops past a checkpoint that a peer has not pruned yet travel again until it does. The P2P group's admin key can be neither rotated nor removed: a device that remembers it (now a choice at creation, off by default) can change the roster for as long as the group exists; the remedy is a new group.

Residual (S8): the server can withhold everything, and can serve a colluding removed member old-epoch ciphertext it kept;
an admin (or a stolen admin device) can add keys, remove and rotate; a link invite gives the key to whoever holds the link
before it expires or is used up (the UI says so); a demoted or removed editor's batches that reached the relay before the
change are skipped by devices that learn of the change first, so those edits can be lost; a removed writer's last
snapshot is not read, so what only it held is lost unless another member synced it; tombstones are collected by the P5
watermark over signed HAVEs relayed through the server (5c "Tombstone collection"; the relay stores them opaquely, takes
only a member's own for its space, and members verify each against the roster; R16-04: in a file of their own, written
only when a statement moves, never by rewriting the relay log), and a member stale for 90 days can bring
back what it held (no snapshot-first rule in spaces); large task attachments go to the uploader's own server's blob store, not under the space key (chat attachments are sealed under it since wave G, below); channel keys
are kept in memory and re-derived from the signed wraps at each start.

Residual (P1): a P2P group admin or a space owner can do anything the roster allows (add keys, remove, rotate), and a key
that held "remember admin" on a stolen device can too (docs/P2P-MULTIUSER-PLAN.md 1.5); concurrent ops of equal precedence
are ordered by their signers' HLC, which a signer chooses (since R14 this decides only order-dependent details, such as the first claim of a node or which of two concurrent rotations takes the next epoch, never whether a removal applies); the channel keys live in memory only in this step (the step that
wires a transport decides where they are kept); a removed key keeps whatever it already read; per-field attribution among
writers of one channel is not verifiable (batches carry whole records).

### 5b′. Collaboration inside shared spaces (round "collab")

Chat, mention notices and pushes to members (server/src/space-collab.js, app/js/spaces/collab.js) add no new trust: every
route sits behind the default-deny gate (viewers read the chat and their own inbox; commenters and up post and notify;
nobody reads another member's notices or registers another member's push device), is re-checked under the space lock and is
rate limited per member token. In an end-to-end space chat operations and notices are sealed and signed by the member's
device key ("box"), so the server keeps only who wrote to whom and when, which addressed sealed live messages already
show (chat attachments are sealed with the space key and stored under opaque names since wave G: section "Wave G, package collab" below); pushes to such members carry generic words only, and so do pushes to a device with an app lock (private previews).
Member text is rendered through `esc()` only. Sharing a project copies it into the space as new records (no record ever
changes workspace in place), so the isolation of 5b and of plain spaces is unchanged.

### 5b″. Page shares, guests and project roles (round 10, package "collab")

Code: `server/src/space-share.js`, the scope rules in `server/src/space-content.js`, the `GUEST` list and `scoped` entries in
`server/src/space-authz.js`, the per-record check of live editing messages in `server/src/live.js`; the device side
`app/js/spaces/share-ui.js` and `recRank` in `app/js/spaces/spaces.js`. Tests: `server/test/space-share.test.js` (SH-01…07),
`server/test/space-authz.test.js` (SA-02 now covers the guest role), `app/test/r10-collab.smoke.js` R10C-02/03. Plain spaces only:
an end-to-end encrypted space refuses shares, project roles and guest invites with 409 (the server cannot read its pages or
projects, so it could not enforce them).

| Threat | Control |
| --- | --- |
| A guest reads the rest of the space | The guest role is not ranked: the gate's `GUEST` list is its whole surface (the space's name and its own entry, `…/shared`, `…/shared/:pid`, comments, leaving), default deny; no `/v1/data`, delta, REST, search, attachments, live channel, chat, inbox or member list. `…/shared/:pid` answers 404 for a page not shared with it (no oracle between "missing" and "not yours"); the answer carries only the page's title, body, comments and the names of the comments' authors |
| A guest or member writes beyond its level | Every write path checks the effective rank on the record (space role, replaced by the project role, raised by a page share): delta pushes, PUT /v1/data and REST after the merge (only what changes counts, before and after: moving a task into or out of a project is checked on both sides; purges too), comments (commenter), live `op` / `sync` messages (editor on the record they name), the shared-page PUT (edit); synced settings need the space's editor role; 403 `scope_forbidden`. Grants are read from space.json at check time (under the namespace lock), so a removed grant applies to requests in flight |
| A lowered editor relays edits through others | Live editing messages on a record it may not edit are refused by the server, so other members' open editors never take them in and push them under their own clocks |
| Privilege escalation through grants | Only admins and the owner set shares and project roles (the gate), never for admins or the owner; a project role is at most editor, so it never grants member management, invites, publishing or space settings (those keep their space-role entries); guests get page shares only; removal, leaving and a change to guest drop the grants in the same write |
| Shared-page writes forging attribution | The server writes the page itself with the member's own node (field clocks, body blocks, `modifiedBy`), like a comment; the `base` check refuses a write over a newer version (409 with the current page) |
| Limits | 2,000 shared pages and 2,000 projects with roles per space, 50 entries each; guest invites follow the invite limits (one use by default from the page dialog) |

Residual: reads are narrowed only by restricted projects (5b‴ below; a member with a viewer project role reads the project);
a guest's comment
author names include members' names; chat attachments (round 10) live in the space's attachment store readable by every member,
are uploaded only by editors and up, and are not offered in end-to-end spaces (they would be stored unsealed).

### 5b‴. Restricted projects: the read side of project roles (deferred-items wave, package "d-collab")

Code: `viewOf`, `hiddenKeys`, `recHidden`, `filterSnapshot` in `server/src/space-share.js`; the view on the request context
(`server/src/spaces.js` authorize, `hiddenFor`, `canSee`, `blindTo`, `hiddenOf`); the filters in `server/src/service.js`
(getData, getPlain, putData `stripHidden`, mutate `hideAside`, the member's epoch and ETag), `server/src/delta.js` (pulls, pushes,
`wanted`, `hide`), `server/src/handlers/attachments.js` (`attachmentSeen`), `server/src/space-collab.js` (chat references, notices, inbox),
`server/src/live.js` (per-record fan-out) and the 404 of `server/src/space-content.js` scopeRecord; the device side
`hideRecords` in `app/js/spaces/spaces.js`, `env.hide` in `app/js/sync/sync-delta.js`, the dialog in `app/js/spaces/share-ui.js`.
Tests: `server/test/space-restricted.test.js` RP-01…07 (every read path), `app/test/restricted-projects.smoke.js` DCOL-01 (three people on a
real server). Plain spaces only.

Who sees what: a project is hidden from a member with the project role "none", and from every member below admin without a role
on it when the project is restricted. Admins and the owner see everything; guests keep seeing only their shared pages. Hidden with
the project: its tasks and pages (a page explicitly shared with the member stays visible), subtasks of hidden tasks in any project,
child pages of hidden pages.

| Threat | Control |
| --- | --- |
| A member reads a hidden project's content through a full pull, REST, search or the shared-page route | The member's view filters the snapshot every read uses (`getData` / `getPlain`): the records are absent, single reads answer 404 as for a missing record, search finds nothing; the copy is marked `scoped` and its ETag carries the view's signature (no 304 serves a copy from another view) |
| ...through a delta pull | Ops of hidden records are left out (no patch, no whole record, no `wanted` copy); the answer carries no digest of the full library; a record that moved out of sight is named in `hide` (its id only, never its content; with its hidden subtasks / child pages); the epoch a member is told is derived from its view, so after a change of access its devices take the snapshot exchange, which is filtered the same way; over every entry the device has not seen, a record the server no longer holds (purged) goes out as its purge only, and a record an op may have moved (with what hangs below it) goes out whole in `wanted` instead of op by op, so an op logged while it was hidden never reaches the member (e-sec ESEC-01, ESEC-07) |
| ...through writes that answer with the record | REST, MCP-style and comment writes run on the library without the hidden records (`hideAside`; put back unchanged after), so they cannot find, change, return or delete one: 404 / "unknown project"; a record created with a hidden record's id is refused (409) |
| A stale device copy brings hidden data back or deletes it | Pushes and snapshot uploads lose what the member may not touch before the merge: records whose stored copy is hidden, new records that would land hidden, tombstones of hidden records; they are named in `hide` and the device drops them (no tombstone, nothing logged); the scope rules (5b″) still refuse moving a visible record into a hidden project |
| Attachments of hidden records | GET / PUT / DELETE of a file that only hidden records name answers 404; a file a visible record or the chat names stays readable |
| Live channel, chat and notices leak titles or activity on hidden records | Presence, cursor, op and sync messages naming a hidden record, or a record the server does not hold yet (a new page typed into before it is synced: its project is unknown), are not delivered to members who may not see it (nor listed in a new stream's hello); a member cannot send editing messages for a record hidden from it, also through a parent (e-sec ESEC-02, ESEC-03); a chat message's link to a hidden item is removed for them (the message text, written in the chat, stays); a mention about it is not delivered to them, and their inbox leaves out notices about items now hidden |
| Privilege escalation | Only admins and the owner restrict projects or give "none" (the gate); admins and the owner cannot be given "none"; a restriction or role change is audited and applies to the next request (the view is read from space.json for every request) |

Residual: ids of hidden records can appear in a `hide` list when they moved out of the member's sight (no content); the
"changed" live event names no record, so a member learns that something changed when a hidden record does; a task's relations
and other fields that name record ids (dependencies, tombstone ids) can carry the id of a hidden record; a member who saw a
project before it was restricted keeps what it copied elsewhere (the server can only stop sending). Write paths tell a
hidden id from a missing one to a member that already knows the id (ids are random): a delta push or upload of it is named in
`hide` where a missing one is merged, a REST create with it answers 409, a live editing message 403 where an unknown record
passes; the delta log and the ETag change when a hidden record does (no content). End-to-end encrypted spaces:
the server holds sealed data it cannot read or filter, so project roles and restrictions are refused there (409 `encrypted`);
hiding a project there would need a per-project key (a sub-roster), out of scope.

### 5b⁗. Spaces and people (WS4: G9, G10, G11, G12)

Code: `server/src/space-convert.js` (G9, G10), `server/src/space-share.js` (G11), `server/src/space-authz.js` (the gate
rows), `app/js/spaces/spaces-e2e.js` and `spaces-ui.js` (G9), `app/js/spaces/space-accounts.js` and
`app/js/security/recovery-phrase.js` (G10), `app/js/spaces/share-ui.js` (G11), `app/js/spaces/people-objects.js` (G12).
Contract: app/CONTRACT.md "Spaces and people (WS4)". Every new route is a row of the default-deny gate, so the role is
read from space.json on every request and re-checked under the namespace lock for writes.

**G11: a guest on one project.** *Who reads and writes what.* A guest (role `guest`, rank −1) is given one or more
projects by an admin (`projectShares`, guests only) at `view`, `comment` or `intake`. It reads them only through
`GET /v1/spaces/:id/guest-projects[/:pid]`, which builds a fixed field list per task (`guestTask`): never the raw record,
so relations, links, attachments, assignees, custom fields, clocks, the creator's notes on other records and records of
other projects cannot appear. `comment` adds comments on the project's tasks through `POST …/comments` (effRank gives
commenter on records of the shared project, nothing else); `intake` adds tasks through its own route only (title ≤ 500,
notes ≤ 10,000, into the Inbox / Triage / Intake section, status inbox, created by the guest, 60 attempts an hour, the slot
taken before the write so a burst of parallel requests cannot pass the check together: WSR-08); a guest edits
nothing. The gate's GUEST list is the only way in: a project guest reaches no pull, push, delta, REST, search, pages,
attachments, live channel, chat, inbox, audit, publish, roster, keys, convert, rejoin, exports, API tokens or another
space (each refused in server/test/space-guest-project.test.js GP-04 and the route table of space-authz.test.js).
*Probing.* Another project's id, a task of another project (by comment), a page, a missing id and an unshared project
answer the same 404. *What the server learns.* Nothing new: it already holds the plain space. *Revocation.* Removing
the share, the guest, or changing its role drops `projectShares` at once (the gate reads space.json per request; the
guest's token is revoked on removal: 401). *Downgrade / replay.* An encrypted space refuses project shares and guest
routes (409); an old guest invite link is single use and expires; a guest promoted to member loses its project shares.

**G9: converting a plain space to end-to-end encryption.** *Who.* The owner only (gate row `owner`; the route checks
`ownerId` again under the lock). Refused while the space has guests, pending members or published items (their plain
copies or server-side views would outlive the switch), and when it already is encrypted. *Key handling.* The owner's
device registers its public keys; epoch 1's key is made on that device and travels only in the signed genesis wrap, as
for a space created encrypted. Other members' devices register their own public keys once (`POST …/keys`) and stay
outside the roster until an owner's or admin's device adds them after comparing fingerprints: the server never adds a
key, so a server that swaps a member's keys gets nothing unless an admin lets the wrong fingerprint in. *What the server
holds afterwards.* Under the space and namespace locks it deletes every file of the namespace except space.json (data,
delta log, graves, attachments and blobs, comments, chat, notices, push subscriptions, HAVE / seen files), tells the
replication feed of each delete, drops its caches and closes the live channel; server/test/space-convert.test.js CV-02
walks the directory and finds only space.json and no byte of the library. What remains, and why: space.json (the space's
name, member names, roles, nodes, public keys and the audit log: the server needs them to authorise requests, as in any
encrypted space); operator backups and replicas made before the switch (src/backup.js, n-ha) keep the plain copy until
they rotate out, and restoring one would bring the plain space back on the server (devices that switched do not follow:
their own record says encrypted, R13-08); devices keep their local plaintext copies. Push subscriptions are dropped, so
members re-subscribe. *Writes in flight.* A request the gate let in while the space was plain, whose body is still arriving
when the owner converts, stores nothing: space.json says encrypted (with `wipePending`) before the wipe, under the same
namespace lock, and the request's guard under that lock refuses (409 `encrypted`) a request that began in a plain space
(src/spaces.js guard); attachment uploads take that lock for their guard and rename too; and src/store.js refuses any
plain snapshot for an encrypted space's namespace whoever writes it (server/test/space-ws4-review.test.js WSR-01, WSR-02).
An upload's temporary file may exist in the namespace for the length of the upload; it is deleted on refusal. A wipe that
fails half-way (a disk error) leaves the space encrypted with `wipePending`, and the owner's next convert finishes it.
What the server cannot enforce: an attachment body is opaque, so after the switch a device that has not noticed could
upload a plain file into the encrypted space. The app checks the space with its server before any plain upload and
refuses while the space reads encrypted or the answer is missing (js/spaces/collab.js plainOk); an altered or very old
client is not covered. *Downgrade and replay.* There is no route from encrypted to plain; a member device that has not
noticed yet, or a replayed old push, gets 409 `encrypted` for plain snapshots, delta pushes, REST, search and comments,
and every invite made before is revoked. *Trust on first use.* A member's device pins the genesis the server shows if it
is signed by the key the server lists for the owner; a malicious server could at that moment show a genesis of its own
and its own "owner" key. The device then shows the owner's fingerprint to compare (toast, members screen), and the real
owner's device would never let that device in under the server's roster, so the device would see a space nobody else
is in; the plain copy it had is already on its own disk. The risk is that new writes go to the server's roster until the
fingerprint is checked: documented, and the same first-use risk as a link invite.

**G10: re-joining spaces after a restore from the recovery phrase.** *What is stored.* The personal library keeps a synced
setting `spaceAccounts` with, per space, the server, space id, member id, name and the member token sealed under a key
derived from the personal end-to-end sync key (HKDF-SHA256, info "trellis-space-accounts-v1", AES-256-GCM with the
server, space and member ids as associated data). It is written only while sync encryption is on and unlocked, so the
sync server, the space server and anyone without the sync key see only ciphertext (exports of the library carry the same
sealed form). *Who can now do what.* Whoever holds the recovery phrase (it gives the sync key) can open the tokens: the
phrase now also stands for the person's space memberships, which it already did indirectly for plain spaces synced into
the library. *Ties on the server.* A member token carries what it was made through (src/compose.js tagRecoverySecrets): `lib`
(the library a hosted organisation removes it with, removeLibraryMembers), `viaDevice` (removing that device revokes it)
and `viaRecovery` (turning the phrase sign-in off or replacing it revokes it). A rejoin's new token copies all three from
the old token, so none of those revocations is escaped by re-joining (WSR-03 to WSR-05); a token whose phrase sign-in is
off cannot rejoin (403 `recovery_off`), and the old token is checked again after the new one is made, so a revocation
that runs in between takes the new one too. On the library's own server the app re-joins with its library credential and
`{memberToken}` (src/space-convert.js rejoinWithLibrary): the new token is then also tied to this library and device, as a
join with that credential is; a membership tied to another library stays there (409 `member_linked`, WSR-06). A member
token made through a plain library token with no phrase sign-in is not revoked by turning the phrase sign-in off: a
member is removed from the space for that. *The server side.* `POST …/rejoin` needs a valid member token of an active,
non-guest member, and the token must still be the member's current one under the space lock (two rejoins with one token:
exactly one succeeds, WSR-07; the same check guards `…/keys` and `…/convert`). In a plain space it
rotates the token (the old one is revoked at once, so a member still has exactly one token) and adds the new device's
node (at most 8): a stolen token used this way locks out the rightful device, which shows "no longer a member" and can be
re-invited; the audit log records `member.rejoin`. In an encrypted space it creates a pending member with the new
device's keys (`rejoinOf` names the old member; an owner's token gives admin), one at a time; only the roster lets it in,
so a stolen token alone reads nothing. *Revocation.* Removing a member revokes its token; a restore then gets 401 and
drops the entry; a device's own removed spaces leave the record on its next save. *Replay.* A replaced token cannot
rejoin (401); node ids are never reused in a space (409 `node_taken`).

**G12: members as Human objects.** Pages of the Human type with the member's id and name, written only by that member's
own device (or the owner's for members below editor) with `createdBy` = the writer's member id. They carry only what
every member already sees (the member list). A guest's device makes none, and a guest never reads them (no sync). The
lists on a person page are computed on the device from records it already holds. *Spoofing.* Any editor can create a page
with the id `hu-<memberId>` of someone else first. Devices treat a person page as that member's only when its createdBy is
the member itself or a current owner or admin (people-objects.js genuine()); otherwise it is not shown as the person, the
chat's @mention does not open it, and the rightful writer neither renames nor takes it over (it stays an ordinary page of
its maker; spaces-people.smoke.js WS4-04). In a plain space the server enforces createdBy (it must be the writer's own id and
never changes, src/space-content.js); in an encrypted space the server cannot read it and an altered client could set a
false createdBy, as it could forge any record field there (sealed ops are signed per device, but records do not yet bind
createdBy to the signer).

### 5c. Direct sync between devices (steps P4–P7a)

Code: `app/js/spaces/p2p.js` (the Labs switch only), `app/js/spaces/p2p-app.js`, `app/js/spaces/p2p-ui.js`, `app/js/spaces/peer-rtc.js`, `app/lib/qr.js`
(all loaded on demand, only with the switch on), over `app/js/spaces/peer-sync.js` and `app/lib/peer-proto.js`; formats in
app/CONTRACT.md "Peer sync". Off by default: with the switch off nothing of it loads, and plain sync, single-user use and
e2e spaces are unchanged. Step P6 (automatic connections, "Connect automatically", off by default inside the Labs screen):
`app/js/spaces/p2p-signal.js` and `app/lib/p2p-rdv.js` (on demand), `server/src/signal.js` (off unless `TRELLIS_SYNC_SIGNAL=1`);
formats in app/CONTRACT.md "Signalling". Step P7a (the local network, desktop app; "On this network", off by default):
`app/js/spaces/p2p-lan.js` (on demand) and `desktop/src-tauri/src/p2p_lan.rs`; formats in app/CONTRACT.md "Peer sync" ("Local
network"); review findings P2P-01…12 in docs/P2P-MULTIUSER-PLAN.md "P8 / S11 status".

| Threat | Control |
| --- | --- |
| Network attacker, tampered connection details | The WebRTC layer (DTLS fingerprints in the pasted SDP) is not trusted for anything: every session runs lib/peer-proto.js's own handshake inside the data channel. Pairing: `psk` mode with the 128-bit secret carried in the pairing code (a wrong or missing secret fails the handshake); sync: `known` mode, both keys pinned in the signed roster as active (`unknown_peer` otherwise) |
| A pairing code swapped or relayed by someone else | The code names the group, the genesis id and the offering device's kid; the joiner refuses a peer whose handshake key is not that kid, checks the roster from that genesis (its own entry with its node, the offering device active with exactly the keys the handshake proved, a key wrap for itself) and keeps nothing until the person confirms the other device's fingerprint; the admin's device signs the add only after the person confirms the joiner's fingerprint |
| Peer-supplied roles or keys | A peer's word is never used: roles, node ownership and key wraps come only from the signed roster (admin-signed `add` / `rotate` wraps opened with this device's key, associated data `["trellis-p2p-key", gid, epoch, kid]`); a node claimed in `PAIR` goes through the roster's first-claim rule; the sealed admin key a peer hands over is opened only with the recovery code and checked against the genesis key |
| Malicious paired device | As P2 (docs/P2P-MULTIUSER-PLAN.md 1.8): origin signatures and node binding before a batch is stored or forwarded, per-session budgets, 5 failures end the session and quarantine the key for an hour; the R13 rules are unchanged (roster fixpoint, chain-point claims bounded by the producer's signed HAVE, SNAP only after SNAPW, cutoffs `{seq, iv, h}`, `needs_key` / `cutoff_chain` on a forwarded batch not counted against the forwarder; R15-04: nor `cutoff`, a removed device's later batch that an honest device stored before it heard of the removal: never offered, dropped when the removal arrives). R15-01: roster ops are verified on arrival (junk is never stored, gossiped or persisted, and junk persisted before is deleted at start), a device's own ops are bounded (64), heads are applied ops only (at most 32) |
| Stolen device | Revoke (admin key needed): signed `remove` with a chain-point cutoff per node + `rotate` to the remaining devices; sessions with it close at once, its later sessions are refused, its batches past the cutoff are refused even when another device forwards them, and it gets no key for the new epoch. The admin key is a separate key pair sealed under the recovery code (PBKDF2-SHA256 310,000 iterations, AES-256-GCM); without the code and without "remember admin" a stolen device cannot change the roster. R15-05: remembering the admin key is a choice at creation (off by default; the screen says what it means) or when the code is typed; otherwise the key lives in memory until the page closes. The admin key is the roster's genesis key: it cannot be rotated, and no other key can remove it |
| Withholding forwarder | A device that lacks batches a sealed vector names says so (`withheld`, shown on the screen) and gets them from any other device once connected |
| Resource exhaustion | Pasted codes ≤ 4,096 characters, checked before anything is set up; SDP ≤ 8 candidates; `PAIR` fields bounded (name 64, sealed admin key 1 KB); roster ≤ 2,000 ops (plus the admin key's reserve; checkpoints signed by the admin key past 1,000), 64 per device, a 256-op memory pool; frames 64 KB, messages 8 MB, 50 MB and 2,000 batches per session; a link buffers at most 256 frames before a session takes it; the batch store 2,000 per node and 50 MB |
| Privacy on the network | No STUN or TURN unless the user types one (with a note that it sees the devices' IP addresses); host candidates use the browser's mDNS names where it offers them |
| Tombstone collection (step P5) | A removal's tombstone goes only below the group watermark: the minimum, per node, of the signed lows of the counted devices (active roster members with a node, not stale), each as stated when its own seq was at most what every counted device applied of it, so every counted device applied the removal and every batch that could carry a version it killed (lib/gc-mark.js, docs/P2P-MULTIUSER-PLAN.md 1.6). Signed lows are taken as a minimum: a forged statement fails its signature (verified with the named device's roster key, forwarded or not), a lowered, replayed (older counter) or missing one only holds collection back, a statement relayed for an e2e space (`ch`) is not a direct-sync statement, removed devices count for nothing and their nodes get no watermark, and a removed device's batches applied by some and not others stop collection. A file provider (legacy participants) freezes it; a device that bridges a provider keeps its tombstones. A device left out of a peer's watermark takes a snapshot first and keeps its own copy only of the records it changed since; a collecting device never merges a snapshot copy whose every clock it already applied |
| Hostile signalling relay (step P6: the sync server's `/v1/signal`, or a device forwarding `SIG`) | The relay sees a rendezvous id, a blob's size and its time, nothing else: the room is HKDF of the group key per epoch and day (unlinkable to the group id, changing daily and with every rotation); each blob is AES-256-GCM under a key derived from the group key (associated data: the room), padded to 512-byte steps (hellos, offers and answers have one size), and inside it the sender's kid, the addressee, a nonce, the time and the minimised SDP, signed by the sender's device key. A device opens only blobs of its own current rooms, from an active roster device whose signature verifies, within 2 minutes, with a nonce it has not seen, addressed to it (or to all for a hello): a tampered, moved, re-targeted, replayed or forged blob is refused (`bad_seal`, `bad_sig`, `stranger`, `stale`, `replay`), and an answer counts only for the offer this device made to that device (`unasked`). The relay can drop or delay messages (no connection, or a late one) but cannot read the connection details or pair in anyone: a session that starts still runs the `known`-mode handshake against the roster. The server takes blobs from server tokens only, in memory for 2 minutes, `{room, blob}` of the sealed shape and size only, refuses a repeated blob, and caps posts (30 a minute per token), reads, waiting reads and rooms (100 per token) |
| Removed device and signalling (step P6) | It has no key for the epoch its removal rotated to, so it cannot compute the new room or seal for it; its blobs for the old room do not open under the new key (and the others no longer read that room), and a blob it signs fails the roster check (`stranger`) |
| Device on the same local network (step P7a, "On this network", desktop app) | Being found is not authentication: every LAN session runs the same handshake and roster checks as WebRTC, plus a binding secret derived from the current epoch's group key mixed into its keys, so a device without that key (a stranger, someone who saw a code: codes show the group id, P2P-12, or a removed device after the rotation) completes no handshake and learns no device id or key from either side (red team P2P-02: SIGMA-I alone would hand the responder's identity to whoever connects). What it can see: that a Trellis app listens at an address and port, a random instance name (new at every start) and a tag that changes with every start and every day |
| Native bridge as an SSRF or port-scan primitive (step P7a) | `p2p_connect` takes only a handle discovery returned (no host or port parameter), the handle's addresses must be private or link-local LAN addresses, or IPv4 host addresses on the subnet of one of this computer's own interfaces (owner decision; see the next row), checked when found and again when dialled, and its port ≥ 1024; the bridge carries opaque bytes, never HTTP; the commands are declared in build.rs and granted to the main window only (the capture window cannot call them) |
| Exposure of the listener (step P7a) | Bound only while both switches are on (P2P-09), on a random port; every page load of the desktop window resets it (P2P-09); connections from addresses that are not private or link-local, nor an IPv4 host address inside the subnet of one of this computer's own interfaces, are closed at once (P2P-03; the own-subnet part is the owner's decision for offices that give machines public addresses: interface address + netmask, recomputed at each start and every 30 s, loopback, point-to-point and VPN / overlay / virtual interfaces (by flag and by name: Tailscale, WireGuard, wintun, OpenVPN TAP, ZeroTier, utun, Hyper-V …), interfaces with a CGNAT 100.64/10 address and masks wider than /8 or narrower than /30 ignored, CGNAT addresses never admitted through it (a tailnet's peers, other people's shared nodes included, never count as this computer's segment), the network, broadcast, loopback, multicast and 0.0.0.0 addresses never admitted, so the listener is reachable from this computer's own network segment and nowhere else); at most 8 live inbound at once (closed ones free their slot, P2P-10), 2 per address, 30 a minute; one that sends nothing for 10 s (checked natively), or whose handshake has not finished after 10 s, is closed; a page reload stops what the previous page left (P2P-06) |
| Malformed mDNS packets (step P7a) | mdns-sd 0.21.7 or later (0.13 panicked on a truncated HINFO record and, with `panic = "abort"`, ended the app: P2P-08); the release build unwinds, so a future panic in that thread ends discovery only; the crate's cache is bounded by restarting the browse every 10 minutes and past 300 events a minute; a fuzz test feeds truncated and mangled packets to its parser |
| Spoofed or flooded discovery (step P7a) | A copied tag served from another address leads to a handshake that cannot finish (binding secret, pinned keys); a later announcement of a known name cannot move it (first-seen address first, new ones only as candidates: P2P-11); discovered services are checked (name `trellis-<6 base32>`, tag hex, LAN address, port) and capped at 64, the one heard from longest ago making room (P2P-05); mDNS runs on IPv4 interfaces only (P2P-04) |
| Resource exhaustion from a LAN peer (step P7a) | 256 KB a send, 1 MB queued each way with the reader paused while full (TCP slows the peer), a peer that reads nothing for 20 s dropped, 16 connections; the byte-stream deframer is linear in its input (P2P-01); before the handshake a frame must be a handshake message ≤ 8 KB |
| Data at rest | IndexedDB `trellis-peer` holds roster ops and sealed v4 batches (ciphertext under the group key); the group key is never stored (memory, re-derived from the roster's wraps to this device's non-extractable ECDH key at each start); a remembered admin key is a non-extractable CryptoKey in IndexedDB, never in localStorage, meta or backups |

Residual (P4): every sync needs a fresh code pair and both devices at hand unless "Connect automatically" (P6) is on; the
pairing secret is in the code, so anyone who reads the code before it is used can pair in its place (the fingerprint
confirmation on both screens is the check); a device that "remembers admin" (a choice at creation, off by default: R15-05) can change the roster if stolen, for as long as the group exists (the admin key cannot be rotated); the recovery
code is shown once and cannot be shown again (a new one needs a new group); the camera scan needs the browser's
BarcodeDetector (pasting works everywhere); old-epoch batches of non-revoked devices are accepted without the plan's 7-day
limit; a removed device's batches before its cutoff that a peer had not received are kept unapplied (R13 residual).

Residual (P7a): a device removed from the group can still recognise, and complete the binding layer with, devices that
have not yet received the rotation (they advertise under the old epoch; the roster still refuses it once they know of the
removal); anyone on the network can deny service (flood mDNS, hold the inbound slots from many addresses for 10 s at a
time, keep a candidate address that fails in a handle's list) but can neither read nor forge; the address and port of a
listening Trellis app are visible to the network while the switch is on; on a network whose machines have public
addresses, every host on this computer's segment (its interface's subnet) can reach the listener (but completes no
handshake without the group key), and an interface with a wide mask opens that whole subnet (up to a /8); VPN adapters
are recognised by the point-to-point flag and by name only (if-addrs exposes no interface type: on Windows WireGuard /
wintun, type 53, and OpenVPN TAP, type 6, are not flagged), so a tunnel adapter renamed to something ordinary ("Ethernet
3") with a public, non-CGNAT subnet would still count; networks with
only global IPv6 addresses are still refused (IPv4 only); a panic on the main thread
still ends the app.

Residual (P6): the relay learns when the devices of one rendezvous room are online and how often they connect (sizes and
timing), and which client IP addresses post to and read one room (an operator can tell that the same people's devices
meet there, though not whose); the room changes daily and with each rotation, so it links a group only within a day and
an epoch. A relay can withhold or delay signalling (devices then fall back to code pairs). The SDP sent through the relay
holds the same host candidates (mDNS names where the browser offers them) as a code pair; anyone in the group sees them.
Forwarding through a device (`SIG`) needs that device to be on "Connect automatically" too; a paired device can see which
devices another one addresses (not the content). The nonce memory is per page: within the 2-minute window a relay can hand
a device that just restarted an offer it already answered, which costs it one connection attempt that the offerer never
accepts (its pending offer is gone; nothing is paired). There is no file-folder mailbox (the plan's slow fallback), and the
server relay is one process (several behind one address need a shared bus).

Residual (P5): a device stale past `staleDays` (90) can bring back removals, collected meanwhile, of items in records it
changed while away; a paired member's own signed statements are trusted for its own coverage (a compromised device can
claim to have applied what it has not and make the others collect early, which only hurts its own copy: it may write
anything as itself anyway); a forwarder or a relay can withhold a device's newer statements for `staleDays` so that it
counts as stale (the residual above). Red team R16: a budget no longer splits a P2P roster (an op an admin's op names is
taken past it, R16-02); coverage is never taken past the receiving device's clock and a device's clock never stamps below
a coverage it stated (an HLC floor kept in device meta, honoured up to a day past the wall clock at start), and a tombstone
is never collected in the merge that delivers it (R16-06); a removed device's positions count as its cutoff (R16-05); a
device that joins with a library of its own takes a snapshot first and the snapshot's copy of what it adds nothing to
(R16-09); two parts of a group that each collected apart decide alike, pair by pair, which part comes back, and that part
keeps the records its partners changed (R16-03: the part that comes back can still lose its own removals in records it
changed, and when several pairs of the two parts meet before any decision has spread, a tie between equal watermarks
falls to the kids); a HAVE names its group (R16 info). A device's last statement before it went quiet holds collection back for up to
`staleDays`; with a plain sync server and a direct channel on, the server still collects nothing (`holdAck`).

### 5d. Devices: per-device credentials, remote removal and pairing (package j-devices)

**Goal.** If a device is lost, the owner removes it from another device and it stops syncing at once. Before this package
every device of a library held the server's library token, so the only way to cut one off was to change the token on the
server and type it again everywhere.

**Credentials.** Each device makes a secret device id once (`crypto.getRandomValues`, 16 bytes; never a hardware id), kept
in the vault with the other secrets (`SECRET_META.w5dServer`: `token`, `devGuid`, `devCred`; in the desktop and mobile apps in
the OS keychain since wave L, section 5 "Keys remembered on the device"). Its credential is
`"tdv_" + base64url(HMAC-SHA256(K_auth, deviceId))`, `K_auth = HKDF-SHA256(raw sync key of the current salt, salt = 32 zero
bytes, info = "trellis-device-auth-v1")` (`app/lib/device-auth.js`), so it can be derived again from the key and the id, and a
new key gives a new credential. A library without end-to-end encryption has no key to derive from: its devices use 32 random
bytes, equally strong (a shared per-library secret would let any holder mint every device's credential). The server lists a
device under a public id, the first 16 bytes of `SHA-256("trellis-device-id-v1|" ‖ deviceId)`, never the secret id: a device
that reads the list (any device may) learns no other device's secret id, so even holding the sync key it cannot derive
another device's credential. The server stores only the credential's SHA-256 (kind `device` in `_secrets.json`, the hashed
lookup API tokens use), with the name, platform, how it was added, created-at and a coarse last-seen (time, and the /24 or
/48 network, written at most every five minutes). A device credential is the library's namespace with full rights (kind
`full`, via `device`): sync, REST, events, CalDAV (Basic) and everything else the library token opens, nothing outside it.
A device credential can be bound to the device's own key (§5h): pairing binds it at once (the complete step carries the
new device's public key), and an existing device binds it after its next good, signed answer (`PUT
/v1/devices/:id/proof-key`, proven with that key, once). From then on the credential works only with a proof by that key,
so it no longer works with Basic (CalDAV clients use an API token or a credential that is not bound), and the device
list (and the admin page) shows which devices are still bearer-only. The pairing box also carries the approving device's
pin of the server's identity key: the new device compares it with the key it saw itself and stops on a difference (a man
in the middle on the new device's path only; it also stops when the trust module that makes this comparison did not
load), and both screens show the server's fingerprint.

**Migration.** At its next sync with the page's Trellis server a device that holds the library token (or a phrase sign-in
token) registers itself (`POST /v1/devices` with that token: public id, credential, name, platform), then overwrites the old
token in device meta with its own credential and shows a one-time notice. The id and credential are saved before the
request, so a lost answer is retried with the same values (registering the same id and credential again changes nothing).
With encryption on but locked it waits. A server without the route (404) or a token that may not register (a space
member's, an API token: 403) leaves the device as it was; it tries again after six hours. The configured token keeps working
for the command line and setup until it is rotated (below), so nothing that held it breaks.

**Who may do what.** Listing, renaming and removing devices, the erase switch and the activity log: the library token or
setup key (admin), the phrase sign-in token, or any device of the library (a device can remove another; that is the point
of the feature, and the notices below make it visible). Registering a device directly (`POST /v1/devices`) needs the admin
key or the phrase sign-in token; a device credential adds a device only by approving a pairing. API, capture, member and
other narrow tokens get `403 devices_forbidden`. A device may change only its own credential.

**Removal.** `DELETE /v1/devices/:id` turns the entry into a tombstone (kind `device-removed`, same hash, kept 400 days, at
most 500 per library): from then on the old credential gets `401 {code: "device_removed", device: <its public id>, wipe,
reason}`, its event streams end at once (`eventStream.endVia`, src/event-stream.js), and every secret it created is revoked (API, capture and member
tokens, secret calendar and e-mail addresses, a phrase sign-in it registered: tagged `viaDevice` at creation). A removed id
or credential is never accepted again (`409 removed`); a removed device comes back only as a new device, through approval or
the words. *Removal does not* take back data the device already holds (only the erase below can), revoke the sync key it
knows (rotate the key for that, below), or stop it working offline.

**Erase on removal (on by default).** The library setting "Erase removed devices" (Settings → Sync → Devices; on unless
turned off) makes a removed device erase everything Trellis keeps on it the next time it connects: the same erase as a
forgotten app-lock PIN (`AppLock.wipe`: localStorage, sessionStorage, every IndexedDB database, the vault, the runtime caches
and, in the apps, the keychain via `TrellisVault.wipeNative`), then it reloads to a notice. The Remove confirmation says so
plainly. The erase runs only on the server's explicit answer for this device: a `401` whose JSON body says
`code: "device_removed"`, `wipe: true` and names this device's own public id (`TrellisDevices.removal`, `js/sync/devices.js`).
Offline, a `5xx`, a wrong address (`404`, another server), an expired or unknown token (`401` without that code) or a removal
naming another id never erase or stop anything. With erase off, the removed device forgets its credential, stops syncing and
says so; its data stays. A device that signs itself out, and devices removed by a key rotation, are never erased. Honest
limit: the erase needs the device to run Trellis and reach the server; a thief who keeps it offline keeps the data (the app
lock and the operating system's disk encryption are the protection there). A server operator (or anyone holding the admin
key) can make any device of the library erase itself; that is no more than what deleting the library on the server does.

**Pairing (adding a device).** The new device posts a pairing request with an ECDH P-256 public key and shows an 8-digit
lookup code; on a device already set up the owner types it (claim, with the approver's own public key). The new device then
commits to a random nonce (`SHA-256("trellis-pair-commit-v1|pubN|pubA|nonceN")`), the approver sends its nonce, the new
device reveals its own (the server checks the commitment too), and both screens show a 6-digit code from
`SHA-256("trellis-pair-sas-v1|pubN|pubA|nonceN|nonceA")`. Because the new device committed before it saw the approver's
nonce, a server or relay that swaps either public key cannot choose keys that make the two codes match (one chance in a
million per attempt, and a mismatch cancels). Both people confirm: the approver before the box is sealed, and the new
device before it opens the box ("The codes match"; until then an "approved" answer and its box are only held). The second
confirmation is what stops a server from playing the approver itself: without it a server could answer "claimed" and
"approved" with its own key and a box holding a sync key it knows, and the new device would adopt that key and upload its
library under it. Once the codes match and the second factor passes, the approver seals the
library key (and the server address) under AES-256-GCM with a key from `HKDF(ECDH secret, salt = SHA-256(request id), info =
"trellis-pair-box-v1|pubN|pubA|nonceN|nonceA")`, request id as AAD; the server relays only that ciphertext. The new device
registers its own credential with the request's one-time secret. Requests live in memory for 10 minutes, each step is taken
once and in order, and only the device that claimed a request can follow it. The phrase sign-in
("Recovery phrase as the account" below) is the other way in: a device that signs in with the words registers itself.
A removed device asks again ("Ask to be added again"): a normal request with a new id, key pair and credential; the name it
had is sent as a hint ("previously removed: <name>" on the approver's screen) and grants nothing.

**Pairing limits (package k-pairrate; src/devices.js `pairLimits`, `TRELLIS_SYNC_PAIR_*` in server/README.md).** Every
pairing route has its own limit, counted in memory with bounded maps (10,000 keys per limiter by default, the oldest dropped
past it; every other limiter of the server is bounded at 50,000). New requests: 10 per IP per minute, 5 "add me again"
requests (`prev`) per IP per hour, 5 open at once per IP and 500 open on the whole server (`503` past it). Status reads: 30
per request and side per minute (the app reads every 2 s and backs off on a `429`); protocol steps: 10 per request and side
per minute; 5 wrong pairing secrets for a request cancel it. Claims: 20 per library per minute; 10 wrong codes in a minute
lock the library's pairing for 1, then 5, 15 and 60 minutes (back to 1 minute after a day without a lock), and the library's
devices are told through the activity log and live events ("Several wrong pairing codes were entered"; the codes typed are
never recorded); at most 3 claimed requests in progress per library and 20 claims per library per hour. A request names no
library until a device of that library claims it, so an outsider cannot raise approval prompts on a library's devices or
learn whether a library exists. Wrong codes and wrong secrets also count toward the IP's sign-in failure budget. IP limits
count IPv6 by its /64 (`ipKey`) and use `X-Forwarded-For` only behind `TRELLIS_SYNC_TRUST_PROXY`. Every refusal is the same
`429` with `Retry-After` and one body (`{code: "rate_limited", retryAfter}`) whichever limit or request it was, an unknown
request id takes the same work and gets the same `404` as a known one with a wrong secret, and errors carry no stack traces.

**Second factor for approving.** Approving (and re-adding) asks, at that moment and every time, for the app lock's PIN or
passphrase (`AppLock.confirm`: the lock's own PBKDF2 check, wrong-attempt counter and back-off, stored with the lock record)
or its passkey (`AppLock.confirmPasskey`: a fresh WebAuthn assertion with a new challenge and `userVerification:
"required"`, verified against the stored public key; round 10). An earlier unlock counts for nothing. A wrong PIN, a back-off,
a cancelled or unverified passkey send nothing: the key is sealed and posted only after the local check returned success.
Without a lock the dialog offers to set one up (Settings → General) or to type the recovery words, which must open this
library's key or sign in to the server. Honest scope: this protects against someone holding an unlocked device who does not
know the PIN (or cannot pass the passkey). It does not protect against a fully compromised device (malware there can read the
key without any dialog), and the check runs on the device, not on the server.

**Notices.** The server records each change in a per-library activity log (`devices.json`, last 100: added, re-added,
removed, signed out, renamed, key changed; by whom, when, and whether erase was on) and sends it to the library's open event
streams (`/v1/events`, event `devices`) except the removed device's own, and as a Web Push notice for additions and removals
to every subscription except those the removed device made (with private previews: "A device change in your library", no
names). Devices that were offline read the log at their next sync. The app shows a notice (an addition with "Not you? Remove
it") and Settings → Sync → Devices → Recent activity. The quiet migration of an existing device is logged but not announced.

**Setup key.** The configured token stays the namespace's anchor (its hash names the data folder) and the setup key.
`POST /v1/setup-key` (`trellis setup-key rotate`) makes a `tsk_` setup key shown once and retires the configured
token for that namespace (`DATA_DIR/_setup.json`), so a token copied around before devices had their own credentials stops
working without moving data. Rotating again replaces the setup key. Package l-auth: once a server administrator with a
second factor exists (§4 "Admin power held by a long-lived shared key"), the setup key is bootstrap-only: it still syncs and
registers a device directly (holding it already reads and writes the whole library, so that grants nothing more), but the
rotation answers `403 admin_required` and is done by an administrator at `/admin`; bootstrap of a new administrator with it
is closed.

**Key rotation.** A new sync passphrase or recovery phrase changes the derived credential: the rotating device re-registers
(`PUT /v1/devices/:id/credential` with `others: "remove"`) and every other device is removed (reason `rotated`, never erased)
because it lacks the new key; it shows why and is added again by pairing. The rotation dialogs say this first. This is also
the answer to a lost device that knew the key: remove it, then rotate. A device whose write key changes **without** a
passphrase change on it (package l-crypto: it followed a newer key generation, or moved its PBKDF2 key to Argon2id)
re-registers its own credential at its next sync without `others` (`w5dServer.rekeyKeep`), so no device is signed out.

**Trade-offs and residual risks.** Any device of the library can remove any other (so a stolen unlocked device can remove the
owner's other devices); the notices make that visible and the owner adds them back with the words. Turning phrase sign-in off
removes the devices the words added (`how: "recovery"`: they registered with the phrase sign-in token, or a phrase sign-in
approved their pairing), since the words that authorised them are revoked (package k-data; the confirmation lists them by
name; reason `phrase-off`, erased per "Erase removed devices"); devices added by approval or with the setup key stay, and
so does the device turning it off even when the words added it (it is the one acting; remove it in the list if wanted). A
phrase sign-in a device registered goes when that device is removed. The last-seen network is coarse but is still
metadata the server keeps. The erase needs the device online. Pairing codes are short-lived lookup values, not secrets: the
6-digit comparison is what authenticates. The native apps (provider `selfhosted`, keychain entry `selfhosted-token`) still
hold the library token; their migration is deferred (docs/native.md). Tests: `server/test/devices.test.js` DV-01–DV-12,
`app/test/device-pairing.test.js` JDV-01–06, `app/test/device-pairing.smoke.js` JDS-01–10.

### 5e. Cluster: routing proxy, nodes and the control node (package o-scale)

Step 2 of docs/SCALING-PLAN.md (operations: docs/OPERATIONS.md "Cluster"). Nothing below applies until `TRELLIS_NODE_ID`
is set; a single server is unchanged.

| Party | Holds | Trusted with | Must not be able to |
| --- | --- | --- | --- |
| Routing proxy | The node token; the node map; the secret index (first 32 hex digits of sha256 of each secret → namespace); pairing request ids and codes in flight | Sending each request to the node that holds its library; the client address it reports | Read library data (it stores none); be reached on internal paths from outside |
| Node | Its libraries (as today); the node token; the shared key files | Serving its own libraries; publishing hashes of its secrets and slugs | Serve a library the map gives another node (`421`, replayed by the proxy); write a library frozen for a move |
| Control node | The map, the move queue, administrators and their sessions, its audit log; the node token | Changing the map and running moves; admin actions across nodes (forwarded with the administrator's name) | Read library contents (it holds no library; admin views are forwarded to the node, which audits them) |

**Node token.** One secret (`TRELLIS_PROXY_NODE_TOKEN`, 32–512 characters) authenticates every internal call: the proxy to
nodes (index, lookups, forwarded requests' client address), nodes and the control node to each other (map, moves, copy,
pairing hand-over, admin forwarding). Compared in constant time; wrong tokens are counted per address (429 after 20 per 15
minutes); accepted only over TLS or from a loopback / private address (`TRELLIS_CLUSTER_ALLOW_HTTP=1` for a lab). It is
masked in logs. A request without it is an ordinary client request: its `X-Trellis-Client-IP`, `X-Forwarded-*`,
`X-Trellis-Admin-Actor` and epoch headers are ignored or stripped.

**Header trust.** The proxy removes hop-by-hop headers and every client-sent header that nodes believe from the proxy
(`X-Trellis-Node-Token`, `X-Trellis-Client-IP`, `X-Trellis-Admin-Actor`, `X-Trellis-Admin-Name`, and
`X-Trellis-Min-Epoch`, since epochs are per node and the proxy picks the member), drops nodes' `X-Trellis-Epoch` on the
way back, sets `X-Forwarded-For` from the socket address (or from the last `TRELLIS_PROXY_TRUSTED_HOPS`
entries), and adds `X-Request-Id`. Tests: O-OP-08 (spoofed client address and node token from outside).

**Proxy index.** The index maps secret-hash prefixes to namespaces, never secrets: a copy of it tells an attacker which
secrets belong to the same library (and how many each library has), not the secrets or the data. Collisions on 128 bits
are not a concern; a hash that matches is still authenticated by the node. `TRELLIS_PROXY_INDEX=lookup` keeps no index
(the proxy asks the nodes and caches what they answer). Unknown tokens are bounded per client address
(`TRELLIS_PROXY_UNKNOWN_MAX`) and the proxy runs at most 64 node lookups at once, so random tokens cannot turn the proxy
into a lookup amplifier.

**Paths.** `/_cluster/*`, `/cluster/*` and `/v1/replica/*` are never forwarded from outside (404 at the proxy); nodes
and the control node also refuse them without the node token. Namespaces in move and admin calls are checked against
`^[a-f0-9]{64}$` and node ids against `^[a-z0-9][a-z0-9-]{0,31}$` before any path is built; a move copies through the
standby's replication API scoped to that namespace, with its path checks (no `..`, no links). Test: O-CL-04.

**Moves never lose data.** The destination copies while the source stays writable, then the source freezes writes
(`TRELLIS_CLUSTER_PAUSE_MS`), the last changes are copied and the two copies are compared file by file (sha256) before
the map flips, and the flip is written to `map.log` (fsynced) before anyone is told. A failure before the flip undoes the
move on both sides; after it, the move is only finished forward, also by a control node that takes over. Requests that
reach the old node later get `421` and are replayed by the proxy only when they changed nothing there
(`X-Trellis-Replayable`). The old copy stays read-only for a day. Tests: O-CL-05 (concurrent writes during a move, no
lost or duplicated task), O-OP-01 (write pause time-out), O-CT-03 (control hand-over).

**Administration.** Administrators, sessions, passkeys and single sign-on live on the control node (the same code as on
one server, `src/admin.js`); the nodes' admin APIs answer only forwarded calls that carry the node token and the
administrator's name, and each node writes them to its own audit chain under that name. Forwarded calls open the library,
device, space, audit, hosted-account, billing and feature routes only; plug-in routes accept them only when they opt in
(`authorize(req, write, {cluster: true})`: billing), so the nodes' abuse and status consoles stay closed to them.

**Hosted service across nodes** (src/cluster/peer.js). Nodes call each other at `POST /_cluster/peer/<name>` and the
control node at `/cluster/counters` and `/cluster/abuse`, always with the node token and only at addresses from the node
map or `TRELLIS_NODE_CONTROL_URL`; the proxy never forwards these paths. A node trusts what another node says about an
account it holds, as it trusts the node token today: an organisation's node asks the caller's node to check a session
cookie (`saas-session`: the session token travels between nodes like the cookie it came in, the answer carries the
account's id, address, plan, organisation roles and deletion state, never the passphrase hash or passkeys) and the step-up
passphrase (`saas-stepup`, under that node's own limit); it changes a member's account only in its organisation roles
(`saas-account`, under the holder's lock, refused when the account id changed). Shared counters reach the control node as
`<name>:<sha256 prefix>` keys, never an address or e-mail in clear; the abuse controls' checks carry the client address and
e-mail to the control node, which holds the node token anyway.

### 5f. Hosted accounts (package p-accounts)

Nothing below applies unless `TRELLIS_SYNC_SAAS=1` (server/src/accounts.js, account-challenge.js, account-orgs.js, account-gdpr.js; operator
guide docs/saas.md). A self-hosted server with configured tokens is unchanged.

| Party | Holds | Must not be able to |
| --- | --- | --- |
| Visitor (signed out) | nothing | learn whether an address has an account (sign-up and reset answer `202` alike, mails go out in the background, sign-in answers `401` alike); guess a library id (random 256 bits, never derived from the address); flood sign-up, sign-in, reset or mail (per-IP and per-address limits, the shared auth-failure limiter) |
| Account holder | a session cookie; device credentials of its own library | reach another account's library, devices, sessions, passkeys, export or deletion (every route reads the account from the session, never from the request); reach an organisation it is not a member of (`404`, the same as a made-up id); link a space its library did not create |
| Organisation admin | members, invitations | invite admins, change roles, delete the organisation or transfer it (owner only) |
| Server operator | everything on disk | (trusted) — end-to-end encrypted libraries stay unreadable as before |

**Secrets.** Passphrases: scrypt (N=2^15, r=8, p=1, 16-byte salt), never logged or exported. Sessions, link tokens and
invitations are random 24-byte values with an HMAC tag under the SaaS key (`TRELLIS_SYNC_SAAS_SECRET` or
`DATA_DIR/_saas.key`), checked before any lookup, stored only as SHA-256 in the secret index, compared in constant time,
expiring and single-use. Links carry the token in the URL fragment, so it reaches no server log; the app removes it from the
address at once. Link hosts come from `TRELLIS_SYNC_PUBLIC_URL`, never from the request's `Host` header (except on a
loopback address), so a forged `Host` can't point a reset link elsewhere. The one other source is an `Origin` that
exactly matches an entry of `TRELLIS_SYNC_SAAS_APP_ORIGINS` and is `http(s)://`: sign-in, verification, invitation,
organisation-invitation and reset links then open that listed app origin; billing mails use the listed origin of the
account's last sign-in (`linkOrigin`, ignored once it is off the list). A missing, unlisted or near-miss `Origin`, or a
native scheme, gets the public URL, so links can only ever open the public URL or a listed origin (no open redirect;
accounts-cross-origin.test.js PX-07, PX-08).

**Sessions and CSRF.** HttpOnly, `SameSite=Strict`, `Secure` (`__Host-` prefix) over HTTPS; idle 7 days, absolute 30
days, at most 50 per account; a reset or passphrase change ends the others. State-changing calls need JSON, a same-origin
`Origin` / `Referer` and the per-session CSRF value (an HMAC of the session token). Bearer tokens never authenticate
account routes (except the bearer sessions below), and session cookies never authenticate `/v1`. Over plain HTTP the
routes refuse to answer except on a loopback address (`TRELLIS_SYNC_SAAS_ALLOW_HTTP=1` behind a TLS proxy only).

**The app on another origin** (`TRELLIS_SYNC_SAAS_APP_ORIGINS`, off by default). For each exact listed origin the account
routes answer CORS with that origin (never `*`, never `Access-Control-Allow-Credentials`, `Vary: Origin`), a new session's
token is returned in the body instead of a cookie, and requests authenticate with `Authorization: Bearer tas_…` plus the
CSRF header. A request whose `Origin` is listed is never authenticated by a cookie, and a bearer token is accepted only
with a listed `Origin`, so neither an ambient cookie nor a stolen token works from an unlisted page, and a forged cross-site
form can't carry a header. The list refuses `*`, `null`, paths, `file:`, `data:`, `javascript:`, `blob:` and non-loopback
`http:`. Trade-off: the token is readable by script on the listed origin (the app keeps it in `sessionStorage`, gone with
the tab and on sign-out), so an XSS on a listed app origin can use the session until it expires or is revoked; a cookie
session can't be read that way. List only origins that serve this app under its CSP. Step-up (the passphrase) still guards
export, deletion, passphrase and passkey changes. Passkeys from a listed origin need its host to equal or sit below the
relying-party id (`TRELLIS_SYNC_SAAS_RP_ID`), and the origin is then added to the ceremonies' allowed origins; a native
shell's scheme (`capacitor://`, `tauri://`) is never accepted as a WebAuthn origin (`403 passkeys_origin`), so a native
shell signs in with the passphrase only. Tests: accounts-cross-origin.test.js.

**Passkeys.** Discoverable WebAuthn credentials (src/webauthn.js), user verification required by default; challenges are
stateless (random ‖ expiry ‖ HMAC ‖ issuing node), bound to their purpose and session and used once. In a cluster the
HMAC also covers the issuing node's id, and a node verifying a challenge another node issued asks that node to spend it
(`saas-challenge`), so a challenge works once in the whole cluster, also after the account's library moved; when the
issuer can't be asked the sign-in is refused (fail closed: trying again fetches a new challenge). A restart or a fail-over
to a standby forgets the issuer's used list (challenges live 3 minutes), as on one server.

**Limits across a cluster.** The sign-up, sign-in, reset, step-up, invitation and per-address mail limits are counted on
the control node (fixed windows in the leader's memory) and the abuse controls decide there, so a client spread over
several nodes gets one budget. Fail safe: when the control node does not answer within 2 s each node counts on its own
again (the per-node budgets of before, never no limit); after a failure a circuit breaker skips the control node for
`TRELLIS_CLUSTER_CONTROL_BREAKER_MS` (default 5 s, then one probe), so the fallback is immediate rather than a 2 s wait
per call. The leader snapshots the shared windows and the abuse controls' state to `_shared-limits.json` every
`TRELLIS_CONTROL_LIMITS_SNAPSHOT_MS` (default 5 s; hashed keys only, no addresses or e-mail addresses in clear except the
abuse windows' keys, which live in the control data directory with the bans) and a new leader starts from it, so a control
fail-over loses at most one snapshot interval of counts.

**Deletion.** A request switches the library off at once (its devices get `401`), then after the grace period the sweep
deletes the library folder, every secret index entry of it, the spaces it created (members' tokens included), its
attachments and its organisations' memberships, and writes `account.purge` to the audit log.

**Leaving an organisation.** Removing a member (or a member leaving or being purged) also revokes their memberships in
the organisation's linked spaces that the server can tie to their library, owner excepted, audited
`org.space-member-remove`. A membership is tied when it was made with the library's device credential, when the join
carried a valid session of the account (cookie, or a bearer session from a listed origin; a forged or expired one just
leaves it untied, the join still works), or when a device holding both the member token and a device credential of the
library later calls `POST /v1/spaces/:id/link` (the member token proves the membership, the credential the library;
a token already tied to another library gets `409 member_linked`; audited `member.link`). Tying never changes what the
token can do. In an end-to-end encrypted space the server revokes the token at once (`member.revoke`), drops a pending
member, and marks the space `rekeyFrom` so every member's view carries `rekey {kids, since, epoch}`; the first owner's or
admin's device that opens the space signs the removal of each listed key its role may remove and rotates, and the mark
clears once the new epoch is posted and no revoked key is left in the roster (see 5b, "Org removal re-key"). A
membership never tied to the account still needs a space admin. Backups taken before still
hold the data until they are rotated (docs/saas.md "Backups").

### 5g. Billing and the administration consoles (package p-billing)

Nothing below applies unless `TRELLIS_SYNC_BILLING=stripe` (with `TRELLIS_SYNC_SAAS=1`); code server/src/billing*.js,
operator guide docs/saas.md "Billing". Card data never reaches the server: Checkout and the Customer Portal are Stripe's
pages, and the server keeps only Stripe ids, plan, status and dates (`DATA_DIR/<library>/billing.json`).

| Party | Holds | Must not be able to |
| --- | --- | --- |
| Visitor / forger | the webhook URL | change a plan with a made-up or replayed event (HMAC-SHA256 `Stripe-Signature` over `<t>.<raw body>` under the endpoint secret, compared in constant time against every `v1` value and every configured secret; timestamp within the tolerance, default 300 s; each event id acted on once, ids kept 7 days in `DATA_DIR/_billing-events.json`; the other mode's events ignored); learn anything from the answer (`400` with a reason code only) |
| Account holder | a session | buy for, or open the portal of, someone else: the payer is resolved from the session (the account itself, or an organisation the caller **owns**); `client_reference_id` and metadata are written by the server; a webhook object only acts on a customer this server created (`tbc_<customer>` in the secret index), never on ids in the event's metadata |
| Organisation admin (not owner) | members | buy, change or cancel the organisation's plan |
| Someone with the Stripe dashboard | the Stripe account | (trusted for billing) — can change plans through real events, nothing else on the server |
| Server operator | everything, the keys | (trusted) |

**Keys.** The secret key and webhook secret come only from the environment or a `_FILE` (0600 is the operator's job),
are checked for their shape at start, are never echoed in errors, never sent to the app or the admin page, and are
scrubbed from logs by the logger. Requests to Stripe go over HTTPS only (plain HTTP only to a loopback test fake), with an
idempotency key on every POST so a retry never makes a second customer or session. Stripe's error texts are not passed on
(`502 provider_error`). A restricted key with the few permissions listed in docs/saas.md limits what a leaked key can do.
With a listed app origin, Checkout returns to that origin only when it is `https://`; it is never taken from an
unlisted `Origin`. A withdrawn deletion resumes only a subscription the deletion itself set to end (`cancelReason`).

**Failure modes.** A webhook that cannot be acted on answers `500` so Stripe sends it again; an unknown customer is
acknowledged and ignored (in a cluster, an object carrying this server's metadata answers `500` instead, so Stripe retries while the index catches up). Losing the webhook secret means plans stop
changing, not that they change wrongly. Downgrades never delete data; they refuse growth.

**Administration consoles.** The admin page's Accounts, Billing, Abuse and Status tabs are served by `src/admin-page.js`
under the page's existing CSP (`script-src 'self'`, no inline script or style, `frame-ancestors 'none'`); the script builds
every value as a text node (no `innerHTML`; tests PAC-02 and the smoke's markup-in-a-title check). Every action uses the
admin API with a full administrator session, the CSRF header and JSON, and is audited (`billing.comp`,
`account.delete-requested`, `abuse.ban`, `status.incident-*`). `GET /admin/api/features` tells the page which tabs exist.

### 5h. Server identity, signed answers and proof of possession (transport hardening)

**Goal.** TLS protects sync traffic only as long as every certificate authority the device trusts behaves, and only when the
device actually uses TLS. A corporate TLS-inspection box, a rogue or compromised CA, a misissued certificate, a captive
portal or a plain-http path to a self-hosted server put an attacker in the middle without the device noticing. This section
makes such an attacker unable to change what a device reads, or to use the device credentials it sees, without relying on
the certificate. Code: `app/lib/transport-sig.js` (formats; vendored to the server), `server/src/server-key.js`,
`server/src/transport-sec.js`, `app/js/sync/server-trust.js` (Lazy group `trust`, with its screen `app/js/sync/server-trust-ui.js`), `server/src/cli/http.js`. Tests:
`server/test/mitm-binding.test.js` (MB-xx), `app/test/server-trust.test.js` (STR-xx), `app/test/transport-sig.test.js`
(TSG-xx), `app/test/server-trust.smoke.js` (STS-xx).

**Keys.** ES256 everywhere (ECDSA P-256 with SHA-256, signatures IEEE P1363 r‖s): the one curve WebCrypto verifies in every
browser and WebView Trellis ships in, and the device identity's algorithm (§5a). Public keys travel as SPKI DER in base64url;
kid = the first 16 bytes of SHA-256(SPKI); the fingerprint people compare is the base32 of SHA-256(SPKI), 24 characters
(120 bits) in six groups of four.

- **The server's identity key** is made on first start in `DATA_DIR/_server-key.json` (mode 0600, written durably;
  `TRELLIS_SYNC_SERVER_KEY_FILE` keeps it elsewhere). `GET /.well-known/trellis-server-key` publishes `{kid, publicKey,
  alg, createdAt, fingerprint, previous, rotation}`, signed like any answer. The admin page shows the fingerprint;
  `trellis-sync-server key show` prints it.
- **A device's proof key** is a non-extractable ECDSA P-256 key per server address in IndexedDB `trellis-transport`
  (separate from the device identity, so a server cannot link the two), never synced or backed up. The command-line client
  holds no device key (it uses the library token or an API token).

**Signed answers.** Every answer to `/v1/*` (except the replica feed, mail webhooks and the connect endpoint, which no device
calls), `/health` and the key document carries `X-Trellis-Sig: v1;k=<kid>;t=<time>;n=<nonce>;m=<b|s>;s=<sig>` over

    trellis-sig-v1 \n kid \n status \n METHOD \n path+query \n nonce \n time \n mode \n SHA-256(body) \n ETag

where the nonce is the request's own (`X-Trellis-Challenge`, 16–64 base64url characters, sent with every request, or the
proof's nonce). So an answer cannot be altered (body, status, ETag), moved to another request (method, path), or replayed
(the client checks that the nonce is the one it just sent; a genuine answer to an earlier request of the same method and
path, which a cache such as an old service worker replays as easily as an attacker, is refused like a lost connection and
asked again, without the warning: its content is never used, so the replay gains nothing over dropping the request).
Bodies are built in memory and hashed at `end()`; streamed files (attachments, speech models) are hashed before they are
sent (cached by path, inode, size and times); Server-Sent Events
(`/v1/events`, `/v1/live`) sign the head in stream mode (`m=s`, no body hash) and append to every frame a last line
`sig: <sig>` over `trellis-sse-v1 \n kid \n nonce \n seq \n SHA-256(frame)`, so a frame dropped, reordered, replayed from
another stream or altered fails on the client, which then ends the stream. CORS exposes `X-Trellis-Sig` and allows the two
request headers; the inbound gate checks both request headers' exact shapes.

**Signature v2: bound to the credential and the epoch.** A server whose key document says `sig: 2` signs, for a client
that sends `X-Trellis-Sig-Version: 2`, with `v2` over

    trellis-sig-v2 \n (the v1 fields) \n SHA-256(bearer token) | - \n X-Trellis-Epoch | -

so an answer meant for one credential cannot be handed to a request made with another, and the HA epoch is authenticated.
A pin records whether its server signs v2; a pin bound that way refuses v1 answers. Pins made before v2 re-read the key
document once per session (once per run for the command-line client). Devices ignore an unsigned epoch, epochs are capped
at 15 digits, and cluster nodes neither sign nor send one. CORS allows the new request header.

**Pinning (TOFU).** Before its first request to a server address, the app fetches the key document, checks it against its
own signature and pins `{kid, publicKey}` for that address in localStorage `trellis-server-pins` (device-local; never in
sync or backups). Pairing hands the approving device's pin to the new device inside the sealed pairing box (§5d), so a
paired device does not rely on TOFU alone. From then on an answer that is unsigned, signed by another key, or does not
verify is a **hard stop**: the request fails with `status 0, code server_untrusted` (never read as a removal or a wipe),
syncing with that server stops, and an alert dialog explains it. When the server shows a new key, the device follows it only
through a **rotation statement** in the key document, `trellis-rotate-v1 \n oldKid \n newKid \n newPublicKey \n issuedAt \n
overlapUntil`, signed by both the pinned key and the new one and inside its overlap window (chains are followed, at most 16
steps). Without one the dialog shows both fingerprints and a deliberate **Trust the new key**, which works only after
ticking "I compared the new fingerprint and it matches"; it fetches the key again and pins it only if it is the one shown.
Settings → Sync → Server identity, the pairing screens (both devices) and the "Allow insecure connections" switch show the
fingerprint. The command-line client pins the same way in `pins.json` (mode 0600, next to its config), prints the
fingerprint on first contact, stops with exit code 3 and both fingerprints on a change, and accepts a new key once with
`--trust-new-key`. A server without the key document (an older version, or a proxy page in its place) is used unpinned and
Settings says so; once pinned, a server is never used unsigned again. An unsigned `429`, `502`, `503` or `504` (the cluster's
routing proxy answers these itself) is treated as an outage: the client keeps the status and a numeric `Retry-After` only,
drops the body and headers, and raises no alert.

**Proof of possession.** A request with a device credential carries `X-Trellis-Proof: v1;k=<key id>;t=<time>;n=<nonce>;
b=<SHA-256(body)>;s=<sig>` over `trellis-proof-v1 \n METHOD \n path+query \n SHA-256(body) \n time \n nonce \n
SHA-256(bearer token)`. For a credential with a registered key the server checks the key id, the time within ±120 s
(`TRELLIS_SYNC_PROOF_WINDOW_S`, 30–900), the nonce once per key inside the window, the signature, that `X-Trellis-Challenge`
(if sent) equals the nonce, and the body as it is read: a body other than the signed one ends the read with `401 proof_body`
before any handler acts. Refusals are `401` with `code` `proof_required`, `proof_invalid`, `proof_stale` (with `serverTime`:
the app learns the offset from signed answers and retries once) or `proof_replayed`. Because the token's hash is signed, a
proof cannot be moved to another credential, and because the key never leaves the device, a credential copied off the wire
(a TLS-inspection log, a plain-http hop, a proxy's access log) is useless: it cannot be used as a bearer token, nor through
Basic (CalDAV) or the public API.

**Policy** (`TRELLIS_SYNC_REQUIRE_PROOF`): `enrolled` (the default) requires a proof for every credential that has a
registered key and leaves the rest as they were; `all` also refuses full-library credentials without a key (the library
token, the setup key, the recovery-words sign-in, unbound devices) except to register a device or bind a key, so every
device must be paired or bound first; `off` ignores proofs (an escape hatch). **Bearer by design**: API tokens (`tapi_`),
capture tokens, member tokens of shared spaces and connection tokens never take a proof. They are scoped and revocable, and
meant for scripts, shortcuts, integrations and other people's devices that hold no Trellis key; use them over https only.
Server-to-server channels (the replica feed, the cluster's node token) are outside this scheme.

**Migration.** Existing devices keep working unchanged: an unbound device credential is still accepted, and after its next
good signed answer the app binds it (`PUT /v1/devices/:id/proof-key`, proven with the key it registers; `200` once,
`409 key_exists` if another key holds it, which the app records as a conflict and Settings asks to pair again). A paired
device is bound at the pairing's complete step. A key is never replaced in place: a device that lost its key (a new browser
profile, cleared site data) is removed and paired again. The library token keeps working under `enrolled` (it is how the
first device registers); the app replaces it with a device credential at the first sync (§5d), sending its device key with
that registration when the server is pinned, so the new credential is bound from its first use. A key rotation or a newer
key generation replaces the credential (`PUT /v1/devices/:id/credential`) and keeps the device key bound.

**HSTS and plain http.** See §4 "Downgrade to http": two years of HSTS whenever the request is known to be https, preload
only on request, `426 https_required` for authenticated requests over plain http from public addresses.

**Cluster.** Devices see one server identity only when every node and the standby hold the same key. Give them all
`TRELLIS_SYNC_SERVER_KEY_FILE` pointing at one key file, made once with `trellis-sync-server key init --file FILE` and
distributed with the other shared key files (the Helm chart's `server-key` Secret key, the Compose file's shared volume). A
cluster node refuses to start without that variable, or when the file is missing or unreadable, and never makes a key of
its own: nodes signing with different keys would stop every device as an interception the moment its library moved, and a
cluster without identity checks would give up pinning and device proofs without anyone noticing.
A standby never makes a key of its own: it uses the primary's, which arrives with the replicated data directory; while a
standby (or a promoted one still waiting for the key) answers `503`, devices treat that as an outage and ask again, never as
"no key document". Each device keeps one proof key per server identity, so its credential, bound once, works through the
backup address and every node pinned to the same key. Rotation runs on one copy (`trellis-sync-server key rotate
--file …`) that is then copied to every node; nodes reload a changed file within seconds. Proof nonces are remembered per
node; a library is served by one node at a time, so a replay sent to another node meets a node that does not serve it.

**Rotation.** `trellis-sync-server key rotate [--overlap-days N]` (default 30) makes a new key, keeps the old one listed as
previous, and writes a rotation statement signed by both: devices and the command-line client follow it silently during the
overlap; a device that comes back after it ends asks its user. `--compromised` writes no statement and withdraws the old
key's statements: every device stops and asks its user to compare the new fingerprint (the right outcome when the old
private key may be in someone else's hands).

| Party | Holds | Must not be able to |
| --- | --- | --- |
| Network attacker with a valid certificate, after first contact | The path | Change, reorder or replay an answer or event the device accepts; use a bound device credential it saw; make the device accept another key without its user comparing fingerprints |
| Network attacker before first contact | The path | (can present its own key to that device, as with any trust-on-first-use scheme; pairing from a device that already pinned the real key, or comparing the fingerprint with the admin page, closes this) |
| Someone holding a copied bound credential | The token | Sign in anywhere (needs the device's non-extractable key) |
| Someone holding the server's key file | The private key | (can impersonate the server to every device: keep it 0600 and out of reach; rotate with `--compromised` if it leaks) |

**Residuals.** (1) Trust on first use: the first contact of a device that is not paired (the first device of a library, a
command-line client, a device on an unpaired server address) trusts whatever key it is shown; the fingerprint in
Settings → Sync and on the admin page lets a careful user check. (2) A web app served by the sync server over the same
intercepted path is code the attacker controls: pinning protects a device whose app came from elsewhere (an installed
desktop or mobile app, a PWA already cached, the artifact page, another origin), not a page the interceptor itself served.
(3) An existing device binds its credential after its first signed answer: a credential an attacker copied before that
(or from an older app that never binds) stays usable as a bearer token until the device binds, and if the attacker binds it
first with its own key, the real device gets `409 key_exists`, Settings asks to pair again, and the owner should remove the
device from another one. Under `all` the window closes for unbound credentials, at the price of re-pairing older devices.
(4) Bearer-by-design tokens (API, capture, member, connection) stay usable by whoever sees them. (5) The server key sits in
the data directory, so a backup of it can impersonate the server; restrict backups, or keep the key in
`TRELLIS_SYNC_SERVER_KEY_FILE` outside the data directory. (6) Proof nonces are kept in memory per process: a restart forgets
them, so a captured proof could be replayed within its ±120 s window right after a restart. (7) Signatures hide nothing (TLS
and end-to-end encryption do that), and an attacker in the path can always drop traffic. (8) A device whose clock is off by
more than the window is corrected from the server's signed time after one `proof_stale` round trip.

### 5i. The message bus (RabbitMQ / Kafka)

None of this applies with the default `TRELLIS_BUS=memory`: publishing is then a function call inside the process, and nothing
leaves it. With `amqp`, `kafka` or `hybrid` (code `server/src/bus/`, operator guide docs/OPERATIONS.md "Message bus"), servers,
proxies and the control node exchange jobs (webhook, Web Push and e-mail deliveries), cluster broadcasts (map changed,
revocations, cache invalidation) and log events (library changed, audit, connect) through a broker. The broker is
**infrastructure the operator runs, not a party the server trusts**: HTTP stays the source of truth, and a broadcast is only a
hint to ask the control node or a node sooner.

| Party | Holds | Must not be able to |
| --- | --- | --- |
| The broker, or someone with its credentials | the messages in transit and at rest | forge or alter a message (each envelope is HMAC-SHA256 over the exact bytes, `x-trellis-sig: v1=…`, with a key derived from `TRELLIS_BUS_KEY` by HKDF; the comparison is constant-time); read a job (jobs carry webhook secrets and URLs, push endpoints, e-mail text: sealed with AES-256-GCM under a second derived key, with the topic and message id as associated data, so a sealed payload cannot be moved to another topic); replay a message after the age window (24 h, `TRELLIS_BUS_MAX_AGE_MS`; log topics are exempt and rely on id dedup and idempotent handlers); deliver a message twice to the same consumer within the dedup window (an LRU of message ids, `TRELLIS_BUS_DEDUP_SIZE`); make a handler parse an oversized or malformed message (size checked before the signature, the schema after it) |
| A process that can publish but has no key | broker credentials | get anything acted on: unsigned or wrongly signed messages are counted (`bus_rejected_total{reason="signature"}`) and dropped |
| A server with the key | the key | (trusted, like any server process: it already holds the data) |
| Operator | everything | (trusted) |

**What the broker can still do.** It can withhold, delay or reorder messages, and replay one within the age window (the dedup
LRU drops a replay at the same consumer while the id is still remembered). It sees topic names, message ids, sizes, timing
and the message key. Keys are namespace ids (SHA-256 of a token, not the token) and node ids. Event payloads are signed but
not sealed, so an operator's own consumers can read them: library-changed carries a namespace id, a sequence number and a
kind; audit carries the event name, actor, result and a 12-character namespace prefix; connect carries the provider and
operation. None carries a title, note, snapshot, token or secret. Withholding a job delays the delivery. The producing
process's outbox keeps the message until the broker takes it, but cannot make the broker deliver it. Withholding a broadcast
delays a proxy's reaction until its long poll or cache expiry catches up, which is the behaviour without a bus.

**Keys and transport.** `TRELLIS_BUS_KEY` (at least 32 characters, or `_FILE`) is required for any broker mode and is checked
at start. `TRELLIS_BUS_KEY_PREVIOUS` is accepted for verification and opening only, for rotation. Broker URLs, SASL
passwords and the key come from the environment or `_FILE`, are masked by the logger, and are never put in an error or a
metric label. Connections use TLS (`amqps://`, `TRELLIS_KAFKA_TLS=1`, optional `TRELLIS_BUS_CA_FILE`). A plain-text broker
address is refused at start unless it is a loopback address or `TRELLIS_BUS_ALLOW_PLAINTEXT=1`.

**Failure modes.** The broker being down never fails or delays an HTTP request that does not need a job's answer. A job or
event goes to the fsynced outbox (`DATA_DIR/_bus-outbox.log`) first and is sent from there. A full outbox
(`TRELLIS_BUS_OUTBOX_MAX_ENTRIES` / `_MAX_BYTES`) answers 503 `bus_outbox_full` for requests that queue a job, and drops
events and broadcasts (counted and logged), so a broker outage cannot fill the disk. A handler that keeps failing sends the
message to a dead-letter queue after `TRELLIS_BUS_RETRY_ATTEMPTS` (RabbitMQ: the broker keeps the original message; Kafka: the bus publishes `<topic>.dlq`); either way it is signed and sealed like the original.
Residual: the outbox is per process and is not copied to an HA standby (§5e), so a primary lost with its disk loses what
was still queued in it.

### 5j. Assumed breach: what a break-in can take

The sections above keep people out. This one limits what someone who is already in can take, and tells the owner. The design,
its order and what it does not stop are in [ASSUMED-BREACH.md](ASSUMED-BREACH.md).

**Notices and the reading ledger** (`server/src/access-watch.js`, `GET /v1/access`, app `js/sync/access-ui.js`). For every
secret that opens a library from outside (API, capture, MCP, calendar, contacts, webhook and e-mail secrets) the server keeps
counts per day for 30 days: requests, bytes read, whole copies, the busiest hour, and coarse networks (/24 or /48), never a
title, a path or a full address. The owner's devices are told when a secret is made, is used from a new network (a secret
that moves between networks by nature goes quiet after five), copies the whole library, or reads far more than usual; at
most ten notices an hour per library. The same goes to the audit log (`access.*`) and `trellis_access_notices_total`. A
device's own reading is not reported: a phone changes networks all day, and a first sync is a full copy.

**Limits.** A reading secret that passes its budget is paused and refused with `403 secret_paused` on every route until the
owner resumes or revokes it; the answer under way when it passes is still finished. An API token needs the `library`
permission, which the token form leaves unticked, to take the library at once (`/v1/data`, `/v1/delta`). A token or MCP secret
made without an expiry ends after 90 days. Devices and the library's own key are never paused, so a limit never stops the
owner from saving.

**Desktop passwords the page never sees** (`desktop/src-tauri/src/held_secrets.rs`). The WebDAV password and the AI key are in
a keychain service no page command reads. The page names one in `http_request`; the shell adds it as the one header it may
go in, for the origin it was saved for, and a redirect to another origin drops it. Another origin needs a yes in a native
dialog. Script in the page can still use them against their own service while the app is open, and still reads the other
secrets ([ASSUMED-BREACH.md](ASSUMED-BREACH.md) stage 6 lists them).

**Cut everything off** (`POST /v1/access/cut-off`, Settings → Sync → Devices) revokes every such secret at once, signs the
other devices out if asked (they keep their data), and stops what the server sends out for the library: webhooks, before-write
hooks and integrations wait until the owner lets them run again. Push reminders to the owner's own devices and reading a
mailbox go on. Only a full sign-in may do this, never a token.

**Pictures from other sites, desktop app.** An image's address can carry data out as well as a request, so the desktop
page's policy lets it load none (`img-src 'self' data: blob:`). `js/platform/desktop-images.js` asks the shell instead, which
fetches only from a host the person approved for pictures in a native dialog (`image_fetch`, `trustedImageHosts` in
`desktop.json`; every redirect hop too; the answer must be a picture). An approval for pictures opens nothing else. A
picture nobody approved stays a box that names its site and asks when clicked. The note keeps the real address.

**Only contact the places I use** (Settings → General, off by default; `js/security/host-lock.js`). A second content policy
is added to the page with only the hosts set up in settings and those the person added. Browsers apply the strictest of all
policies and never drop one while the page is open, so requests, beacons, sockets, pictures, sounds and documents to any other
host are refused even for script that edits the list or the policy tag. The phone app's own requests ask the same list
before every hop. Refused hosts are shown with an Add button; the list stays on the device and never syncs.

**Hosts the server may contact.** `TRELLIS_SYNC_OUTGOING_HOSTS` is checked in `safe-fetch.js`, before a name is looked up, for
every outgoing request of a library, and for mail folders. The Helm chart's `networkPolicy.egress` lets pods reach DNS, each
other and public addresses on named ports only. Both are off by default.

**Decoys** (`server/src/decoy.js`). The server leaves `_admin-token.txt` in its data directory, and so in every backup; the
owner can make others and leave them where only a thief would look. They look like API tokens and open nothing. One that is
tried gets the answer of any wrong token, the owner's devices and the audit log are told (`secret-decoy`), and every token
and secret address is refused from that address (IPv6: its /64) for a day. Devices and the library's own key are not, so a
decoy can't be used to lock the owner out. A thief who reads and tries nothing is not seen.

**A stolen disk or backup** opens less when the operator sets three things, all off by default. `TRELLIS_SYNC_SEAL_KEY_FILE`
keeps the key of stored integration credentials outside the data directory; the values are sealed again with a new key, so
the one in an older backup opens none of them. `backup --seal` seals a backup to a public key whose private half the server
never has (`server/src/backup-seal.js`: X25519, HKDF-SHA256, AES-256-GCM for each file; names hidden, sizes not; secret, not
signed). `TRELLIS_SYNC_AUDIT_HEAD_URL` sends the audit log's newest hash elsewhere, and `audit verify --head` then shows a log
that was rewritten or cut. Whoever controls the running server can still use the keys it has while they are there.

**Not stopped:** a thief on the owner's network looks normal; one who reads slowly stays under the budget; what was copied
stays copied; an approved picture host sees what is asked of it. With the switch off, a browser page may load images from any
host. With it on, script in the page can still make the browser open an address (no policy stops that), use WebRTC, or edit
the stored list for the next start; in the phone app, script in the page can call the native request itself.

Tests: `access-watch.test.js` AW-01 to AW-11, `access-ui.smoke.js`, `desktop-images.smoke.js`, `cargo test ssrf_guard`, `host-lock.smoke.js` HL-01 to HL-05, `outgoing-hosts.test.js` OUT-01 to
OUT-04, `k8s.test.js` OOPS-K14, `decoy.test.js` DCY-01 to DCY-05,
`sealed-secrets.test.js` SS-06 and SS-07, `backup-seal.test.js` BSL-01 to BSL-04, `audit-anchor.test.js` AAN-01 to AAN-03.

## 6. Plug-in sandbox

A plug-in runs in `<iframe sandbox="allow-scripts">` without `allow-same-origin`, so it has an opaque origin: no access to the
page's DOM, cookies, localStorage, IndexedDB, the sync keys, the AI key or the sign-in. It can't open pop-ups or navigate the
top window. It talks to Trellis only with `postMessage`; the page answers only messages from a running plug-in's frame, at most
60 calls per second, 100 new items per plug-in run, arguments truncated, results structured-cloned.

What it can reach through the API: list / add / update / complete tasks (500 per list), projects, tags, perspectives, toasts,
command buttons and simple dialogs (`ui.alert`, `ui.confirm`, `ui.prompt`, `ui.form`, all escaped).

Gaps closed in wave 11:
- **Package plug-ins (installed from a manifest) now get only their manifest's permissions** (`tasks.read`, `tasks.write`,
  `projects.read`, `projects.write`, `ui.commands`, `ui.panel`, `network`): API calls outside them are refused, and without
  `network` the frame carries a CSP (`default-src 'none'`) that blocks every request, so it can't send task data anywhere.
- In the PWA served by the sync server the page's CSP nonce is passed into the frame's scripts (srcdoc frames inherit the
  policy).
- (Red team R11-01) Hooks (`trellis.hooks.*`) need `tasks.read` to register, and the `beforeAdd` / `beforeModify` hooks and
  their answers need `tasks.write` too; an API call the permission table doesn't know is refused to package plug-ins. A
  plug-in hook only hears about writes to records of the open workspace (not other workspaces, spaces or background
  sweeps), and an answer naming a project that isn't in the open workspace has its `projectId` dropped.

Still open (residual): pasted plug-ins (no manifest) keep the full API and can reach the internet, as their warning says; a
plug-in with `tasks.read` + `network` can exfiltrate tasks it lists. Plug-ins shared through sync need a per-device "Allow"
(`app/js/integrations/plugins-api.js`; SHA-256 pinning of that approval is being added by the app red-team fixes).

### Security audit fixes (December 2026)

A full audit of the server, app, native shells, build and deploy found 2 critical, 17 high and about 26 medium, low and
informational issues. All are fixed with regression tests, except the residuals listed at the end of this section.

- **Sync integrity.** With encryption on (the e2e personal library or an e2e space), the fallback is always the sealed
  snapshot exchange, never the plain one; with no sealed exchange the sync stops. Signed answers v2 (§5h) bind an answer to
  the credential and the epoch.
- **Server authentication and accounts.**
  - A credential that must prove possession is refused over Basic (CalDAV) under every policy, `all` included
    (401 `proof_required`).
  - A secret made with a device credential (public API tokens, webhooks, `/v1/join` with the phrase sign-in) goes when that
    device is removed. A deleted account's member tokens are revoked.
  - Lock-outs (administrator codes, account sign-in, step-up, passkey sign-in) count attempts in flight, so a burst of
    concurrent guesses is judged only up to the limit (`src/attempts.js`).
  - WebAuthn's relying party id and origins come from `TRELLIS_SYNC_PUBLIC_URL` or the `*_RP_ID` / `*_ORIGIN` settings,
    never from the request's Host. Without them passkeys work only on loopback (409 `passkeys_unconfigured`).
  - Over https only the `__Host-` account cookie is read. A password reset answers in the same time whether or not the
    account exists. Device and organisation counts and the storage budget are taken under locks.
  - Administrator ids are looked up as own keys of the account file.
  - GDPR export and deletion cover the spaces a library created and still owns or belongs to; a space handed over is not
    purged, and the library's memberships are removed.
- **Server files and logs.** Attachments and other files are opened once; size, ETag, signed hash and body come from that
  one handle, and a stream error never reaches `uncaughtException`. Logs redact `/omni/in/<s>`, `/hooks/ws/<provider>/<s>`
  and the `tomni_`, `tws_`, `tpat_` and `tcon_` prefixes.
- **Spaces, live and merge.**
  - Ids that name `Object.prototype` members are refused.
  - A role change ends that member's live streams at once.
  - Live streams have a per-tenant share (`TRELLIS_SYNC_LIVE_MAX_SUBS_TENANT`).
  - E2e spaces no longer report a `delivered` count.
  - Replacing or deleting an attachment follows project roles. Space chat exposes only `chat/` files.
  - Sealed comments are capped at 300 a day per key.
  - `GET /v1/spaces` leaves out spaces the library has left.
  - A space's budgets follow its owner's plan. The merge budget counts the stored records a merge goes over.
- **Integrations and outgoing requests.**
  - The workspace token goes only to the Graph host.
  - A stored secret stays with its address's origin.
  - Schedulers run each library separately.
  - Task-source host names are checked when each call is made (private and unknown hosts get the same message), so a name
    that later resolves to a private address is still refused. Names are no longer refused when saved.
  - On-demand digest mail is rate-limited.
  - Webhooks refuse control characters, and e-mail in strips them.
- **HA and deploy.** A standby refuses every write by default. The shipped Caddyfiles drop a client's `X-Request-Id`,
  `traceparent` and `tracestate`. Behind any other proxy or ingress the server still never adopts a client's request id.
- **App: records and rendering.**
  - Record ids are checked wherever records enter: the Store seam, delta sync, backup import and the server. An id with
    quotes, angle brackets, `&`, a backtick, whitespace or control characters, or over 200 characters, is refused, and
    lists and references drop such ids. Tasks, projects and pages get their field types at the seam (numbers finite,
    lists arrays, text strings), and the row, sidebar, drawer and project-page sinks escape or coerce what they print.
  - Each part of the screen draws in its own try, so one bad record cannot stop the others (Settings stays reachable).
  - An object or list where a colour or link belongs is dropped, tag colours included; row and board colours go through
    `safeColor`.
  - A two-click confirm counts only when the app armed it on an earlier click; `data-confirm` arriving in markup does not.
    Space actions (`spu-`, `spx-`, `rsp-`) and the sharing dialog's actions that change access run only from controls the
    app drew in its own panel. A member's role change is proposed first and made by a separate button.
  - The plug-in host is recognised by element reference, not by id.
  - In a space workspace a remote attachment or cover waits until opened, and a remote PDF is a link rather than an
    embed. Inline attachment data must be local (`data:` or `blob:`).
- **Content Security Policy and third-party code.** The CSP lists exact pinned CDN files instead of whole hosts, in the
  page, the server's headers and the builds; style and font sources name only KaTeX's stylesheet and font folder.
  `*.claudeusercontent.com` is gone from `script-src`, and `claude.ai` stays only in the artifact build. The desktop
  shell's `script-src` is `'self'` without `'unsafe-inline'`, with `base-uri` and `form-action` added. Mermaid is 10.9.8,
  loaded lazily (`js/notes/mermaid-render.js`): strict security level, `htmlLabels: false`, markup in labels passed as
  text, and the SVG it returns sanitised with DOMPurify's SVG profile before insertion.
- **App.**
  - Remote images inside spaces wait for a click in every renderer: transclusions, whiteboard notes, view cells, history and
    PNG export. Outside spaces, images load without a referrer, and PNG export never fetches remote media.
  - The "removed from sync" notice comes only from this tab's own wipe record.
  - Share-target POSTs, like share-sheet navigations, add nothing until Add: only share-sheet navigations are kept, and a
    cross-site POST is redirected to the app.
  - The plug-in bridge checks ids as own properties. No-network plug-ins run in a worker: no DOM and no WebRTC (the CSP
    `webrtc` directive is not enforced by Chromium).
- **Command line.** Shell completion treats project, tag and command names as data: never word-expanded or evaluated, and
  replies are shell-quoted. Names with whitespace, control or format characters are not offered.
- **Desktop.** Calendar feeds no longer skip the outgoing-request approval. A feed's host needs one approval as a calendar
  source (fetch_ics only, GET, iCalendar body); redirect hops of an approved feed to public https hosts are allowed. The
  update check is the only built-in exception.
- **Android.** App-data backup and device-to-device transfer are off.

- **Residuals closed (follow-up wave).**
  - Writes reuse an in-memory copy of each library while `data.json` is unchanged on disk since this process wrote it
    (`TRELLIS_SYNC_LIBRARY_CACHE_MB`, default 256, `0` turns it off). A small write to a 45,000-task library dropped from
    about 970 ms to about 200 ms.
  - Digest and reminder mail go only to an address the account has confirmed: `POST /v1/integrations/email/verify` sends a
    link (`tmv_` token, 24 hours, 3 an hour and 5 a day); an unconfirmed address gets `403 mail_unverified`.
  - An attachment is served only while a record that can see it still lists it by id, not by name.
  - Tokens made before device tags are listed under Settings → Sync → Devices → "Not tied to a device" and can be removed there
    or alongside a device. `TRELLIS_SYNC_LEGACY_TOKEN_DAYS` (default `0`, off) retires them after that many days.
  - Outside spaces, a remote attachment or cover on a record that came from outside (an import, a connector, a shared
    record) waits for a click; the app sends no referrer (`<meta name="referrer" content="no-referrer">`).
  - Webhooks, the before-hook, Nextcloud, OmniProject and websocket targets are checked when saved and again when called,
    against the address actually connected to.
  - Signed answers v1 are off for a new data directory and stay on for an existing one until turned off
    (`TRELLIS_SYNC_SIG_V1`, choice recorded in `_transport.json`). Cookie sessions sign `s:<session id>` and send
    `X-Trellis-Session`. The app and command line always ask for v2. The legacy epoch is accepted only before a device
    holds a signed one.
  - The server always makes its own request id. `TRELLIS_SYNC_UPSTREAM_IDS` (with `TRELLIS_SYNC_TRUST_PROXY`) and
    `TRELLIS_PROXY_UPSTREAM_IDS` log a proxy's id as `upstream_rid` beside it.

**Residuals.**
- `data.json` is still written whole on each change (about 2 ms per MB). A cold cache, a whole-library upload, a scoped
  member's write, a before-hook and a full read still parse the whole library.
- A device holding an epoch from before signed epochs accepts the server's signed epoch once.
- A third-party client that verifies only v1 signatures needs `TRELLIS_SYNC_SIG_V1=on`.
- A remote attachment in the owner's own records still loads when opened (the data is the owner's own), without a
  referrer.

### Server reliability fixes (December 2026)

- **State files fail closed.** `_admin.json`, `_saas.key`, `_epoch.json`, `_setup.json`, `_transport.json`,
  `_untied-tokens.json`, `billing.json` and the control node's `moves.json` are read by one helper
  (`src/durable-file.js` `readState`): only a missing file gives the default. A file that cannot be read or parsed stops
  the server (or the request) with `state_damaged`, naming the file but never its content, and is never overwritten with
  defaults, so a damaged file cannot reopen the first-administrator setup, replace the accounts key, unfence a node or
  let retired tokens sign in again. All of them are written by one atomic, fsynced writer (`writeState`). Recovery:
  docs/OPERATIONS.md "Damaged state files".
- **Feature switches** in `src/config.js` take one grammar (`1|true|yes|on`, `0|false|no|off`, any case); any other
  word stops start-up, so a misspelled value cannot leave an outgoing-request feature on.
- **SMTP client.** Replies are read with line and size limits (`MAX_REPLY_LINE`, `MAX_REPLY_LINES`); an address with a
  line break is refused inside `sendMail` as a second layer behind the callers' validation.
- **Web Push** `sendPush` has no fall-back to the built-in `fetch`: the caller passes the SSRF-safe fetcher.
- **No test switch in production code.** The cluster's slow-final-copy test hook is an injected option, not an
  environment variable.
- **Audit log.** A failed write is logged at error level and counted (`trellis_audit_write_failures_total`); see the
  "Audit log tampering" row of §4.

### Server, MCP and project features (December 2026)

- **Integration credentials sealed at rest** (`src/sealed-secrets.js`). Every stored integration credential (the table
  in §1) is sealed with the sealing the IMAP watcher already used: AES-256-GCM, a fresh 12-byte IV per value, the 32-byte
  key in `DATA_DIR/_imap.key` (0600, replicated to a standby), the library as additional data, so a sealed value moved
  into another library does not open. A primary seals the plain values an older server left on its first start, with the
  durable writer (temporary file, fsync, rename), so the plain copy is replaced. A value that does not open fails closed
  (`sealed_unreadable`); it is never read as "no credential" and overwritten. **What it does not do:** sealing protects
  copies of state files (a stray read, a volume snapshot of the namespace folders, a backup that leaves out the key). It
  does not stop an attacker who controls the host or the server process, or who has the whole data directory: the key
  sits next to the data and the server must be able to open the credentials to use them. A full backup made with
  `trellis-sync-server backup` contains the key; keep it as private as the data. Blocks of the old plain files may stay
  on disk until the file system reuses them.
- **MCP secrets.** Named secrets (`POST /v1/mcp-keys`, full library tokens only) travel in the `Authorization` header,
  so they stay out of URLs, proxy logs and browser history. New ones are read only; `capture` allows `trellis_capture`
  only; `write` allows the changing tools; a project limit keeps the secret to those projects' tasks and refuses the
  whole-library tools. The legacy path secret (`/mcp/<secret>`) keeps every scope so existing connectors keep working;
  revoke it (`DELETE /v1/mcp-url`) once a client uses a header. A cursor of the list tools is a position bound to its
  filters, never a credential. Tool results carry an `origin` per task and no instructions for the model; text from
  e-mail, webhooks, forms or task sources remains untrusted input for the client.
- **security.txt** names the private advisory form; an operator can point it at their own contact
  (`TRELLIS_SYNC_SECURITY_CONTACT`, https: or mailto: only).

### Page security, storage and AI (December 2026)

- **Content Security Policy.** `base-uri 'none'` in the page's meta policy (`app/index.html`), the built outputs derived
  from it (`scripts/build-web.js`), the desktop shell (`desktop/src-tauri/tauri.conf.json`) and the server's header
  (`server/src/security.js` `webAppCsp`); nothing in the app uses `<base>`. The server's `object-src` is
  `'self' blob: https:` like the page (no `data:`). Two allowances stay on purpose: `object-src https:`, because a PDF
  attachment or link given by web address is shown in an `<object>` (`app/js/notes/app-link-previews.js`, after the
  `W10A.pdfUrlOk` check); and `script-src blob:`, because plug-in frames (`srcdoc`, which inherit the page's policy) run
  the plug-in's code as a blob script through the hashed loader in `app/js/integrations/plugin-runner.js`. Pinned by
  `app/test/csp-hashes.test.js`, `server/test/security-headers.test.js` (SEC-H03) and `app/test/redteam-client.smoke.js`.
- **Tabs: one writer, change notices.** `app/js/core/tab-writer.js` (Lazy group "tabs", loaded when idle): with Web Locks one tab holds the
  lock `trellis-writer` and runs automatic sync (`app/js/sync/auto-sync.js` asks `TrellisTabs.writer()`); the others wait
  for it. Every tab still saves its own edits. After a save a tab posts `{v, tab, tasks?, projects?, pages?, settings?}` on
  the BroadcastChannel `trellis-changes`: record ids only, never content. A receiving tab checks the message with
  `TrellisInbound.guard("bc.changes", …)` (exact keys, ids capped, extra keys refused), then reloads only those ids from its
  own storage; a record with an unsaved local edit is skipped. Nothing is read from the message beyond ids, so a page on the
  same origin that posts on the channel can at most make a tab re-read its own storage. Not in the sandbox, in a sealed
  (locked) session, or for storage kinds other than the browser's. Without Web Locks every tab acts as before. Test:
  `app/test/tab-writer.smoke.js`.
- **Strict durability.** IndexedDB transactions that write the change log or the device meta (sync state, acknowledged
  operations) are opened with `durability: "strict"` (`app/js/core/storage.js` `drain`).
- **Release file manifest.** The release workflow builds the PWA output and writes `trellis-web-<tag>-manifest.json`
  (`scripts/web-manifest.js write`): format, version, algorithm and the SHA-256 of every file, keys sorted, so the same
  build gives the same bytes. It is listed in SHA256SUMS and covered by the build attestation. `web-manifest.js verify
  <manifest> <url>` fetches every file from a running server (http(s) only, no credentials, no redirects) and reports
  files that differ or are missing; nonces the server adds to `<script>` tags are removed before hashing. Exit 0 all match,
  1 a difference, 2 a usage or network error. Tests: `scripts/web-manifest.test.js`, SEC-H05.
- **Integrity-Policy, report only.** The server's static web handler (`server/src/webapp.js`) sends
  `Integrity-Policy-Report-Only: blocked-destinations=(script)` with HTML pages. It reports scripts without SRI metadata in
  browsers that support it; it blocks nothing.
- **AI session rule.** `app/js/ai/ai-writer.js` section 0. Outside content is an imported or sent-in record (`RTC.ext`),
  a shared space's record or any record while a space is open, and an attached file or attachment added as page chat
  context. When any of it is in a model's context (the AI chat, "Make changes", the writer, the page chat), three things
  change, with no extra model call: the context is sent as one line of JSON (line breaks, `<`, `>`, U+2028 and U+2029
  escaped) between the lines `BEGIN CONTEXT DATA` and `END CONTEXT DATA`, after a sentence saying it is data and before
  the request, so text inside it cannot end the block; the answer is marked `outside` and the changes it leads to (writer
  Replace / Insert on that record, action items, Add to page from the chat or the page chat) go only to the review list
  (`app/js/ai/ai-build.js` `AIB.review`), where nothing is written before Apply; and a notice says so. Tasks made or changed
  by AI get an activity entry (`field: "ai"`, provider and model, time of the answer). Remote images in AI answers stay
  held (`TrellisSafe.aiHTML`). This does not stop a model from being misled by the text; it closes the paths where its
  answer would change records without a look first. Test: `app/test/ai-session.smoke.js`.

## 7. Known residual risks

- **Transport hardening (§5h).** First contact with an unpaired server address is trust on first use; a web app served by
  an intercepting proxy is the proxy's code (pinning protects installed apps and pages from another origin); an existing
  device's credential is bearer-only until its first signed answer binds it (an attacker who copied it earlier can bind it
  first, which the device then reports as a conflict); API, capture, member and connection tokens are bearer by design;
  the server key in the data directory travels with its backups; proof nonces are remembered per process, so a restart
  reopens the ±120 s replay window once.

- **Operations: metrics, traces, containers (package o-ops).** (1) The metrics endpoint shows operational facts to whoever holds its token: request rates per route group, the number of libraries, disk space, the HA role and lag, authentication-failure counts. That helps an attacker time an attack; keep the listener on a private network and the token secret. (2) Without a token the listener only binds to loopback, but anything that runs on the same host (or in the same pod network namespace) can read it. (3) Trace spans go to a collector the operator chooses, in the clear over `http://`; use `https://` beyond a private network. (4) The image ships the Alpine C/C++ runtime without a package manager, so a library fix needs a rebuild: watch the scan and Dependabot. (5) The Compose single-host HA pair protects against a crashed process, not a lost host. (6) The k3s test applies the manifests, not a real ingress controller, Prometheus Operator or multi-node scheduling; the cluster mode was checked by dry run only (its code is a separate package).
- **Cluster (package o-scale, §5e).** (1) The node token is one shared secret: whoever holds it can read and move any
  library, place namespaces and forward admin calls under any administrator's name. Keep it in a secret store, send it
  only over TLS or a private network, and rotate it on every component together if it leaks (a restart of each). (2) The
  proxy's secret index links secrets to libraries (which hashes belong together), and the proxy sees every request in the
  clear when it terminates TLS; a compromised proxy is a man in the middle for every library (as a compromised single
  server would be for its own), though sealed libraries stay sealed. (3) Publish slugs and shared-space ids are unique per
  node only: if two nodes mint the same slug (very unlikely for generated slugs, possible for chosen aliases), the
  proxy routes it to whichever index answered first. (4) With the file lock, only the leader writes the control audit log;
  a follower's refused node tokens are counted but not audited. (5) A library that moved away keeps its read-only copy on
  the old node for `TRELLIS_CLUSTER_GRACE_MS` (default one day): delete earlier by hand if a move was for legal reasons.
  (6) An IMAP watcher of a library that moved away keeps polling on the old node until that node restarts: its writes are
  refused there (the copy is read-only) and its receipts stay unchanged, so the new node imports the same mail. Nothing is
  lost or doubled; the cost is wasted polling and error lines in the old node's log.
- **Warm standby (package n-ha).** (1) Without a witness, fencing has no shared arbiter: during a network partition in
  which the two servers cannot see each other but devices reach both, both can accept writes until someone fences one;
  client-side merging and the restored-server flow limit the damage, and the losing side's files are kept in
  `_before-standby-<time>/` when it is rebuilt, but a change made only there needs a manual look. Use a witness
  (`TRELLIS_SYNC_WITNESS_URL`: only the holder of its write lease takes writes), STONITH, a single floating IP or one DNS
  name (docs/OPERATIONS.md). With a witness the trade-off moves to availability: a primary that cannot reach the witness
  stops taking writes within one lease length, so a witness outage stops writes on the pair (reads continue); the lease's
  safety assumes the two clocks run within 20 % of each other in rate, and someone holding the witness token can take the
  lease (a denial of service on writes, no data access: the token opens nothing else). A promotion with the witness
  unreachable is refused rather than risked. Writes that bypass client routes (the admin page's own settings) are not
  gated by the lease. (2) A device trusts the epoch a server claims: a malicious or compromised server can claim a high
  epoch, after which the device refuses the honest server until the person reconfigures sync (a denial of service, not a
  data leak: data stays sealed in encrypted libraries, and a rollback of sealed data still meets the replay check). (3)
  The replica token reads the whole data directory, including `_admin.json` and every library's (sealed or plain) data: it
  is as sensitive as a copy of the disk; rotate it if it leaks (set a new one on both servers and restart). (4) A
  multi-file operation can be seen half applied on the standby; devices re-push on failover. (5) A standby a little behind
  shows encrypted libraries the restored-server prompt (the replay check sees an older sealed copy); confirming it merges
  without loss, but a person could confirm a real rollback by mistake. (6) Model check of the failover rules
  (`server/test/ha-model.test.js`, about 10 s in CI): a breadth-first explicit-state checker explores every interleaving
  of two servers, one witness and the environment (lease requests and answers delayed, lost or timed out, partitions of
  any pair and healing, a crash or graceful stop and restart, witness restarts, promotion, the offline `promote`, the peer
  check, pulls, re-seeding, clients writing to either server with the commit after the gate, and time steps with each
  holder clock 20 % slow or fast against the witness's) within small bounds: a ttl of two time steps, epochs up to 2, one
  crash, one offline promote, one lease request per process in flight (about 1.4 million states over four scenarios). It
  checks in every state and step: at most one server would accept a write; every write commits while the witness counts
  the committer's lease as live (so two servers' writes never overlap in real time); epochs only rise; two servers never
  acknowledge writes under one epoch; every acknowledged write is on the current primary or was acknowledged under a lower
  epoch, so its device re-pushes it. Replication stays asynchronous: the checker shows the promoted standby can lack the
  last acknowledged writes (the recovery-point window), closed only by the devices' re-push. Without a witness it finds two
  writers after a partition, as (1) says, and, with arbitrary operator actions, two servers on one epoch. Deliberately
  broken rules are caught (a holder fraction of 100 %, clocks further apart than 20 %, a lease counted from the answer, an
  epoch not raised on promotion, a takeover granted while the old lease runs). It found three defects, now fixed with
  regression tests: a write that passed the gate committed after its lease ran out (a slow upload; every commit now
  re-checks the lease); the app restarted after a promotion released the lease it had just taken, and a late release could
  end the fresh app's lease (it is kept now); a fenced node promoted again reused the epoch it was fenced by (promotion and
  re-seeding now go above it). Not modelled: the devices' minimum-epoch check, two lease requests of one process in flight,
  the time between the commit-time check and the rename (a disk slower than the lease's 20 % margin could still commit
  late), writes outside the data and attachment paths (`_secrets.json`, admin settings), the devices' merge.
- **Server administration (packages l-auth, m-webauthn).** (1) Passkeys and security keys are phishing resistant, but TOTP
  and recovery codes are not, and both stay accepted unless phishing-resistant MFA is required; even then a recovery code
  (break-glass) opens an Account-only session in which its holder can remove the administrator's passkeys (while TOTP
  remains) and add their own: anyone holding the password and a recovery code can take the account over. Keep recovery
  codes offline; every use is audited with `bypass`. Attestation is not verified (no trust store): the server cannot tell
  a hardware key from a software one, so `hwk` / `swk` follow the backup-eligible flag the authenticator reports, not a
  proof. A synced passkey (or one with a counter of 0) cannot reveal a copy through its counter. Adding or removing a passkey
  from a full session needs a fresh factor first (a passkey when the policy is on). Single sign-on `amr` / `acr` are whatever the provider
  asserts, and many providers need configuration to send `amr`. Passkeys need the page opened under a host name (the RP
  id), not an IP address. (2) The TOTP secrets sit in `DATA_DIR/_admin.json` (mode 0600) in the clear, like the server's other keys: the
  server must compute codes, and a key next to the file would not help against someone who can read the data directory.
  (3) Anyone with write access to the data directory can rewrite the whole audit log and `_audit.head` consistently, or add
  an administrator: the chain shows edits, not a full rewrite. Keep a copy of `_audit.head` off the server. (4) The
  library token and setup key still register devices and manage their own library's tokens (that is day-to-day use, and the
  token already reads everything); only server-wide powers moved behind an administrator. There is no route that deletes a
  library. (5) Space membership is managed by each space's owner and admins in the app; the server administrator sees spaces
  read-only. (6) Admin sign-in over plain http is possible with `TRELLIS_SYNC_ADMIN_ALLOW_HTTP=1` (cookie without
  `Secure`): only on a network you trust. (7) The admin page is English only (the app's Settings → Sync → Devices links to
  it with translated text).

- **App lock is not encryption unless encryption at rest is on.** The first start asks for it, and a person may decline. Then a
  lock only hides the app's screens; the local library
  stays readable to anyone with access to the browser profile, and a short PIN can be guessed offline from its hash. With
  encryption at rest (passphrase locks only) the library, backups, page history, large attachments and AI chats are sealed, but
  ids, counts, sizes, device meta outside the vault and the rest of the list in section 4 stay plain, and a weak passphrase can be guessed
  offline (one PBKDF2-SHA256 run of 600,000 iterations per guess; Argon2id is a planned hook). See "App lock" in section 4.
- **Remote images in imported text are held until clicked** (owner decision, round 20). Outlook flagged-mail previews, issue
  tracker bodies and other text from an external source (a task with `ext`, `importId`, `importBatch` or `formSource`, or made
  by a webhook, capture or mail on the server) render with remote
  images as "Image from <host> (not loaded). Load it" buttons and without remote audio / video, the mechanism shared spaces
  use (`app/js/security/client-hardening.js` `RTC.hold`, also in the rich-text editor); nothing is requested before the click.
  Notes the sync server pulls from a one-way task source, and the notes of incoming webhooks, capture and form answers, pass
  email-in's `inertImages` (`server/src/integrations.js`, `push-hooks.js` `hookIn`, `service.js`).
  `inertImages` writes `![` as `\!\[` (both escaped: marked unescapes `\[` inside a link label) and drops the title of
  every line shaped like a block-editor embed, whatever its address holds; the fuzz target `inert` checks the rendered
  result (docs/testing-fuzz.md). Every later render of the block editor (an edit, a synced change, a re-rendered block) keeps a held image held.
  Residual: a two-way source's notes are stored as they are (rewriting them would write back to the tracker); the app holds
  their images.
- **Refresh tokens in the secure store** (owner decision, round 20). Dropbox and Microsoft tokens were already sealed in the
  secrets vault on the web (AES-GCM, non-extractable IndexedDB key); in the desktop and mobile apps the refresh tokens now live
  in the OS keychain / secure storage that holds WebDAV and sync-server secrets, moved there once from the vault (and from any
  plain device meta, which the first load already moved), with nothing plain left; exports, backups, recovery snapshots and
  sync snapshots never carried them, and redaction learns refresh tokens from token-request bodies (window.fetch and the apps'
  native HTTP) so the debug log can't record them. A keychain that refuses a write (Linux without a Secret Service) leaves the
  token sealed in the vault, moved later; a refused delete at sign-out is retried at every start and the token is never read
  back; "Forgot it? → Erase" deletes every keychain entry Trellis made. **On Android** the store is
  `@aparajita/capacitor-secure-storage` (AES-256-GCM, the key in the Android Keystore, the file left out of backups; `androidSecrets`
  in js/platform/platform-pure.js). On iPhone and iPad `capacitor-secure-storage-plugin` stores in the system Keychain (after first
  unlock, not synchronised). `includePlugins` in mobile/capacitor.config.json gives each app only its own: that plugin's Android side
  encrypts with RSA and PKCS #1 v1.5 padding and is not built (AND-04). Residual: in a browser where the vault can't work (no IndexedDB / WebCrypto) tokens stay in memory or, from
  before, in device meta.

- **Artifact, `file://`, desktop and mobile builds have no CSP header.** The server's CSP only covers the PWA it serves. A CSP
  meta tag for the other builds, SRI for CDN scripts and vendoring KaTeX / Mermaid / fonts are being added by the app
  red-team fixes; the server policy should then be kept in line with that meta tag.
- `style-src 'unsafe-inline'` (the app styles elements inline) and `connect-src *` (user-configured endpoints) in the web
  app's CSP.
- Task-source tokens, webhook signing secrets and the Slack URL are stored sealed on the server (server/src/sealed-secrets.js,
  file mode 0600), but the server can open them: it needs them to call those services. Its key lies in the data directory
  unless `TRELLIS_SYNC_SEAL_KEY_FILE` names another place (section 5j). Server tokens in `TRELLIS_SYNC_TOKENS` are plain text in the environment (use
  `TRELLIS_SYNC_TOKEN_HASHES`).
- Client secrets in the browser (sync server token and device credential, WebDAV password, remembered sync keys, the AI key,
  pull-request tokens) are sealed in the secrets vault under a non-extractable IndexedDB device key (in the apps the sync
  secrets are in the OS keychain), which protects against copying storage, not against script running in the page.
- Rate limits and running totals are in memory: a restart resets them; several server processes don't share them.
- Delta node ownership (R6-01) is trust on first use: a node without a bound key (an older client that sends none, or a log
  whose binding table is full) can still be pushed as by any write-capable token of the sync space, and a peer that binds an
  older client's node id before that client upgrades makes the client's delta pushes fall back to snapshot exchanges (no data
  is lost). A token that can write can already change the library directly, so this only adds a targeted way to demote a
  device to snapshot sync.
- Encrypted delta sync: a server can withhold the newest batches of every device at once (no later batch then names them) or
  serve a device nothing new (freeze), as it can with snapshots (since the freshness signals, section 5, this is noticed
  within the warning threshold when the device list, a regular heartbeat or another device's sealed mark contradicts it); it can drop batches only by also dropping every later batch
  that names them, which `gap` / `withheld` catch once any of them arrives. A sealed snapshot written by an older client
  names no vector (and one a new client writes on that base, while the server names more coverage than it authenticated,
  is sealed `partial`). Since R6-03 the server's coverage vector for such a snapshot is only a claim, never authenticated
  state: it cannot make a genuine batch a replay or a gap (the node re-anchors on its first batch past what the device
  authenticated, at most claim + 1), and replay, fork and tamper checks use only authenticated positions. What a malicious
  server can still do in this mixed-version case: for a node it claims coverage of, withhold that node's batches up to the
  claimed number without `withheld` or `gap` firing (the device does not ask for them and treats the snapshot as carrying
  them), and skip batches once at the re-anchoring step; so it can keep a device silently behind for that node until a
  snapshot with a complete sealed vector is written (any new client's compaction once the claims are resolved). The merge
  still never loses data a device holds; a hidden batch returns with its sender's next snapshot or batch.
- Per-writer rollback detection can't tell an old copy written by a device it has not heard from before; the merge's
  newest-edit-wins rules limit what a replayed older snapshot can do (it can't undo newer local edits or deletes).
- A sync server restored from a backup serves sealed copies older than the ones its devices saw, which the rollback rule
  refuses; nothing tells a restore from a replay. After a `rollback` error from "Sync now", Settings → Sync offers "The
  server was restored: use its copy…" with a warning that it may otherwise be a replay; confirmed, the device forgets the
  per-writer counters (`SyncEnc.acceptOlder`, `app/js/sync/sync.js`) and merges the older copy (newest edit wins, so its
  own newer edits and deletes stay) and uploads the result. Someone who can trick the person into confirming can replay
  an old copy once, with the same limits as above (k-data; app/test/server-backup-drill.smoke.js KBK-03).
- ~~After a key rotation a device that already held the old key keeps writing under its own (older) salt once it is given
  the new passphrase.~~ **Closed by package l-crypto:** the key generation sealed in every envelope makes such a device
  follow the newest key and write only under it (above, section 5 "Key rotation"; app/test/key-derivation.test.js LCR-08).
  Asking for the new passphrase still never replaces the key of the device's own salt (k-data, app/test/render-safety.test.js
  W11X-U08, app/test/sync-interrupted.smoke.js KIN-07). Remaining limits: the old keys stay on each device, read-only, until
  "Forget old keys", and someone who still has the **old** passphrase can still read data sealed before the change; a device
  that was offline through the rotation and has not yet opened data under the new key knows nothing of it: someone with the
  old passphrase and write access to the server could seal data under a fresh salt with a higher generation, and if the
  person then types the old passphrase when that device asks, the device follows that key (it never follows a key it
  cannot open, and once it has opened data under the newest key, a retired salt or a lower generation never moves it). A device on a version before 2.0.0-beta.1
  cannot open Argon2id data: server and delta sync stop with "key-derivation settings Trellis doesn't accept" and push
  nothing, file sync skips the newer device's file (listed as skipped). Update every device, then let one with the
  passphrase write. A device holding only a remembered PBKDF2 key (no passphrase typed since) is asked for the passphrase
  once after another device moved the library to Argon2id; so is a `trellis` CLI with a stored key. A device that follows a
  key that another device upgraded (same passphrase) may still warn that registered recovery words "may be out of date"
  (their noted salt changed); "Update phrase sign-in…" clears it.
- The DOM safety net covers elements added after load; the event-attribute list is long but finite.
- With DOMPurify loaded, `notesMarkdownHTML` keeps `data-*` attributes from raw HTML in a note (DOMPurify's default), so a note can contain a button carrying an app `data-act` (a click runs that in-app action, no script). Fix: `ALLOW_DATA_ATTR: false` in its DOMPurify call (`app/js/tasks/markdown-notes.js`, owned by the app red-team fixes; the app's own links are added after DOMPurify, so they are unaffected).
- Document conversion runs LibreOffice, a large C++ parser, on files users upload. The server removes macros, scripts, objects
  and external references before conversion (namespace-aware since R7-01), runs soffice with macros off, no network content
  providers, a timeout and no inherited environment, and on Linux inside a bubblewrap / unshare sandbox with no network and
  no view of the data directory. What remains: a memory-safety bug in LibreOffice's parsers would run code with read access
  to the sandbox's read-only system directories (`/usr`, the font and loader files) and write access to its run directory
  only; where no sandbox works (macOS, Windows, containers that forbid namespaces) soffice runs with the server's own
  permissions and only the sanitiser and the profile stand between a document and local files (`file://` is not covered by
  any proxy): set `TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED=1`, or run the server (or a dedicated converter) without network
  access, as an unprivileged user, with the data volume out of reach, and keep LibreOffice patched (server/README.md
  "Document conversion"). The sanitiser is an allow-list of what the Trellis writers emit, but LibreOffice may treat some
  attribute it does not list as a URL; the sandbox is the backstop for that. The desktop app's local conversion
  (desktop/src-tauri/src/office.rs) runs soffice with the user's own permissions and no sandbox; it accepts only packages
  shaped like Trellis's own exports (stored parts, fixed part names, no active or external markup, checked by resolved
  namespace), with macros, active content and network content providers off, no inherited environment, a timeout that
  kills the process group and a removed temporary directory.
- A published page is public to anyone who has its link (the link is the only credential; it can be rotated or expire). The
  copy on the server is readable by the server operator even when the library is end-to-end encrypted. Form answers from an
  encrypted library wait on the server sealed to a key that only the library's devices can open (server/src/form-seal.js).
  The running server still sees each answer as it arrives, and a form published before this, or while the sync key was
  locked, keeps its answers readable until a device that holds the key next looks for answers and publishes it again.
- Embeds (`app/js/notes/docs-embeds.js`) load third-party players only after a click, in sandboxed frames without
  `allow-same-origin`; once loaded, the provider sees the viewer's address like any web page would.
- The server's `/v1/link-preview`, `/v1/fetch-ics` and plug-in download fetch public URLs on the user's behalf (SSRF-safe, but
  they reveal the server's address to those hosts).

### Live channel hardening (red team round 9)
- R9-01: `GET /v1/live` keeps the ordinary per-IP and per-token request limits (only member `POST /v1/live` uses the per-member message rate instead), and opening streams has its own per-member rate: 12 per minute (429 `live_open_rate`).
- R9-02: a stalled reader's stream ends past 256 KB unread whatever the event (`leave`, `changed` and `member` included); `leave` fan-out is bounded by the opening rate.
- R9-03: end-to-end spaces share no online/offline signal: `hello` carries no peers or cursors and no `leave` is sent.


### Taskwarrior waves A and B (red team round 11)
- R11-01: plug-in hooks need `tasks.read` (and `tasks.write` for the before-hooks and their answers), see only the open
  workspace's writes, and unknown plug-in calls are refused (section 6).
- R11-02: the lifecycle sweeps (occurrences ahead, expiry) never act on a space record this device can't edit, and a new
  record a sweep makes in a read-only space is refused (`roleGuard`), not filed in Personal. In a space only the member who
  made a series' carrier fills it ahead; occurrence ids derive from (series, date), so that person's devices converge.
- R11-03: re-imports that update by an external id (Taskwarrior and every importer through `js/io/import-ui.js` `applyPlan`,
  the Obsidian watch) match only the open workspace's tasks this device may edit, trashed ones included. A file record
  matching a task elsewhere (another workspace, a space, a space open read-only) is skipped and the preview names the
  workspace; a task trashed in Trellis stays trashed (skipped, counted), and a re-imported "deleted" record never makes a
  second copy. The OpenProject / OmniFocus / OmniPlan file importers (`js/integrations/connectors.js`) match only the open
  workspace too (a match elsewhere imports as a new task). Account syncs that match by an external id across workspaces
  (Jira, GitHub / GitLab / Microsoft sources, the Obsidian vault's deletions) consider a space's record only when this
  member created it (`TrellisSpaces.ownRec`), so no other member can plant a match.
- R11-04: the server's before-write hook runs for API-token snapshot uploads and delta pushes and for MCP's
  `trellis_put_data`, over the tasks the write adds or changes, 50 per call; more than 500 changes in one write are
  refused (413). The app's own full-token sync is exempt, as the server README states.
- R11-05: the undo journal is per workspace/space; a purge removes the record from every journal; a restore clears them.
- R11-06: the Taskwarrior importer drops `__proto__` / `constructor` / `prototype` keys, uses prototype-free lookup tables
  and `Object.hasOwn`, refuses impossible dates (no roll-over), and any importer failure is an error in the preview.
  `ext.raw` is capped at 32 KB of JSON per task (standard fields, else the uuid, kept; marked `truncated`).
- R11-07: urgency inheritance is iterative (strongly connected components), so a 20,000-task blocking chain works.
- History and burndown start at most 400 periods back, so a 1970 entry date no longer hides the recent periods.

### Taskwarrior round 3, sliced import, hook limits (red team round 12)
- R12-01: an import files every record it creates in the workspace open when it started; the open workspace can't change
  while it applies (`OrgWs.hold`), its progress dialog can't be dismissed (and leaves a progress chip with Cancel if it is
  closed anyway), and its journal action goes to that workspace. A personal import can't spill into a shared space.
- R12-02: undoing an import (Cancel, Ctrl+Z, "Undo import") puts back only what still holds the import's values, moves
  imported tasks changed since to the Trash (never purges them), and leaves records no longer in the import's workspace;
  the report says what was kept. After the next sync the journal's checked generic undo is used instead.
- R12-04: a sliced import writes its journal action before the first slice and adds each slice's steps; a page closed
  mid-import is offered for undo at the next start. Large recovery snapshots are kept in IndexedDB.
- R12-05: the occurrences-ahead hand-over stays in the carrier's workspace (and, in a space, with the same creator).
- R12-06: logged timer time is removed from the time log only once the restore that claims it is committed.
- Filters: long `not` chains no longer recurse per word; `( … )` nests at most 100 deep (a filter error).
- R12-03: a stored task that an API-token upload (`PUT /v1/data`) or delta push (`POST /v1/delta`), MCP's
  `trellis_put_data`, or a server-side write removes for good (a tombstone, a purge) reaches the before-write hook as a
  `beforeDelete` change and counts toward the 500-change bound. The app's own full-token sync stays exempt.
- The hook fails closed: a 2xx answer that is not a JSON object, and a `reject` that is present but empty or false,
  refuse the write (409). The 500-change bound holds per HTTP request: every call of an MCP JSON-RPC batch counts
  together (`service.withHookBudget`).

### Taskwarrior round 4: plug-in attributes, user shortcuts, more issue trackers
- **Plug-in attributes** (`task.uda`, lib/uda.js): a plug-in writes only its own namespace (derived from its running id, not
  chosen by the plug-in), so it can't overwrite another plug-in's attributes. Names and every key inside a value are checked
  against `__proto__` / `constructor` / `prototype`; values must be plain JSON (structured-clone types such as Date or Map,
  non-finite numbers, holes and symbol keys are refused); depth, key count and sizes are capped (4 KB a value, 16 KB a
  plug-in, 64 KB a task), so a plug-in can't bloat a record or the sync snapshot. Reads build objects without a prototype
  and skip stored keys that break the rules (data from sync, a backup or an old client is untrusted). The values pass the
  Store seam's `TrellisSafe.cleanData` like any record field (script URLs and bad colours dropped). The plug-in API keeps
  refusing every other unknown field. Residual: attribute values are opaque data that Trellis never renders as HTML; a
  plug-in that renders another plug-in's values in its own frame must escape them itself.
- **User shortcuts** (js/taskwarrior/shortcuts.js) run only what Trellis already offers: a key action, a palette entry, a plug-in
  command (inside its sandbox, through the usual postMessage API) or a script made of quick-add text and one of those
  targets. There is no code field and nothing is evaluated. Shortcuts and their keys sync with the settings, so a shortcut
  made on one device can run on another; a plug-in command target only runs where that plug-in is installed and allowed
  (otherwise "isn't available on this device"). Scripts that change several tasks go through the bulk confirmation gate.
- **Issue trackers** (lib/bw-sources.js: YouTrack, Bugzilla, Pagure, Taiga, Phabricator, Todoist, Kanboard, Shortcut,
  Trac): tokens are stored exactly like the other task sources — on the device in `TrellisStorage.meta` `gxSources`, and,
  when a web page hands a source to the user's sync server, sent there once and kept in `DATA_DIR/<ns>/integrations.json`
  (mode 0600), never returned by `GET /v1/integrations` (BWS-01 checks every token). Every request goes through the
  caller's fetch: the apps' own fetch, or the server's `safe-fetch.js` (resolved and pinned address, private ranges refused
  unless `TRELLIS_SYNC_SOURCE_ALLOW_HOSTS`, size and time caps). Credentials never follow a redirect to another origin:
  `Authorization`, `X-BUGZILLA-API-KEY` and `Shortcut-Token` are dropped, and a request with a body (Phabricator's
  `api.token` is a form field; JSON-RPC bodies carry no secret but are refused alike) is not followed there at all
  (BWS-02). Kanboard and Trac use HTTP Basic with the login and token / password, so their addresses should be https; like
  the other self-hosted sources, an http address is accepted for LAN servers the operator allows. The provider modules load
  on first use; nothing about them runs at start-up.

### Round 10 clean-room build, wave D (server and native shells)

- **REST concurrency (N7).** `GET /v1/tasks` sends per-task versions and a per-query strong ETag; complete, archive, reopen
  and PATCH take `If-Match`, and a stale version changes nothing (412, no recurring successor). The tags are SHA-256 of
  what the body already carries, so they reveal nothing more. Reopen and restore follow the token's project limits (403
  outside them); `GET /v1/people` is not open to project-limited API tokens and is denied to shared-space members
  (`src/space-authz.js` POLICY). Link previews are limited to 60 a minute per token.
- **IMAP capture (244, `server/src/imap-watch.js`).** Server-config tokens only (API tokens can't manage integrations).
  The host goes through `safe-fetch.js` `vet` (public addresses only, no `localhost` or single-label names) and the socket is
  pinned to the checked address; ports 993 and 143 only, STARTTLS required on 143 and refused when not offered, certificate
  verification always on, `LOGIN` never before TLS; operator overrides `TRELLIS_IMAP_ALLOW_PRIVATE`,
  `TRELLIS_IMAP_ALLOW_PORTS`, `TRELLIS_IMAP_CA_FILE`. Every line (512 KB) and literal (64 KB, or 5 MB + 1 KB for a message
  body the size check allowed) is checked before it is buffered; 30 s socket timeout; 50 messages per check; one watcher per
  namespace. The password is sealed with AES-256-GCM (key `DATA_DIR/_imap.key`, 0600, namespace as additional data), never
  returned and never logged (the debug log shows `[redacted]` for LOGIN). The watcher is read-only (EXAMINE, BODY.PEEK; no
  STORE / EXPUNGE / MOVE / COPY). Mail becomes plain text (HTML tags stripped, nothing rendered). Residual: anyone who can
  put mail in the watched folder can add Inbox tasks (said in the settings card), and a compromised server with the data
  directory can unseal the password (the key sits next to the data; it protects backups that leave out `_imap.key`).
- **Desktop local API (249).** Off by default; 127.0.0.1 only. Checked in the shell (`desktop/src-tauri/src/native13.rs`
  `api_precheck`, unit-tested) and again by the web app's handler: Host must be `127.0.0.1:<port>` or `localhost:<port>`
  (421 otherwise, against DNS rebinding); an `Origin` header is refused unless it is the one origin the person entered (CORS
  headers only for that origin); bearer token of 32 random bytes compared in constant time; 1 MB body; 20 requests a
  second; at most 8 requests in flight; read-only unless "Allow changes", with separate switches for archive and Trash;
  503 while App Lock is locked or the window isn't ready; the shell waits at most 5 s for the app's answer and passes only
  a fixed list of response headers. Requests run through the app's own functions (undo, recurrence, sync stamps as for a
  click). The token and port live in `desktop.json` (device only).
- **Opening local files (N8).** `bookmark_open` and `attachment_open_path` resolve symlinks and look at the actual file:
  documents, media and folders open with the default app after the native confirmation; programs, scripts, shortcut and
  link files, bundles, installers, HTML / SVG / XML and unknown types are shown in their folder instead (on Unix also any
  file with an executable bit); UNC, `smb:`, `nfs:` and device paths are refused. In the page, `W13D.safeHref` refuses
  `javascript:`, `vbscript:`, `file:` and `data:` links (raster `data:` images only as previews), and the Files preview is a
  whitelist (raster images, PDF, audio, video, plain text): SVG, HTML, XHTML and XML are offered as downloads only.
  Every task, project, notes and Inbox link goes through it (drawer links, rendered notes, `TrellisSafe.url`); attachment
  links are never `data:` hrefs: the same whitelist opens from a `blob:` copy in a new tab without an opener, and other
  types (HTML, SVG, XML …) are downloaded, never opened as a same-origin page (`app/js/tasks/drawer.js` `attOpen`).
- **Device calendar (201).** Permission is asked only when the switch is turned on; only the chosen calendar id is written;
  every pushed event carries `trellis:task/<id>` (URL, `X-TRELLIS-TASK`, end of the notes) and the native side checks it
  before any change or delete, so events Trellis did not make are never touched. Linux uses the session bus only. The
  task-to-event map is device meta (never synced).
- **iOS Share Extension and App Intents (27, 246).** They write only capture items to the App Group queue (5 files of at
  most 20 MB each, images and PDF only, file names sanitised) and never open the task store; the app imports and deletes
  them. The read snapshot for "Get tasks" holds ids, titles, status and due date only, is excluded from backups, and is not
  written while App Lock is on (a data-free `locked` marker makes the intent answer "Unlock Trellis first").

### Wave 13 C: page titles, calendar feeds, Dropbox attachments, offline speech
- Page titles for captured web addresses (FULL-MINDWTR N1) make a request to the captured site, so it learns the user's IP
  address (said in the setting's help; the per-device switch off means no request at all). **Asked once** (owner decision,
  round 20): no site is asked before the user answers a one-time inline question ("Look up page titles for links you add?
  Trellis fetches each page to read its title.", Yes / No) shown the first time a link would be looked up; the answer is the
  existing setting. Users who had turned it off keep it off without a question. The same consent gates the zero-click link
  preview cards (`app/js/notes/link-previews.js`, `app/js/notes/app-link-previews.js` `enhanceCards`) and the docs' GitHub /
  generic embed cards (`app/js/notes/docs-embeds.js` `fillCards`): no automatic fetch before a yes. Only http(s); loopback, private,
  link-local and .local hosts are refused on the device (`W10A.hostOk`) before any request, and again on the final URL after
  redirects. The desktop shell resolves every hop's name and checks and pins each address (and asks before a new host). The
  mobile app's CapacitorHttp has no such check, so `TrellisPlatform.httpPublic` resolves the name first through the app's
  `TrellisNet` plugin and refuses it when any address is loopback, private, link-local, CGNAT, reserved, multicast or a
  mapped / NAT64 / 6to4 form of one (the same `hostOk` list), and follows redirects itself (CapacitorHttp's own redirects are
  off), checking each hop the same way; an older app build without the plugin asks once per host instead of fetching
  unchecked. Residual (mobile): resolve-then-fetch has a time-of-check gap: CapacitorHttp looks the name up again when it
  connects, so a name served with a very short DNS lifetime could point into the LAN on the second lookup (DNS rebinding);
  the request can't be pinned to the checked address (https needs the name for TLS and SNI, and neither platform's HTTP
  stack honours a Host header for that). The fallback prompt appears only for a lookup the person started (a captured
  address, a link added in the drawer, a card's "Show preview"), never for cards merely on screen, and a yes lasts 30 days
  (Settings → Quick capture can forget them all). The special-purpose list (TEST-NETs, local-use NAT64, Teredo and the rest
  of 2001::/23, documentation, SRv6, discard) is the same in the app, the desktop shell and the sync server. Only GET of a page title / preview is affected, the response is read only for its
  title and description, and nothing is sent but the URL; the sync server's `/v1/link-preview` keeps its SSRF-safe fetch. Direct fetches omit credentials and the
  referrer, stop after 5 s and read at most 512 KB; the HTML is parsed with DOMParser (inert) and only its title is used, as
  text. The claude.ai artifact makes no lookup.
- Calendar feeds: the expander (lib/ics-expand.js) bounds every event to 5,000 instances per call and 20,000 loop steps,
  so a hostile RRULE (no end, a century wide, FREQ=SECONDLY) costs milliseconds. Feed downloads keep their existing paths and
  caps (`icsFetchText`, the server's `/v1/fetch-ics`). Residual: a feed with very many recurring events multiplies the
  per-event bound.
- Dropbox: PKCE public client (no app secret); tokens are `gxDropbox` device-meta fields sealed in the secrets vault (in the
  apps the refresh token is in the OS keychain: "Refresh tokens in the secure store" in section 7), never in snapshots,
  exports or logs, and Sign out clears them. While Dropbox sync runs without sync encryption the Dropbox section says Dropbox
  can read the tasks kept there, with a button to the encryption setting, and a one-time suggestion does the same after a
  sync (owner decision; not forced). Attachment paths are built only from ids matching `[A-Za-z0-9_-]{1,128}`. With sync
  encryption on, attachment bytes are uploaded sealed (`TRB1`, the server blob-store format) and checked against the record's
  SHA-256 when downloaded; downloads are capped at the record's size. Unreferenced files are deleted only when over a day old
  (a new file from another device may not have synced yet). The plain web page's CSP keeps `connect-src *`, which allows the
  Dropbox API and content hosts; the claude.ai artifact still has no Dropbox provider.
- Offline transcription: nothing is downloaded before the user presses Download. The manifest names every file with its
  SHA-256; a mismatch refuses the download and nothing is stored. The runtime runs as a Web Worker from its verified bytes
  (a `blob:` URL; CSP `worker-src 'self' blob:`), with the model handed over in memory, so transcribing makes no network
  request and the audio never leaves the device. The trust anchor is the model address the user sets (or their own sync
  server): whoever controls that address chooses the code that runs in the worker (it has no DOM or storage access of the page).

### Round 10 clean-room wave A: installed fonts, rename in the row, copy actions
- **Installed font list** (Settings → Appearance → "Installed font…", js/tasks/inline-rename.js): the list of installed font families
  can fingerprint a device, so it is read only after the user picks that choice (the browser asks for its Local Font Access
  permission), kept in memory on the page, and never stored, synced, logged or sent anywhere. Only the one chosen family name
  is stored, on this device (`afaFontName`), and it never syncs. The name goes into a CSS string only after it is reduced to
  letters, digits, space, `-` and `_` (≤ 100 characters) and quoted, both when it is saved and when the style is built, so a
  name such as `x";}body{display:none` can't close the rule (W13A-03). A theme file's `font.name` passes the same filter and is
  applied only when that font is installed (a local measurement, nothing leaves the page).
- **Rename in the row**: the title goes into the field through its `value` property and back through `updateTask` (the same
  Store seam and sanitising as any title edit); no quick-add parsing, no HTML.
- **Copy notes / Copy details**: clipboard writes only, on a menu click; nothing is read from the clipboard.
- **Undo notices off** never removes an undo: every action still registers with the undo journal and `S.lastUndo`.

### Round 10 clean-room wave E: Dropbox revoke on sign-out, sync-move file check, safe links

- **Dropbox sign-out (E3).** Signing out clears this device's Dropbox tokens first, then asks Dropbox to revoke them (one
  `POST /2/auth/token/revoke` on the API host, refreshing an expired or refused access token once with the refresh token; the
  refreshed token is never stored). Offline or on any error the local tokens are still gone and a notice tells the user to
  revoke Trellis in the Dropbox account settings, so a leaked copy of an old token can stay valid at Dropbox until then. Nothing
  else is sent and no Dropbox file is deleted.
- **Sync moves (E4).** Changing the sync destination lists attachments whose files are neither on this device nor at the new
  destination and only goes ahead on "Continue"; those records are kept and marked `missing`. Nothing is deleted locally or
  remotely, and no request is made by the check (it reads this device's IndexedDB and the records).
- **Links (E5).** People links, Plane module links and the drawer links render an `href` only when `W13D.safeHref` accepts it
  (`javascript:`, `vbscript:`, `file:`, `data:` refused); `safeUrl` / `TrellisSafe.url` refuse every link while
  `W13D.safeHref` is missing. The cover photo credit and a Files property address go through `safeUrl` too (a viewable
  upload of a Files property keeps its `data:` address). The Files page Download never puts a `data:` URL in the page: it
  downloads a revoked-after-60-s `blob:` copy under the file's name.

### Security review of the parity features (round v80)

- **Slip-box live folder across workspaces.** The folder remembers the workspace it was chosen in (meta `zkxFolder.ws`); it is
  scanned (files read, new files imported, missing files trashed) only while that workspace is open, including the scan 1.5 s
  after start, and the change writer and `write()` skip notes of every other workspace. So a personal folder never imports
  personal notes into a shared space that happens to be open, and notes of a space (end-to-end ones included) never reach a
  personal, possibly cloud-synced folder as plain `.md`. Binding a folder inside a shared space needs a warned opt-in (every
  member's notes are written to it, files added there become notes for every member); an end-to-end space refuses it.
  `app/js/notes/zettel-folder.js`, ZKX-15.
- **Public view votes and comments.** Votes have a per-view limit next to the per-address one and a total of 5000 per view;
  the address behind a proxy is the rightmost untrusted X-Forwarded-For hop (fixed for every rate limit, not only votes),
  IPv6 is counted per /64, the vote / comment token is bound to the fetching address and lasts two hours, and talk files are
  charged to the namespace's storage budget. Comments waiting for approval are capped on their own (200 per view) so they
  never block approved discussion; the owner sees `heldFull`. `server/src/publish.js`, `src/compose.js` `clientIp`, PUB-S09, NSS-04.
- **Item ids on public views.** A view copy carries row keys only while votes or comments are on (the server drops them
  otherwise and draws no `r-<key>` anchors), and the app's keys are opaque per publication (HMAC-SHA-256 of the task id under a
  random salt remembered with the publication on the publishing device), so a public page never shows internal task ids.
- **Custom CSS escapes.** The CSS snippet cleaner (and the "Make it real" style cleaner) decodes every escape before it
  matches, hex escapes and `\x` alike (only escaped quotes, braces, backslashes and line breaks stay, which can't spell a
  function name), so `image\-set("https://…" 1x)` and `-webkit-image\-set(` are removed like their plain spelling and an
  attribute-selector exfiltration can't load a remote image (in a browser CSP `img-src` allows any https image; the desktop app loads none, §5j). `app/js/notes/zettel-more-ui.js`
  `clean`, `app/js/ai/ai-canvas.js` `cssClean`, ZKX-12, AIB-05.
- **Web clipper opener.** Any site can open `?clip=1`, so the bookmarklet makes a random nonce on the page, passes it in the
  URL fragment and in its message; the app takes only the first message from its opener carrying that nonce (another site
  can neither post content nor swap it before Save) and the dialog names the origin that sent it. Nothing is saved without
  Save, as before. `app/js/io/export-zip.js`, `app/js/io/io-more-core.js`, IOP-07, IOP-07b.
- **Notes imported from other tools.** An Evernote `.enex` file, a Google Keep archive and a Confluence HTML export are
  untrusted files. Their size is checked like any import (`TrellisInbound.fileText`, the ZIP limits of
  `app/js/io/zip.js`), JSON is read with `SafeJSON`, XML and HTML are parsed without running or fetching anything, and
  every note's HTML goes through the same sanitiser and Markdown conversion as an imported HTML file
  (`DXI.htmlToPage`), so a script, an event handler or a `javascript:` link in a note is dropped. Web links are kept
  only when they are `http(s)`; pictures come from the file itself; imported pages hold remote images until clicked.
  The MD5 in that file only matches an Evernote picture to its place in the note; it protects nothing.
- **Whiteboards imported from a JSON Canvas file.** A `.canvas` file is untrusted. Its size is checked like any
  import and it is read with `SafeJSON` (at most 5 MB, a shallow depth). Every element made from it passes the board
  model's `validateElement` (the check the server applies to uploaded boards) or is left out, the whole board passes
  `validateBoard`, and at most `MAX_ELEMENTS` elements are made. Text arrives as a note's Markdown, drawn by the
  editor's sanitising renderer; a link node becomes a link only when it is `http(s)`, anything else is shown as code;
  a file node is matched by name against the pages and never opened or fetched (`app/js/io/json-canvas.js`; tests
  IG-57, IGU-50).
  `app/js/io/notes-import.js`, IG-54, IGU-47.
- **Sharing a project into a space.** The copy leaves the Inbox mark, the personal publication settings and attachments'
  device name and Dropbox location behind; the Inbox project can't be shared (a clear message instead of a second Inbox in
  the space); a moved project's personal publications are unpublished, and the notice says whether the project moved or a
  copy was shared. `app/js/spaces/collab.js`, COLL-07.
- **Personal view state on shared tasks (C68).** A member's My Day, Today's Focus, pins and hand-made list ranks of a space's
  tasks live in their own settings (`memberView`, personal sync and backups only), never on the space's records: other
  members, the space server, a shared project's copy, publications and the live channel see none of it, and a change of
  it writes nothing to the space. `app/js/spaces/spaces.js` (`vsDivert`), `app/js/core/core-projects.js` (`VS`), PVO-01…04.
- **End-to-end chat boxes and notices.** Sealed boxes are now bound to their recipient in the AAD (a notice: the member it is
  for, one box per recipient; chat: the whole space), so the server can't redirect a notice to another member, and opening a
  box checks per-sender counter freshness (a counter seen before, or more than 10 minutes behind that device's newest, is a
  replay). Old boxes without the recipient stay readable, flagged legacy, and are never applied as chat edits, deletes or
  reactions. `app/js/spaces/spaces-e2e.js` `sealBox` / `openBox`, `app/js/spaces/collab.js`, COLL-06b.

### Security review of the deferred-items wave (package e-sec)

An adversarial review of restricted projects, the Google token exchange, Slack capture, the desktop close warning and the
plug-in / AI switches. Fixed (tests `server/test/lazy-features-security.test.js` ESEC-01…07, `app/test/lazy-features-security.smoke.js` ESEC-P1, P2,
`desktop/src-tauri/src/native13.rs` `quit_steps`):

- **Delta log history of hidden records.** A restricted member's pull sent the logged ops of a hidden record once the record
  was purged (it was no longer in the server's copy, so the filter did not know it), and the ops logged while a record was
  hidden once it moved into sight. Over every entry the device has not seen, a purged record now goes out as its purge only
  and a moved record (with what hangs below it) whole in `wanted`. `server/src/delta.js` `unseenMoves`, `viewEntries`.
- **Live messages about records the server does not hold yet** (a new page typed into before its first sync) reached members
  with a view; they now reach no member with a view until the record lands, and a member may not send editing messages for
  a record hidden from it through a parent. `server/src/spaces.js` `blindTo`, `hiddenOf`, `liveVisible`.
- **Plug-ins after Features → Plug-ins is turned off** kept running (frames and the API answering) until the next start; they
  now stop at once and calls are refused. **AI after Features → AI is turned off**: "Suggest while typing" kept sending quick-add
  text to the AI provider and Ctrl+J / "/ai " kept opening the writer until the next start; both stop at once.
  `app/js/integrations/plugin-runner.js` `mayRun`, `app/js/ai/speech-and-suggestions.js`, `app/js/ai/ai-writer.js`.
- **Desktop close warning.** `quit_answer` counted an answer with the current id even when no quit request was open (id 0 at
  start, or after "stay"), so code in the page could quit Trellis on its own; it now needs an open request. A second Quit
  while the page is asking quits at once, so a page that answers "wait" and never asks can't keep Trellis open.
  `desktop/src-tauri/src/lib.rs`, `native13.rs` `quit_answer_applies`, `quit_again_now`.
- **Small ones.** Request logs redact `/slack/in/`, `/hooks/in/` and `/push/action/` secrets (`server/src/log.js`); a replayed
  slash command (same `trigger_id`, inside Slack's five-minute window) adds one task, and the ephemeral reply escapes Slack
  markup of the title; the token exchange removes the client secret from an error text that quotes the request.

Checked and found sound: the token exchange takes full sync tokens only (member, API and capture tokens: 403), contacts only the
configured token URL through the SSRF-safe fetcher with redirects refused, passes only the grant's own fields and returns only
the token fields; the page checks the PKCE `state` and keeps tokens in the vault; Slack signatures are v0 HMAC-SHA256 over the
raw body, compared in constant time, with a five-minute window, failed tries counted per address, and the signing secret is
never returned; the send route takes the webhook saved on the server (SSRF-checked, no redirects); plug-ins start only after
the whole group, with its permission checks, has loaded.

Residual: anyone in the Slack workspace where the app is installed can use its slash command and message shortcut, so they can
add Inbox tasks (docs/automation.md says so); the desktop's `quit_answer` is reachable from any code in the main page
(the capability is the main window's, like every other Trellis command; whether a sandboxed plug-in frame inside it can reach
the bridge was not tested on a desktop build in this review), so such code can still answer "stay" to a real quit request once
(the next Quit quits).

### Shared spaces red team (round S11)

A red-team round of the spaces server, the live channel and the end-to-end space paths at `e00e7ca3`, with real local
servers and a proof script per claim. No Critical, High or Medium finding. Fixed (tests `server/test/space-share.test.js`
SH-01, SH-08):

- **Comment-route existence check for guests (Low).** A guest commenting on a known id got 403 when the record existed but was
  not shared with it and 404 when it did not exist, so it could confirm hidden ids it had learned (from a link in a shared
  page, say). Anything not visible to the member, guest or restricted member alike, now answers the same 404 as a missing
  record, text included. `server/src/space-share.js` `checkComment`.
- **Ownership transfer to a guest (Low).** The owner could transfer the space straight to a guest, an outsider with page shares
  only. A guest must first be given a member role; the transfer answers 409 `guest_owner`. `server/src/spaces.js` `transfer`.

Checked and held: every admin-only route refuses viewers, commenters and editors; members reach no personal route; admins
cannot grant admin; another space's id with this space's token is 404; prototype pollution through ids does nothing; a
viewer's live edits are refused; the live channel delivers no cursor or op on a hidden record to a restricted member and
stamps the sender on every message; the fixes of the e-sec review could not be re-broken; e2e sync takes only v4 envelopes
with the member's own key id, channel and a current epoch (no downgrade or replay); invite use counts and member resource
caps hold under the lock; shared-page UI escapes member text.

Residual (below Low): a member who already knows a hidden attachment's path can reference it from a visible record (it can't
discover one); a mention may name a record that is not on the server yet; editing or deleting a comment id answers 404 or
403 `own_comment`, which tells comment ids apart inside a page the member can already read. Not covered: client-side merge
logic of e2e spaces and live editing, deep fuzzing of the roster's signature order, and multi-process server deployments.

### Wave G, package collab: sealed chat attachments and the recovery phrase as the account

**Attachments in end-to-end encrypted chats (FULL-ANYTYPE 100 / 102).** A file attached to a chat message of an e2e space is
sealed on the sender's device before upload (`app/js/spaces/spaces-e2e.js` `sealFile` / `openFile`, `app/js/spaces/collab.js`
`uploadFiles` / `fileBlob`): AES-256-GCM under `HKDF(K_s[epoch], "trellis-chat-file-v1")` (the space key, a key of its own
like the live, chat, note and comment keys), a random 96-bit IV, AAD `["trellis-chat-file", 1, channel, epoch, path]`, body
`TRF1` ‖ IV ‖ ciphertext, stored under an opaque random name `chat/<32 hex>.bin`. The file's real name, type, size, key epoch
and the SHA-256 of the sealed body travel inside the message's signed sealed box, so the server learns neither the name nor
the content, and neither the server nor another member holding `K_s` can swap the body under a message (the reader checks
the hash, then the AES-GCM tag; `file_tampered` otherwise); a plain (unsealed) attachment is not shown in an e2e space. What
still shows: the sealed body's size, when it was uploaded and by whose token, how many files a message has, and their
opaque paths, which the sealed post names in clear (`files`, stored as `att` next to the box) so the server's orphan sweep
keeps them. The 25 MB per-file limit, the server's attachment size limit, storage quota and the editor-and-up upload rule
are unchanged. Like other old-epoch content, a removed member who kept the old key can open files sealed before the
rotation if it obtains their bodies (its token is revoked, so not from the server). Tests: `app/test/collab.smoke.js`
COLL-06c, `server/test/space-collab.test.js` COL-04b.

**Recovery phrase as the account (FULL-ANYTYPE 103), safest useful slice.** The 12 words still are the sync passphrase
(PBKDF2 with the library's salt → the sync key, unchanged). New: with the Trellis Sync server on the web page, the device can
also register a *sign-in token* derived from the words, `trp_` + base64url(HKDF-SHA256(the phrase's 128 bits, zero salt,
info `trellis-recovery-signin-v1`)) (`PUT /v1/recovery`). **Off by default** (package i-phrase): nothing registers a
sign-in token unless the person turns it on, with the "Let these words sign in…" switch on the phrase screens (unchecked) or
Settings → Sync → "Turn on phrase sign-in…" (the words typed again and checked to open this device's sync key), both with the
warning that the words then open and change the library. The server stores only its SHA-256 (like every secret), one per
library, and accepts it as the library's own token while the server-config token it was registered under stays configured.
Who may manage it: only that server-config token can register or replace it (`PUT`); a request signed in with the
recovery token itself may `GET` and `DELETE` (revoke itself) but gets 403 `recovery_self` on `PUT`, so a device that signed
in with the words can never re-register itself (after a revoke it holds nothing that authenticates; before, it cannot swap in
words of its own choosing). API and space member tokens get 403. A new device needs only the server address and the words ("Sign in
with a recovery phrase"; the address is prefilled with the page's own origin, which is the server when it serves the app, or
comes from a pasted line holding both): it derives the token, checks it, saves the address and token as an ordinary web
provider, turns encryption on with the words and syncs. Properties kept: the token and the sync key come from the words by
independent one-way derivations (HKDF vs PBKDF2 with a salt), so the server, which sees the token on every request, still
cannot derive the key or read the library; the token has 256 bits from a 128-bit phrase, so it cannot be guessed (and
failed sign-ins meet the existing per-IP limit); the words are never sent or stored (the new device keeps the derived
token, as it would a typed one). What changes, and is the point: anyone holding the words and the address can now also
reach the library on the server (write, delete), not only decrypt a copy; before, that needed the separate server token.

**Revoking and changing it.** Settings → Sync shows the server's state (`GET /v1/recovery`: "On since <date>" / "Off").
"Turn off phrase sign-in" asks first ("devices that signed in with the words lose access at once", plus the list of devices
the words added) and sends `DELETE`:
the token gets 401 on the very next request on every route (snapshot and delta sync, REST, CalDAV, events, token
management: authentication looks the hash up per request), the event streams opened with it are closed, and every secret
created through the phrase sign-in (API and capture tokens, secret addresses, webhook URLs, shared-space member tokens: the
server tags them `viaRecovery` when they are made) is revoked with it, so a signed-in device keeps no back door. Since
package j-devices (section 5d) a device that signed in with the words registers a device credential of its own at its first
sync and keeps only that. Its device entry records that the words added it (`how: "recovery"`), and since package k-data
turning phrase sign-in off removes those devices too (`GET /v1/recovery` lists them in `devices`, the confirmation names
them, `DELETE` answers the removed ones in `devices`; each gets 401 `device_removed` with reason `phrase-off` and erases
itself per "Erase removed devices"). Devices added by approval (pairing approved with a PIN, passkey or the words checked
locally on a listed device) or with the setup key keep their credentials, as does the device that turns it off. A changed
phrase rotates the key and so signs every other device out. Replacing
the token (a changed phrase) drops the same things for the old one. Removing the server token from the configuration also
ends it. "Change recovery phrase…" (Settings → Sync → encryption, when the encryption uses a phrase) shows a new 12-word
phrase, has it typed back, rotates the sync key to it (`SyncEnc.rotate`: a new salt; the next sync rewrites the whole sealed
copy under the new key, also on a delta-sync server) and, when phrase sign-in is on, `PUT`s the new words' token (replace):
the old words then neither open newly written data nor sign in. If that `PUT` fails, the dialog says so (the key already
rotated; the old words still sign in until it is retried or phrase sign-in is turned off) and offers Try again / Turn off;
the new phrase stays only in the open dialog's memory. When the key changed some other way after the words were registered
(a typed "Change sync passphrase", device meta `rpSignin.salt` differs), Settings warns and offers "Update phrase sign-in…"
or Turn off. Residual: older sealed copies written under the old key (a backup, a device's own file on a folder provider)
still open with the old words, as with any passphrase rotation. Deferred, with the plan in
docs/P2P-MULTIUSER-PLAN.md "Recovery phrase as the account": the native desktop and mobile providers (their token lives in the
platform keychain), finding the server from the words alone (it would need a directory service), and restoring shared-space
memberships and settings that do not sync. Tests: `server/test/recovery-signin.test.js` RS-01…08, `app/test/g-collab.smoke.js`
GCO-04, `app/test/phrase-sign-in.smoke.js` IPH-01…06.

### Wave H: Google Tasks two-way sync (package h-gtasks)

Google Tasks sync (`app/js/integrations/google-tasks.js`, `google-tasks-ui.js`; docs/google-tasks.md) reuses the Google
account of two-way calendar sync, so it adds no new token store and no new server endpoint.

- **New scope, opt-in.** `https://www.googleapis.com/auth/tasks` (read and write all of the user's tasks) is requested only
  from the Google Tasks section or while Tasks sync is on (`scopesFor` in `app/js/calendar/google-calendar.js`); a
  calendar-only sign-in is never widened by a calendar sign-in, and keeps working when the user declines Tasks. Every Google
  authorize URL now carries `include_granted_scopes=true` (incremental authorization), so one refresh token covers what the
  user granted; the granted `scope` from Google's token response is stored next to the tokens (device meta, the vault) and
  decides whether the Tasks section asks for consent. Granular consent (the user unticks Tasks) shows up as a missing scope,
  and the Tasks API's 403 stops the run with "can't do that" rather than looping.
- **Tokens.** Unchanged: device-only (the page's encrypted vault or the apps' keychain entry `gcal-refresh`), never synced or
  exported; the sync server's `POST /v1/oauth/google/token` stays a stateless relay that adds the client secret and passes
  the scopes the page asked for. Tests run against the local fake only (`app/test/fixtures/fake-google.js`, which enforces
  scopes per API): no real credentials or network.
- **What Google can write here.** Only title, notes, done, due date, the subtask relation and order, through the normal task
  helpers (activity "by Google Tasks"); deletes go to Trash, never a purge. Every response is parsed by `GX.http` (SafeJSON,
  size and depth limits); titles and notes are rendered by the usual escaping renderers. The losing side of a conflict is
  kept in the task's activity, so a remote overwrite is recoverable. Import-only mode never writes to Google.
- **Residual.** The link `t.gxTasks` (Google ids, signatures) syncs with the task, as `t.gxCal` does; it holds no secret.
  Anyone with the Tasks scope on the user's Google account (another app the user authorised) can change synced tasks within
  those fields, the same trust the user already gives Google Tasks. Tests: `app/test/google-tasks.test.js` HGT-U01…05,
  `app/test/google-tasks.smoke.js` HGT-S01…06.

### Wave H: the offline speech engine

- Built-in engine: whisper.cpp for WebAssembly (`app/vendor/whisper-node.js` and `.wasm`, pinned by SHA-384 in
  `app/js/ai/stt-local.js` `BUILTIN` and `scripts/build-web.js`) runs in `app/js/ai/stt-whisper-worker.js`, a module worker
  loaded from the app's own origin rather than a `blob:` URL (a `blob:` worker inherits the page CSP, which has no
  `wasm-unsafe-eval`; the page CSP is unchanged). The runtime files are re-checked against their pins every time they are read
  from Cache Storage; a mismatch is refused. The model is handed to the worker in memory, so transcribing makes no network
  request: the audio never leaves the device, and Settings and Ramble say so (`w13c.sttPrivate`). A page opened from
  `file://` cannot start the built-in engine. Unlike the custom-runtime path above, the code that runs is the app's own; the
  model address only chooses data (a ggml file, checked against the manifest's SHA-256).
- Sync server source: with "Model address" empty the app reads `<server>/v1/models`, sending the sync token as a bearer token
  to that origin only (any other model address gets no token). `server/src/models.js` serves one folder chosen by the operator
  (`TRELLIS_SYNC_MODELS_DIR`, default `<data>/models`, `off` disables it): regular files only, no dot files, sub-paths,
  traversal or symbolic links; GET and HEAD only. Readable with a full token or an API token with read permission;
  capture-only tokens and shared-space members get 403 (`server/src/space-authz.js` denies `models/**`). The generated
  manifest lists only `ggml-tiny*` / `ggml-base*` files; an operator's own `manifest.json` is capped at 64 KB.
- Phone engines: the `TrellisSpeech` plugin offers only on-device recognition (Android 13+ `createOnDeviceSpeechRecognizer`
  with `EXTRA_PREFER_OFFLINE`; iOS `requiresOnDeviceRecognition = true`), and the bridge offers the engine only when the plugin
  reports `onDevice`. The audio goes to the plugin as 16-bit PCM over the Capacitor bridge; iOS writes it to a temporary WAV
  file that is deleted after recognition.
- Features → AI off: none of these files load, and nothing is downloaded. Tests: `app/test/speech-offline.smoke.js` HSP-01…07,
  `app/test/speech-offline.test.js` HS-01…05, `server/test/speech-models.test.js` HSM-01…06.

### Package p-edge: public status page, abuse controls, abuse reports

All three are off by default (`TRELLIS_SYNC_STATUS_PAGE`, `TRELLIS_SYNC_ABUSE`, `TRELLIS_SYNC_ABUSE_REPORTS`); off, their
routes fall through to the server's ordinary 404 and no timer runs. Code: `server/src/edge*.js`; operator guide:
[OPERATIONS.md, "Hosted service"](OPERATIONS.md#hosted-service-status-page-and-abuse-controls).

- **Status page (public).** Shows component states, uptime and operator text only: no version, address, node URL, tenant,
  library count or token. Cluster nodes appear by node id. HTML has no script (`default-src 'none'`, the one stylesheet
  allowed by its hash, `sandbox`); every incident string is HTML- and XML-escaped (tests ST-06). Answers are cacheable
  (public, 30 s) and count against the per-IP request limit. Incident writes need a full administrator session through
  `src/admin.js` `authorize` (CSRF header for cookie sessions, JSON only, audited); a library token or no session is 401.
- **Abuse controls.** Bounded memory (20000 keys per window, 10000 bans, 50000 spent challenges); bans persist in
  `DATA_DIR/_abuse-bans.json` (0600). Proof-of-work challenges are HMAC-signed (key `DATA_DIR/_abuse.key`, or derived from
  the node token in a cluster), bound to the client's rate-limit key, expire in 5 minutes and are single use. In a cluster the
  control node's abuse controls decide for every node (`POST /cluster/abuse`, with the node token), so limits, bans and
  spent challenges hold cluster-wide; when it can't be asked, or its abuse controls are off, each node decides on its own
  (per-node limits; a challenge could then be replayed once on each other node within its 5 minutes). Client addresses come from the server's own trusted-proxy rules (`clientIp`), never
  from a header the client sets. Metric labels carry kinds and reasons only, never an address or e-mail.
- **Abuse reports.** The form has no script (`form-action 'self'`), a honeypot, an 8 KB body cap, per-address limits and
  caps per page and in total. Stored reports keep the reporter's coarse network (/24 or /48) and an optional contact
  address; the report file is 0600 and only administrators read it (JSON; the details are never rendered as HTML by the
  server). Unpublishing uses the publish module's own removal (index entry, aliases, form answers and visitor talk go).

### Sync, search and dictation features

- **Parent cycles.** A merge can no longer leave records in a parent cycle that hides them from every list. The repair
  runs inside the shared merge (`app/src/lib/sync-merge.js`), uses only merged data, and so gives the same result on every
  device and on the server. The cut is a normal write with a clock 1 ms past the edge it removes, so it cannot outrank a
  later genuine move. A crafted snapshot can make the merge cut one parent link per cycle and nothing else. The checks
  that run before the merge (record validation, clock clamping, the shared-space write rules) are unchanged and come first.
  Tests: `app/test/sync-props.test.js` SPR-17, SPR-R6.
- **Devices away longer than the tombstone TTL.** A device whose last sync is more than 90 days older than the other
  side's last save can no longer bring back records deleted elsewhere: a live record only it holds, unchanged since that
  last sync, comes out in the Trash (restorable) instead of live. Nothing is dropped. The horizon is the device's own last
  sync time (`opts.since`, or `syncedAt` in its snapshot); a copy without one (a sync file, the server's copy, an API
  upload) is never treated as stale. A forged `syncedAt` can only move the uploader's own records to the Trash, never
  delete or change the other side's. Residual: a record the stale device edited
  while away still comes back live, since that edit is newer than its last sync. Delta sync carries no horizon and is
  unaffected; the server's partial merge of small uploads hands such uploads to the whole merge. Tests:
  `app/test/sync-merge.test.js` SM-19, `server/test/sec-server-fixes.test.js` SRV-DATA-02.
- **Search ranking.** `app/src/lib/search-rank.js` only reorders results the query already matched. It reads no other
  data and runs no user-supplied pattern (regular expressions still go through the query language's checks and budget).
- **Dictation privacy.** The microphone button names the mode (in-app model, on-device browser recognition, or the
  browser vendor's speech service). In an end-to-end encrypted space the vendor service, which sends the audio off the
  device, is refused unless the user allows it on that device (`dictServiceE2e`, device-local, not synced). The in-app
  model and on-device recognition keep the audio on the device. Tests: `app/test/dictation.test.js` DI-01…06.

### Security review of 25 December 2026

Five read-only reviews (rendering of untrusted text, outgoing requests, sessions and cross-origin access, cryptography,
common implementation errors), each finding traced or reproduced on 127.0.0.1 before it was accepted.

**Forward secrecy: what the design has and does not have.** Stated here because no earlier section says it.

| Channel | Forward secrecy |
|---|---|
| Pairing a new device through the server (§5d) | Yes: both ECDH keys are fresh and not extractable. |
| A direct device-to-device session (§5c) | Yes, per session: fresh ECDH on both sides, signatures over the transcript. |
| Library sync to a server or folder (§5) | No, and inherent: one passphrase-derived key per salt seals every snapshot, delta batch and (by HKDF) attachment. Whoever later learns the passphrase or the key reads everything stored or recorded under that salt. |
| An encrypted shared space (§5b) | None inside an epoch; each epoch has a fresh random key. A member device's ECDH key is static, so whoever takes it later can unwrap every epoch key wrapped to it in the roster. There is no ratchet. |
| A space's live channel | No: live messages are sealed under a key derived from the epoch key. It could have its own exchange; it does not. |
| Invite links | No: the link key wraps the live epoch key, and the server keeps the wrap. |
| Direct-sync signalling blobs | No: a key per epoch and day; they carry connection data only. |
| Transport | Outside the code: TLS is the reverse proxy's. Use TLS 1.3, or ECDHE suites only on TLS 1.2. |

**Fixed in this review** (each with a regression test):

- Pairing: the new device confirms the code before it opens the box (above; `app/test/device-pairing.smoke.js` JDS-02).
- Markup injection from stored data: a placeholder of the page renderer inside a link's address or title, a work item
  type's icon, a reaction's key, a task's pomodoro estimate and three settings were drawn without escaping. Script could
  not run (the CSP has no inline script and the sanitizer drops handlers), but an element with a `data-act` attribute and a
  full-screen style could be planted by a space editor or an imported file, so that any click ran an action of the
  writer's choosing (`app/test/render-injection.smoke.js` RIJ-01 to RIJ-03).
- The analytics CSV export neutralises formula-like names like the other CSV exports (RIJ-04).
- The OmniProject ingest secret is bound to the address it was saved for (`notify.origin`); the general sources route and
  the MCP sources tool could move the source to another host and the next notification carried the secret there
  (`server/test/omniproject.test.js` QC-07). After an upgrade the secret has to be pasted once more.
- Attachments are served, replaced and deleted only under the name the disk has for them: on a file system that folds case
  another spelling passed the restricted-project checks, and a "Blobs/<hash>" upload skipped the hash check
  (`server/test/security-input.test.js` SEC-I20).
- The administration console reads only the cookie name of the request's transport, like the account API
  (`server/test/admin-second-factor.test.js` LA-10).
- An object where a string belongs answers 400, not 500 (SEC-I20).
- A key change of the library's sync key is followed only when a trusted device signed it, and large files are sealed
  again after one ([Signed key changes](#signed-key-changes-the-librarys-sync-key); ROT-01 to ROT-06, RTS-01 to
  RTS-04). Both were listed as open below when this review was first written.

- A workspace connection link no longer binds whoever opens it: `POST /v1/workspace/{microsoft|google}/connect` also
  returns a six-digit code that only the requesting app shows. The link's page asks for it (with a warning for a person
  who was sent the link) before it redirects to the provider; five wrong codes end the link
  (`server/test/workspace-connections.test.js` QBW-12). A confirmation inside the app would not have helped: an attacker
  would confirm in their own app.
- A passphrase reset can also remove every passkey and sign out every device (`signOutAll` on `POST
  /account/api/reset`, a tick box on the reset form). Devices are signed out, never told to erase their data. Without the
  tick the "passphrase changed" mail says how many passkeys and devices still have access (`server/test/accounts.test.js`
  PA-22).
- The preview of an invite link to an end-to-end encrypted space names the key wrap (epoch, role, tag) and no longer
  hands it out; the join brings it, uses the invite and leaves a member record. The server drops the wrap of a used-up,
  revoked or expired invite. The inviting device keeps the key that checks join proofs and no longer the link's key
  (`server/test/spaces-e2e.test.js` SE2-08, `app/test/spaces-e2e.test.js` E2E-08).
- A host name that resolves to a private address gets the answer of a name that does not exist (`502`, one message) on
  the routes that fetch an address; an address written as a number is still refused as private. The rule is in the
  outgoing guard itself (`safe-fetch.js` `vet` throws one error for both), so no route can answer them differently: the
  first version of this fix translated the error per route and missed the WebDAV relay, the pull-request source and the
  Nextcloud set-up (`server/test/sec-residuals.test.js` SRV-OUTBOUND-04, `server/test/fetch-ics.test.js`,
  `server/test/ssrf.test.js` SSRF-09, `server/test/imap-capture.test.js` W13I-06).
- Desktop request guard: a trailing dot is taken off the host before the check, so the client connects to the name and
  addresses that were checked; the credential headers dropped on a redirect to another origin are the server's list
  (`desktop/src-tauri/src/lib.rs` unit tests).
- Wording: the note on an encrypted space now says that a removed member is shut out once an admin's device has given
  the space a new key, and that a member's device which has not seen the removal may write under the old key for up to
  48 hours.
- The binding cookies of the OIDC and workspace sign-in flows are `__Host-` cookies over https, read under that name
  only, and the Origin check of the cookie routes refuses a plain-http origin of the same host on a request that came
  over TLS (`server/test/admin-oidc.test.js` LO-00, `workspace-connections.test.js` QBW-13,
  `admin-second-factor.test.js` LA-10, `accounts-cross-origin.test.js` PX-09).

**Still open** (what the fixes above leave):

- **Workspace link:** a person talked into typing a code that someone sent them along with the link still connects their
  account to the sender's library. The page warns against exactly that.
- **Reset without the tick** keeps passkeys and devices; that is the person's choice and the mail states it.
- **Invite links:** whoever holds a link and also has the server's copy of the wrap (the server's operator, before the
  invite ran out) can open the key of that epoch; only a key change ends that. An app from before this change joins by
  link without a proof and waits for an admin to let it in. A copy of the inviting device's storage can make join proofs
  for its open invites (it cannot open the key).
- **Timing** can still tell a name that was looked up from one that was not; the answers are the same.
