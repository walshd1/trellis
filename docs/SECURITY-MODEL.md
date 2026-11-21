# Trellis security model

Wave 11 security pass (prefix `w11x`), updated with the red-team findings on commit 41aa02e (CRY-01 to CRY-04, SRV-01, SRV-02).
Reporting a vulnerability: [SECURITY.md](../SECURITY.md).

Trellis is a local-first task and notes app. The app (`app/`) keeps its data on the device and syncs it through a provider the
user picks: the self-hosted Trellis Sync server (`server/`), a WebDAV folder, Google Drive, Dropbox or OneDrive, or a local
folder. The server is optional and small: Node built-ins only, one namespace per token.

Tests for everything below: `server/test/security-*.test.js` (SEC-Hxx headers and CORS, SEC-Lxx limits and quotas, SEC-Ixx
input, tokens and audit), `server/test/ssrf.test.js`, `app/test/wave11-sec.test.js` (W11X-Uxx, sync crypto and ZIP caps),
`app/test/wave11-sec.smoke.js` (W11X-Sxx, XSS, plug-ins, secrets, data safety) `app/test/sync-crypto.test.js` and, for the round-2 crypto fixes, `app/test/redteam-crypto2.test.js` (RC2-Uxx) and
`app/test/redteam-crypto2.smoke.js` (RC2-Sxx); for document conversion (red team round 7), `app/test/odf-sanitiser.test.js` (ODF-S01…S07, including a fuzz of namespace permutations), `server/test/convert.test.js` (CV-S12…S15) and the `office.rs` tests.

## 1. Assets

| Asset | Where it lives | Why it matters |
| --- | --- | --- |
| Tasks, projects, areas | Device storage (localStorage / IndexedDB / Firestore in the artifact); sync snapshots; `DATA_DIR/<ns>/data.json` on the server | The user's plans, people, dates. Confidentiality and integrity. |
| Notes and pages | The same snapshots (`pages`), attachments under `DATA_DIR/<ns>/attachments/` | Free text, often more sensitive than tasks. |
| Sync tokens | Server config (`TRELLIS_SYNC_TOKENS`, or only hashes with `TRELLIS_SYNC_TOKEN_HASHES`); device settings (`w5dServer`, platform secrets) | A server token reads and writes the whole namespace. |
| API, capture and path-secret tokens | `DATA_DIR/_secrets.json` as sha256 only; shown once at creation | Scoped access (read / write / capture, projects, expiry); calendar feed, MCP, broker, e-mail-in and webhook URLs. |
| AI provider keys | Browser: AES-GCM ciphertext in localStorage under a non-extractable IndexedDB device key (`app/js/appflowy-ai.js`); apps: platform secret store | Billing and the user's AI account. |
| Sync encryption passphrase and keys | Never stored. Derived keys in memory; raw keys in device meta (`syncEncKeys`) only with "Remember on this device" | Everything end-to-end encrypted depends on them. |
| Integration credentials | Server: `DATA_DIR/<ns>/integrations.json`, `w10i.json` (task-source tokens, webhook signing secrets, Slack URL); file mode 0600 | Access to GitHub, Jira, Microsoft 365 and similar, and the ability to sign webhooks. |
| Server keys | `DATA_DIR/_vapid.json` (Web Push), `DATA_DIR/_w10i.key` (push action URLs), mode 0600 | Forged push actions or notifications. |

## 2. Actors

| Actor | Trusted with | Must not be able to |
| --- | --- | --- |
| **Device owner** | Everything on their device and in their namespace | n/a (the user) |
| **Server token holder** (each configured token = one namespace) | Full read/write of that namespace, token management, integrations | Reach another namespace, the server's files, or other hosts on the server's network (SSRF) |
| **API token holder** (read / write / capture scopes, optional project list, expiry) | What the scopes and projects allow | Manage tokens, secret URLs or integrations; read outside its projects; sync the whole library without read+write |
| **Capture-only token holder** (phone shortcut, `tcap_`) | Adding plain Inbox tasks (and a voice recording) | Read anything; create projects or set tags, contexts, priority or dates (SRV-02); fill the disk (SRV-01) |
| **Shared-space member** (member token `tmem_`, one space, a role read from `space.json` on every request; only with `TRELLIS_SYNC_SPACES=1`) | Within that space: viewer reads and pulls; commenter likewise (comments come in step S4); editor writes; admin also manages invites and members below admin; owner everything, incl. admins, transfer, delete | Reach another namespace (personal or another space); use capture, tokens, secret addresses, integrations, push, webhooks or outgoing-fetch routes; push as a viewer or commenter; speak for another member's HLC node; keep any access after removal (tokens revoked, role re-checked under the namespace lock); grant admin unless owner |
| **Webhook / e-mail caller** (knows a secret URL) | Adding Inbox tasks through that URL | Anything else; growing the library past the record ceiling |
| **Other users on a shared server** | Their own namespaces | Read, guess or exhaust another namespace (disk, rate limits) |
| **Malicious plug-in** | The plug-in API it was given (pasted: the documented API; package: its manifest permissions) | Touch the page, its storage, the sign-in or the sync keys; reach the network without the `network` permission (package plug-ins) |
| **Malicious imported file** (backup JSON, Notion / Obsidian / ZIP export, ICS, plug-in ZIP) | Becoming data | Run script, pollute prototypes, exhaust memory (ZIP bombs) |
| **Malicious web page** | Nothing | Read API answers cross-origin, frame the app, run script through rendered content |
| **Hostile network** | Nothing | Read or change sync traffic (TLS; E2E encryption on top) |
| **Malicious sync server or files provider** (red team CRY) | Storing the user's (encrypted) data | With E2E on: read it, inject or delete records, roll it back, learn which task is tracked, crash the client |

## 3. Trust boundaries

1. **Browser page ↔ the rest of the web.** The app's own origin; CDN scripts (marked, DOMPurify, SortableJS, KaTeX, Mermaid) in
   the artifact build, vendored copies in the PWA / desktop / mobile builds.
2. **Rendered content ↔ the app.** Everything a user, an import, an AI model, a link preview or another device wrote is data and
   is rendered through escaping renderers and the sanitiser.
3. **Plug-in frame ↔ the app.** `<iframe sandbox="allow-scripts">` (no same origin) and a checked postMessage API.
4. **Device ↔ sync provider.** TLS; with sync encryption on, the provider only ever sees authenticated ciphertext.
5. **Client ↔ server API.** Bearer tokens per namespace; scopes; per-IP and per-token limits; body limits.
6. **Server ↔ outgoing requests to user-supplied URLs** (webhooks, Slack, Web Push, task sources, calendar feeds, link previews,
   plug-in downloads): `server/src/safe-fetch.js` only.
7. **Server process ↔ disk.** `DATA_DIR` per namespace, path checks, atomic writes, mode 0600/0700.

## 4. Mitigations

### Server (`server/`)

| Threat | Mitigation | Where |
| --- | --- | --- |
| Clickjacking, MIME sniffing, referrer leaks | Every answer: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; sandbox` (JSON, attachments, calendars) | `src/security.js` `applyBaseHeaders`, `src/app.js` `route` |
| Downgrade to http | `Strict-Transport-Security: max-age=31536000` on TLS sockets, behind a trusted proxy that reports https (`TRELLIS_SYNC_TRUST_PROXY`), or with `TRELLIS_SYNC_HSTS=1`; never from an untrusted `X-Forwarded-Proto` | `src/security.js` `overTls` |
| XSS in the served web app | CSP for HTML pages with a fresh nonce on every `<script>` per answer (`script-src 'self' 'nonce-…'` + the three CDN hosts; no `unsafe-inline`/`unsafe-eval` for scripts), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'self'`, `worker-src 'self' blob:`. `connect-src *` because the app talks to whatever sync server, CalDAV / WebDAV folder or AI endpoint its user sets. A 304 carries no CSP, so a cached page keeps the policy whose nonce it holds. `sw.js` and assets carry no CSP (it would limit the service worker). Plug-in srcdoc frames inherit the policy; their scripts carry the page nonce. | `src/webapp.js`, `src/security.js` `webAppCsp` / `injectNonce`, `app/js/org-extra.js` `cspNonce` |
| CORS abuse | Only listed origins are echoed (with `Vary: Origin`); `*` echoes the caller's origin because `Authorization` needs it, but credentials (cookies, HTTP auth) are never allowed: auth is a bearer token the page must hold | `src/app.js` `corsHeaders` |
| Large bodies | Every route that reads a body has a limit, checked on `Content-Length` and while streaming: snapshot `TRELLIS_SYNC_MAX_BODY`, JSON `TRELLIS_SYNC_MAX_JSON_BODY`, MCP and broker `TRELLIS_SYNC_MAX_MCP_BODY` (4 MB), attachments and capture audio `TRELLIS_SYNC_MAX_ATTACHMENT_BYTES`, presence 16 kB, push actions 4 kB, e-mail in 10 MB | `src/http-util.js` `readBody`, `src/app.js`, `src/w10-*.js` |
| Brute force, floods | Failed authentications per IP (`TRELLIS_SYNC_AUTH_FAILURE_MAX`); requests per IP on API routes (static web-app files exempt: PWA installs behind one NAT); requests per token from any address (`TRELLIS_SYNC_TOKEN_RATE_MAX`) | `src/app.js` `API_PATH`, `perToken`, `src/security.js` `createLimiter` |
| Disk exhaustion (SRV-01) | One storage budget per namespace over all of `attachments/` (files, capture audio, blobs), `TRELLIS_SYNC_STORAGE_QUOTA_BYTES` (2 GB). Bytes are reserved under the namespace's quota lock against a running total before streaming, committed with the real size, released on failure, freed on delete; concurrent uploads can't pass it (the earlier blob quota was a check-then-write race). `507` past it. | `src/quota.js`, `src/app.js` attachments / capture, `src/w10-data.js` `blobPut` |
| Library growth through creates | The record ceiling `TRELLIS_SYNC_MAX_ITEMS` applies to every server-side create (REST, capture, e-mail in, incoming webhooks, CalDAV, MCP), not only to uploads; `507`, nothing written | `src/service.js` `mutate` |
| Library growth through merges (SRV2-03) | The record ceiling also holds for the merged result of an upload, so several uploads of distinct records can't add up past it; `data.json` has its own size budget per namespace, `TRELLIS_SYNC_MAX_DATA_BYTES` (100 MB), checked on every write (shrinking writes pass). `507`, nothing written | `src/service.js` `putData`, `src/store.js` `update` |
| Event-loop stalls through merges (R5-02) | The per-item / per-block merge is linear (map lookups, no `indexOf` in loops); one upload may need at most `TRELLIS_SYNC_MAX_MERGE_ITEMS` (300,000) items and text lines of fields merged per item in records both copies hold, else `413` before the merge (a 92 MB upload of 500-block notes is refused after a 42 ms count instead of blocking for about 37 s) | `src/merge.js` `mergeWork`, `src/service.js` `putData` |
| Delta-log growth through node ids and acks (R6-02) | The delta log (`delta.json`, parsed on every delta request) only remembers nodes that took the snapshot exchange (`PUT /v1/data?delta=`, write scope): pulls add no node (a write-capable request from an unknown node gets `fallback: "stale"`; a read-only token is never a known node). At most `TRELLIS_SYNC_DELTA_MAX_NODES` (200) known nodes / `_MAX_NODE_BYTES` (256 KB), least recently seen evicted (they take the snapshot exchange like stale nodes); a stored ack keeps only the log's own nodes, clamped to its positions; past `TRELLIS_SYNC_DELTA_MAX_LOG_NODES` (1,000) distinct nodes with entries the log starts a new epoch. Red team PoC: 600 pulls from fresh node ids with 1000-key acks grew `delta.json` to 7 MB and every delta request to 266 ms; now 0 nodes added and ~1.5 ms, and 600 nodes registered by snapshot exchanges stay at 200 nodes / 24 KB | `src/delta.js` `fitNodes`, `trimAck`, `tooManyNodes` |
| Delta seq poisoning (R6-01) | A node's `seq` in the delta log advances only through entries appended under that node; `PUT /v1/data?delta=<node>:<seq>` is a claim used for that node's own push only up to the vector it sends, so naming another device's node cannot skip its pushes or force it onto snapshots. Each device sends a random node key (`key`, `?dk=`); its SHA-256 is bound to the node id on first use, and pushes, sealed batches, acks and claims under a bound node need it (`fallback: "node_key"`). Works with one token shared by several devices. Red team PoC: a forged `?delta=victim:9e14` made the victim's next push `applied=0` for ever; now it is applied (`applied=1`, vector 2) | `src/delta.js` `owner`, `claim`, `handle` |
| Far-future timestamps (SRV2-01 / SRV2-02) | Every time a client can push into a merge (record times, `savedAt`, tombstones, `settingsMeta`, `settingsTombstones`) is clamped to now when more than 5 minutes ahead, on the uploaded and the stored copy (stored values heal at the next merge); `savedAt` / tombstone values must be epoch ms. The CalDAV sync-token is capped at the server's now, and a future token gets `DAV:valid-sync-token` (full resync) | `src/merge.js` `clampFuture` / `mergeTombstones`, `src/caldav.js` `lastChange` |
| Capture tokens doing more than capture (SRV-02, SRV2-04) | Capture-only tokens (and API tokens without `write`) add the text as typed: Inbox, no project, no quick-add (no new projects, tags, contexts, priority or dates). An idempotency replay (`captureId`, e-mail Message-ID, incoming-webhook `id`) answers `{replayed, id}` only, never the stored task, unless the caller may read that task (full token, or an API token with `read` on its project) | `src/service.js` `capture({restricted})` / `emailIn`, `src/app.js`, `src/w10-int.js` `hookIn` |
| Timing attacks on tokens | Server tokens: `crypto.timingSafeEqual` over sha256 digests of every configured token; CalDAV basic auth the same; broker signatures and push action URLs `timingSafeEqual`; API / capture / path secrets are looked up by their sha256 (no comparison of the secret itself) | `src/app.js` `authenticate` / `basicToken`, `src/broker.js`, `src/w10-int.js`, `src/store.js` `lookupSecret` |
| Token theft from disk | API, capture and path-secret tokens are stored as sha256 only and shown once. Server tokens may be configured as hashes (`TRELLIS_SYNC_TOKEN_HASHES`), so no plaintext token needs to sit in the server's configuration | `src/store.js`, `src/config.js` |
| Unaccountable token changes | Every token and secret-address creation and revocation (API, capture, calendar, MCP, broker, e-mail in, incoming webhooks) is written to `DATA_DIR/_audit.log` (JSON lines, mode 0600; rotated past `TRELLIS_SYNC_AUDIT_MAX_BYTES`, default 10 MB, keeping `TRELLIS_SYNC_AUDIT_KEEP` older files, default 5, so it cannot fill the disk) and the structured log: event, kind, id, label, scopes, expiry, a 12-character namespace prefix, client IP and user agent; never a secret | `src/security.js` `createAudit` / `auditSecrets` |
| Path traversal | Attachment paths: at most 8 segments matching `[A-Za-z0-9][A-Za-z0-9._-]*`, no `..`, resolved under the namespace root; blobs: 64 hex characters; web-app files: resolved under the web root, no dot-segments or NUL; page, task and project ids looked up as own properties only | `src/app.js` `attachmentPath`, `src/w10-data.js`, `src/webapp.js`, `src/pages.js`, `src/trellis.js`, `src/areas-sections.js`, `src/caldav.js` |
| Prototype pollution | JSON bodies parsed without `__proto__` / `constructor` / `prototype` keys; uploaded snapshots and MCP arguments stripped in place; the merge (app engine and fallback) skips those keys and reads own properties only | `src/security.js` `safeJsonParse` / `stripProtoKeys`, `src/http-util.js`, `src/service.js`, `src/merge.js`, `src/mcp.js` |
| MCP abuse | Batches of at most 50 messages; capture text ≤ 20 000 characters; search query ≤ 1000; snapshot strings parsed prototype-safe; path secret + Origin check (claude.ai / claude.com or `TRELLIS_SYNC_CORS_ORIGINS`) | `src/mcp.js`, `src/app.js` |
| CalDAV abuse | Bodies ≤ `TRELLIS_SYNC_MAX_JSON_BODY`; iCalendar ≤ 50 000 lines, nesting ≤ 12, ≤ 5000 components (`413`); XML read with regular expressions only (no DTDs, no entity expansion) | `src/ical.js` `parse`, `src/caldav.js` |
| SSRF | Every outgoing request to a user-supplied address resolves the name, refuses private / loopback / link-local / CGNAT / multicast / mapped addresses, pins the socket to the checked address (no DNS rebinding), caps size and time; redirects re-checked or refused. Operator allow-lists for LAN hosts. | `src/safe-fetch.js`, `test/ssrf.test.js` |
| Plug-in downloads | Through `safe-fetch.js`, 2 MB cap | `src/w10-int.js` `fetchPlugin` |
| Document conversion (LibreOffice) | Off unless the operator sets `TRELLIS_SYNC_LIBREOFFICE` (an absolute soffice path, or `auto` to opt in to detection). `read` scope (project-limited and capture tokens refused), per-token rate limit, body cap, ODF signature check (stored `mimetype` first; text / spreadsheet / presentation only), ZIP caps (entries, sizes, ratio; no encrypted or `..` / absolute / backslash names); the package is sanitised before soffice sees it and re-packed. `clean()` is namespace-aware (red team R7-01: it used to match literal prefixes, so `xmlns:xl="…/xlink"` + `<style:background-image xl:href="file:///…">` got a server file into the PDF): every name is resolved to {namespace URI, local name} and every rule applies to the resolved name; a package that binds a known namespace to a non-canonical prefix, re-binds a standard prefix, declares a default namespace or a near-miss of a known URI (which LibreOffice may normalise) is refused, as are DTDs, entities, encodings other than UTF-8 and processing instructions other than the XML declaration (removed); namespaces the writers don't use are stripped with their content; macros, scripts, event listeners, objects, forms, DDE, database fields, linked sections / tables / fonts / templates, formulas, formula conditions, `xml:base`, external cell references and every URI attribute (`*:href` on background / fill / header / bullet / font images and elsewhere, `text:url`, `*-url` / `-uri` / `-src`, `draw:engine`) that is not a picture in the package (or a web / mail link on `text:a`) are removed; `settings.xml` and the old manifest are dropped. soffice runs without a shell, with fixed file names in a fresh 0700 directory, a fresh profile per run whose registry disables macros and active content, link updates and recalculation, trusts no location and removes the http / https / WebDAV / CMIS content providers (so no URL can be fetched), a minimal environment (no server secrets; proxies, and LibreOffice's own proxy setting, at a closed port; `file://` never goes through a proxy), and, on Linux, a sandbox detected at start-up (bubblewrap, else unshare + chroot): read-only system directories, an empty `/tmp`, the run directory as the only writable path, no network, its own PID namespace, the data directory never visible (`TRELLIS_SYNC_CONVERT_SANDBOX`, `_REQUIRED` refuses to convert without one, `_BIND` adds read-only paths); a wall-clock timeout that kills the process group, a concurrency limit with a bounded queue; the run directory is removed after every run and stale ones at start-up. Output is returned as an attachment under a fixed name. | `src/convert.js`, `app/lib/odf.js` `clean()`, `test/convert.test.js` CV-S12…S15, `app/test/odf-sanitiser.test.js` |
| Shared-space members doing more than their role (plan 2.3) | One default-deny gate (`authorizeMember`) runs before every `/v1` route for a member token: the first entry of `POLICY` matching the method and path names the lowest role allowed or `{deny: reason}`; no entry → `403 space_forbidden`. The role is read from `space.json` on every request and re-checked under the namespace lock by every write and delta request (`requestGuard`), so a removal or demotion refuses requests already in flight. Space namespaces (`sha256("space:" + id)`) are never configured namespaces, so path secrets and CalDAV cannot reach them. A member's delta node and `?delta=` claim must be one of its registered nodes. Route coverage: `test/space-authz.test.js` discovers every `/v1` route family in the source and fails until it has a `POLICY` entry, checks every family × path × method × role against the plan's matrix, and checks that no route before the gate honours a member token | `src/space-authz.js`, `src/spaces.js`, `src/security.js` `requestGuard`, `src/app.js` `v1` |
| Invite guessing and membership abuse (spaces) | Invite secrets are 128 bits, in the URL fragment of the app's link (never in logs or `Referer`), stored and looked up as sha256; they expire (≤ `TRELLIS_SYNC_INVITE_MAX_TTL`), run out (`maxUses`) and can be revoked. Failed joins count per IP and per space (`TRELLIS_SYNC_JOIN_FAILURE_MAX` / `_SPACE_MAX`, then `429` even for the right secret) and toward the failed-auth limit. Admins cannot grant admin or manage admins (invites, role changes, approvals, removal); ownership moves only by transfer. Removal is immediate: `space.json` first, then the token, then the member's nodes and node keys leave the delta log. Every membership change and failed join is audited without secrets | `src/spaces.js`, `test/spaces-members.test.js` |
| Encrypted namespaces | The server stores the envelope (v1 or v2) as-is, needs `If-Match` to replace it, and refuses REST / MCP / CalDAV reads with `409` | `src/service.js` |
| Public pages (`/p/<slug>`) leaking more than the published item | The device uploads a separate plain copy of the one item (built by `app/js/docs-publish.js`: the page's own Markdown and images, a view's rows, a form's fields); the server stores it apart and never reads the library for a public request; 192-bit slugs looked up by hash; unpublish / new link / expiry act at once; unknown slugs count as failed authentication; listing needs `read`, changes need `write`, project-limited and capture tokens are refused | `src/publish.js`, server/test/publish.test.js PUB-S01, S03, S04, S07 |
| XSS on public pages | Rendered on the server by `vendor/doc-render.js`: all uploaded text escaped, only fixed tags, http(s) / mailto links, raster `data:` images; CSP `default-src 'none'` with a per-response style nonce, no script source at all, `frame-ancestors 'none'`, `sandbox` on read-only pages; noindex, no-referrer, no-store | `app/lib/doc-render.js`, `src/publish.js`, PUB-S02 |
| Form spam and abuse | Honeypot field, HMAC-signed time token (minimum fill time, one day maximum), 32 KB body, field length caps, choice and e-mail checks, per-IP-per-form and per-form rate limits; answers become Inbox tasks without quick-add parsing (no projects, tags or dates from strangers); the reply is a fixed page | `src/publish.js`, PUB-S05 |
| Publishing from an end-to-end encrypted library | The library stays an encrypted envelope; the app uploads the plain copy only after the user ticks a warning; form answers are queued for the device instead of being written into the library | `app/js/docs-publish.js`, `src/publish.js`, PUB-S06, test/docs-publish.smoke.js DXP-02 |

### App (`app/`)

| Threat | Mitigation | Where |
| --- | --- | --- |
| XSS through rendered Markdown / HTML | Renderers escape by construction (the page editor's block parser, list rows, cards). Markdown notes, comments, AI answers and chat go through `notesMarkdownHTML` (marked + DOMPurify, or the escaping fallback) and then a final scrub that removes scripts, frames, unsafe objects, event handlers, script URLs, `srcdoc`, `<base>` / `<meta>` / `<link>` while keeping the renderers' rich markup. Pages fall back to the allow-list sanitiser `TrellisSanitize.html` (allow-listed tags and attributes, http(s) / mailto / tel / attachment links, raster / blob / http(s) images, `data-*` only where the caller allows) when DOMPurify didn't load. Link-preview cards set text with `textContent` and keep only https images. Plug-in dialogs escape every string. | `app/js/wave11-sec.js` (`TrellisSanitize`), `app/js/parity.js`, `app/js/appflowy-pages.js`, `app/js/appflowy-editor.js`, `app/js/wave9-pages.js`, `app/js/wave5-big.js` |
| A renderer letting something through | DOM safety net: a MutationObserver strips inline event handlers, `javascript:` / `vbscript:` / `data:text/html` URLs, `srcdoc`, stray `<iframe>`, unsafe `<object>` / `<embed>`, and late `<base>` / `<meta http-equiv>` from everything added to the page (plug-in frames in `#oxPluginHost` and the Settings bookmarklet the app generates for this page's address excepted) | `app/js/wave11-sec.js` `scrub` |
| Transclusion | `![[Note]]` embeds render the source with the page editor's escaping renderer, read-only, depth- and cycle-guarded, and pass the safety net | `app/js/wave11-notes.js` (builder A), W11X-S04 |
| Malicious imports | Backup JSON parsed without prototype keys; sync snapshots parsed without them and stripped before a merge; ZIP reading capped (20 000 entries, 200 MB total, 100 MB per entry and at most 200:1 compression for files over 1 MB by default, enforced while inflating even when the directory lies); plug-in ZIPs 200 entries / 4 MB | `app/js/importers.js`, `app/js/sync.js` `parseSnapshot` / `dropProtoKeys`, `app/js/zip.js`, `app/js/wave10-int.js` |
| Plug-ins | See section 6 | `app/js/org-extra.js`, `app/js/wave5-big.js`, `app/js/wave10-int.js` |
| Secrets in logs, toasts, backups, exports | The AI key and passphrase are never part of the data that is exported, backed up or synced (device-only storage). On top of that, the app learns its own credentials from its requests (Authorization / API-key headers, `?key=`), the AI key field, platform secret fields and the sync passphrase (in memory only), and redacts them and well-known key shapes (`sk-…`, `AIza…`, `tapi_` / `tcap_` / … Trellis tokens, `whsec_`, GitHub / GitLab / Slack tokens, `Bearer …`) from toasts, on-screen status messages, console output and the debug log | `app/js/wave11-sec.js` §3, W11X-S08 |
| PWA treated as a native app | The installed web app (`TRELLIS_PLATFORM: "pwa"`) is a browser page; only Tauri / Capacitor (or the desktop / mobile builds) count as the native apps, so the direct server provider is offered in the PWA | `app/js/wave5-data.js` `apps()` (same fix as `app/js/wave10-int.js`) |

| Native LibreOffice bridge (desktop) | `office_convert` (declared in build.rs, granted to the main window only) takes the raw ODF bytes and re-checks them before soffice runs: a stored `mimetype` first naming the expected kind, stored entries only, part names limited to content / styles / meta / manifest / pictures, no DTDs, scripts, event listeners, objects, forms, DDE, linked sections / tables / fonts / templates or formulas in any tag; the XML is checked by resolved namespace (aliased or re-bound prefixes, default namespaces, near-miss URIs, undeclared prefixes and namespaces Trellis doesn't write are refused), and every URI attribute (`*:href`, `text:url`, `xml:base`, `draw:engine`, external cell references, office schemes anywhere) may only name a package picture or (on links) http(s) / mailto; then soffice runs without a shell in a fresh 0700 temp directory with fixed names, a fresh macro-free profile without network content providers, an empty environment (proxies at a closed port), a 90 s timeout that kills its process group, and the directory removed. The app re-packs its file through `TrellisOdf.clean()` first. | `desktop/src-tauri/src/office.rs`, `app/js/platform.js` |
| Injection through office exports | ODT / ODS / ODP / DOCX / XLSX are written by the app's own writers: every user string is XML-escaped (illegal XML characters dropped), links keep only http(s), mailto and #fragments, spreadsheet text is always a text cell (ODS `office:value-type="string"`, XLSX inline strings) and no formula is ever written, so `=`, `+`, `-`, `@` values stay text; web images in a page are linked, never fetched. | `app/lib/docmodel.js`, `app/lib/odf.js`, `app/lib/ooxml.js` |

### Data safety

| Problem | Fix | Where |
| --- | --- | --- |
| A permanent delete that never went to the Trash came back (the merge keeps a live copy edited within 30 s of a delete) | `purgeTask` and `AppflowyPages.purge` on a never-trashed record stamp its tombstone just past the delete window after this device's newest operation on it: every copy this device saw loses, a later edit elsewhere still wins | `app/js/core.js` `purgeStamp` / `purgeTask`, `app/js/appflowy-pages.js` `purge`, W11X-S10 |
| The restore summary counted only tasks, projects and areas | Pages and slip-box notes are counted too | `app/js/importers.js` `backup`, `app/js/ui-flows.js`, W11X-S11 |

## 5. End-to-end sync encryption

Code: `app/js/sync.js` (`Keyring`, `encryptText`, `openEnvelope`, `runServerSync`, `runFileSync`, `SyncEnc`). Review result and
changes in wave 11:

| Property | Before (≤ 41aa02e) | Now |
| --- | --- | --- |
| Cipher | AES-256-GCM, WebCrypto | unchanged |
| KDF | PBKDF2-SHA256, 310 000 iterations (OWASP 2021 level; OWASP 2023 suggests 600 000), random 16-byte salt per sync space | unchanged default (raising it would lock out devices on older versions); iterations now read from the envelope, validated as an integer in 310 000 … 10 000 000 (no silent clamp of huge values, CRY-04); a device derives a separate key for another iteration count (`salt#iterations` key ids) |
| Nonce | 96-bit random IV per encryption | unchanged (random IVs are safe far beyond the number of sync writes a key sees) |
| Header integrity | format, version, salt, IV and KDF outside the authenticated data (CRY-04) | v2 envelopes bind `[format, v, kdf.name, kdf.hash, kdf.iterations, salt, iv]` as AES-GCM associated data |
| Writer metadata | none | inside the ciphertext: `{deviceId, savedAt, ctr}`, `ctr` a monotonic counter per writing device; the server sees no device id |
| Plaintext injection (CRY-01, High; round 2 CRY-R2-01, High) | `decode()` returned any non-envelope text, so a server or files provider could serve a plain snapshot that was merged and re-encrypted. Round 1 kept one exception, the first sync after turning encryption on (`migrate`), which a server could abuse to inject or delete records, and keep open by failing the push | with encryption on, plain data from the server or a folder is **never** merged, the first sync included (`plaintext_rejected`). What a device migrates is its own local state, which every sync uploads anyway; server sync drops a plain server copy and replaces it with the sealed copy (If-Match), with a toast unless it is the first pull after turning encryption on (the `migrate` flag now only silences that expected warning and ends after one pull); file sync skips plain files, lists them and shows a toast. Other devices keep their data and add it when they turn encryption on with the same passphrase (they read the sealed copy, merge their local state, write it back sealed). The message no longer suggests turning encryption off and on |
| Rollback / replay | not detected | the highest `ctr` seen per writer is kept on the device, with the IV of the envelope that carried it; an older envelope from the same writer, or a different envelope with the same counter (CRY-R2-02), is refused (`rollback`, visible error); once a v2 envelope was seen, v1 envelopes (no counter) are refused the same way. Turning encryption off keeps the salt and this state (`seen`, `seenIv`, `ctr`, `seenV2`), so after turning it on again with the same passphrase an old sealed copy can't be replayed (CRY-R2-01) |
| Backward compatibility | v1 | v1 envelopes still decrypt on a device that never saw v2; the server accepts both |
| Presence leak (CRY-02) | live presence sent task id, start time, device id and device name in clear | with E2E on: an opaque device id (derived from the device id and the salt) and only "tracking yes/no"; the details travel in the encrypted snapshot (`app/js/wave10-data.js` `wireDevice`) |
| Download size (CRY-03) | none: a hostile server could crash the client | sync texts over 50 MB (`TrellisSync.setMaxBytes`) and snapshots over 200 000 records are refused before parsing; the HTTP client (`maxBytes`, default 50 MB) and WebDAV reads check `Content-Length` and stop while streaming |
| Salt choice (CRY-R2-03, Low) | a device without a salt adopted the salt the server's envelope named (unauthenticated) as its writing salt, and kept it even when the sync failed: a server could give every victim one salt and crack weak passphrases with one precomputed dictionary | a device makes its own random salt; a salt named by the sync data is only used to try to read. It joins another salt only after an envelope under it opened (proof the salt came from a device with the passphrase) and only while it has written nothing under its own; the joined salt is saved on the device (`syncEnc.salt`) only once a write under it succeeded. Joining an existing library therefore still ends with one shared salt |
| Attachment blobs (CRY-R2-04, Medium) | large-attachment blobs went to the server in the clear, named by the SHA-256 of the file (the server could read them and confirm a known file) | with encryption on, a blob is sealed before upload: AES-256-GCM under a key derived from the sync key (HKDF-SHA256, info `trellis-blob-enc-v1`), IV = HMAC-SHA256(key derived with info `trellis-blob-iv-v1`, file)[0..12], body `TRB1` + IV + ciphertext; it is named by the SHA-256 of that body (the server's hash check is unchanged). The attachment record carries `blobEnc: {v: 1, salt}` inside the sealed snapshot. Nothing uploads while encryption is on but locked. Blobs uploaded with encryption off (no `blobEnc`) download as before, checked against their plain SHA-256; a plain body under a sealed record is refused (`app/js/sync.js` `sealBlob` / `openBlob`, `app/js/wave10-data.js`) |
| Future timestamps in the client merge (server round 2 SRV2-01/02 follow-up) | the device merge used raw times, so with E2E or file sync (no server to clamp) one far-future `updatedAt`, tombstone, `savedAt` or settings stamp won every merge for ever | `mergeSnapshots` clamps every time more than 5 minutes ahead to now on both sides first (record times incl. ISO strings and `tsdAt`, tombstones, `savedAt`, `settingsMeta`, settings tombstones, settings item `updatedAt`, page block stamps), like `server/src/merge.js`; a device's own far-future tombstones are re-sent clamped; a far-future `savedAt` never wins the file-sync device pick (`clampFuture`) |
| Key rotation | only by turning encryption off (plain data on the server for a moment) and on | Settings → Sync → "Change sync passphrase" (`SyncEnc.rotate`): a new salt and key, used from the next write; keys for older salts stay so older data still opens; other devices ask for the new passphrase when they meet the new salt |
| Delta sync, encrypted (sealed batches; `app/js/sync.js` `sealBatch` / `openBatch`, `app/js/sync-delta.js` `encSync`, `server/src/delta.js`) | — | with encryption on, delta sync never sends a plain entry: each device's changes since its last batch (the whole records its op log names, purges, settings keys) are sealed as one **envelope v3** `{format, v: 3, kdf, salt, iv, data, node, seq}` under the same key as the snapshot. `node` (the device's HLC node id, 10 random characters) and `seq` (its own batch count, kept across relays) are in clear so the server can store and relay batches by node and seq, and they are AES-GCM associated data with the header; inside: `{node, seq, prev, vector}` + payload, `prev` = the IV of the sender's previous batch, `vector` = what it had applied. The server stores and hands out batches without merging (it cannot read them), refuses another envelope under a used seq or a seq that does not follow on (`409 seq_conflict`), accepts the very same envelope again (a lost answer), and never accepts a batch under another node's name. A device opening a batch refuses: a plain object (`plaintext_rejected`), a seq at or below the last one applied from that node or carried by an authenticated snapshot (`replay`, the very same envelope again is skipped), a seq past the next one (`gap`: a dropped batch; two batches of one device reordered show the same way), a batch that does not authenticate (`tampered`: moved to another node or seq, changed), a batch whose `prev` is not its predecessor's IV (`fork`), and an answer in which a later batch of any device says its sender had applied a batch of another device the server did not deliver (`withheld`). The server's coverage vector for a snapshot without a complete sealed vector is only a claim (R6-03, section 7). The state (`bseq`, `bprev`, `bpend`, `bseen`, `bseenIv`) is kept with the rest of the replay state and survives turning encryption off and on. Compaction: a device uploads a fresh sealed snapshot whose sealed meta carries the vector of batches it covers (`PUT /v1/data?vector=` tells the server, which drops those batches; it never accepts more coverage than it holds), so a device that falls back to the snapshot takes the coverage from the authenticated snapshot, not from the server. Tests: app/test/sync-delta-enc.test.js (DE-01…11, a hostile server simulated by changing its answers), server/test/delta.test.js (DS-15…18) |

**What still leaks to the sync provider with E2E on:** the size of the encrypted snapshot and of attachments, when and how often
devices write, the number of device files (file providers name them `trellis-sync-<deviceId>.json`), with delta sync the size of
each sealed batch, the HLC node id of the device that sent it and its batch count (so the number of devices and how often each
syncs, as before, but per batch), the salt and KDF
parameters, client IP addresses, and the "tracking yes/no" bit. Large-attachment blobs uploaded while encryption is on are
sealed, but their size, when they are uploaded, and whether two attachments are the same file (deterministic sealing, so
the server stores a file once) still show. Blobs uploaded before encryption was turned on stay on the server in the clear
under their plaintext SHA-256 until they are removed on the server (they are not re-encrypted). Smaller
attachments kept inside task records travel in the sealed snapshot; files the server receives directly (capture audio,
e-mail in, the REST attachments API) are not covered by E2E.

**What E2E does not protect against:** a provider that withholds data or serves the newest copy it has to some devices only
(denial of service, not forgery): the counter catches an older or different copy from a writer the device has seen, but
not a server that keeps serving the latest copy it chose to keep (freeze), nor an old genuine copy from a writer this device
has never seen (first contact has nothing to compare with), so a deletion made on an isolated device can be hidden until
that device's own copy arrives; a compromised device; a weak passphrase (8 characters minimum, no strength meter); keys
remembered on the device ("Remember on this device" stores raw keys in device storage).

### 5a. Device identity, signed batches and the signed roster (foundation for P2P sync and E2E spaces)

Code: `app/js/identity.js`, `app/js/sync.js` (Keyring `channel()`, `sealBatch4` / `openBatch4`), `app/lib/roster.js`
(vendored to the server, unused there). docs/P2P-MULTIUSER-PLAN.md step P1; formats in app/CONTRACT.md "Identity, envelope v4
and the signed roster". Nothing in the app calls these yet: they add no attack surface to existing installs until a later
step wires a transport to them.

| Property | Choice and reason |
| --- | --- |
| Algorithms | ECDSA P-256 / SHA-256 for signatures, ECDH P-256 for wrapping, HKDF-SHA256, AES-256-GCM: available in WebCrypto in every browser and WebView Trellis ships in (WKWebView, Android WebView, WebView2) and in node:crypto for the server. Ed25519 / X25519 can be added later as a second `alg`. Signatures are IEEE P1363 (r‖s, 64 bytes), WebCrypto's format, which node:crypto verifies with `dsaEncoding: "ieee-p1363"` |
| Private keys (WEB-03, SUP-05) | generated non-extractable, stored as CryptoKey objects in IndexedDB (`trellis-identity`), never in localStorage, meta, backups or sync. Script running in the app's origin can use them while it runs (same-origin script is game over, as before) but cannot copy them to another machine |
| Fingerprint (kid) | base32 of SHA-256(SPKI(sign) ‖ SPKI(dh)), 26 characters = 130 bits: a second-preimage on a chosen kid costs about 2^130. Keys are self-certifying: a roster op naming a kid with keys whose fingerprint differs is refused, so one kid has one key everywhere |
| Key wrapping | HPKE-style base mode (clean-room, not RFC 9180 wire-compatible): ephemeral ECDH P-256 per wrap, HKDF-SHA256 with both public keys in the info (a wrap cannot be re-targeted to another recipient by splicing), AES-256-GCM with the caller's context as associated data (e.g. space, epoch, member, kid), so a wrap for one epoch or space does not open as another |
| Envelope v4 | the sender's signature covers the clear header (format, v, channel, epoch, IV, node, seq, kid) and SHA-256 of the ciphertext; the header is also the AES-GCM associated data. Closes "any key holder can forge any node's batch" for the new channels: a group-key holder can still read, but a batch opens only if its kid is in the roster, the node belongs to that kid (the R6-01 class, without trusting a server), the signature verifies, and replay / gap / fork per node pass. Checks run cheapest first, the roster before any crypto, the signature before decryption |
| Channel isolation | each channel (`p2p:<gid>`, `space:<id>`) has its own seq stream, replay state and keys; the channel id is signed and bound, so a batch moved to another channel or to the v3 relay is refused, and v4 never touches the v3 state (`bseq`, `bseen` …) |
| Replay state (CRY-R2-02, SYNC-02) | v3's rule per channel: a seq at or below the last applied (or anchored) is `replay` unless it is the very same envelope; a seq past the next is `gap` (a fresh channel expects seq 1: never empty-and-permissive); a `prev` that is not the previous IV is `fork`. `anchor()` takes positions only from authenticated sources and never lowers them |
| Removal | `remove {kid, cutoff}`: the removed key's batches past `cutoff[node]` are refused even under an old epoch (nodes the cutoff does not name: nothing more), so a removed device is stopped mid-stream without trusting relays; its later roster ops are ignored; `rotate` gives the remaining keys a new epoch key |
| Roster integrity | every op is signed by its author; the linear order is a deterministic function of the op set (topological, then signer precedence owner > admin > others, then HLC, then id), and an op applies only if its signer held the role at its place, so every device computes the same roster and a member cannot raise its own role, add members, or rotate. Precedence before HLC means a backdated op by a lower role still loses to a concurrent op of a higher role. The genesis is pinned at pairing / join, so a second genesis made by anyone else is ignored |
| Parsing (R4-01, R4 / R5 prototype lessons, CRY-03) | roster ops: depth checked on the raw text before `JSON.parse`, 64 KB per op, 32 parents, 32 nodes per key, 2,000 ops, 500 keys, strict field lists; state in Maps; JSON maps read through validated own keys (`__proto__` refused, `constructor` an ordinary node). Envelopes: flat with known fields only, `maxSyncBytes` cap, sealed meta pruned to the depth bound, vector trimmed to roster nodes (R6-02) |

Residual (P1): a P2P group admin or a space owner can do anything the roster allows (add keys, remove, rotate), and a key
that held "remember admin" on a stolen device can too (docs/P2P-MULTIUSER-PLAN.md 1.5); concurrent ops of equal precedence
are ordered by their signers' HLC, which a signer chooses; the channel keys live in memory only in this step (the step that
wires a transport decides where they are kept); a removed key keeps whatever it already read; per-field attribution among
writers of one channel is not verifiable (batches carry whole records).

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

Still open (residual): pasted plug-ins (no manifest) keep the full API and can reach the internet, as their warning says; a
plug-in with `tasks.read` + `network` can exfiltrate tasks it lists. Plug-ins shared through sync need a per-device "Allow"
(`app/js/wave5-big.js`; SHA-256 pinning of that approval is being added by the app red-team fixes).

## 7. Known residual risks

- **Artifact, `file://`, desktop and mobile builds have no CSP header.** The server's CSP only covers the PWA it serves. A CSP
  meta tag for the other builds, SRI for CDN scripts and vendoring KaTeX / Mermaid / fonts are being added by the app
  red-team fixes; the server policy should then be kept in line with that meta tag.
- `style-src 'unsafe-inline'` (the app styles elements inline) and `connect-src *` (user-configured endpoints) in the web
  app's CSP.
- Task-source tokens, webhook signing secrets and the Slack URL are stored in plain text on the server (file mode 0600): the
  server needs them to call those services. Server tokens in `TRELLIS_SYNC_TOKENS` are plain text in the environment (use
  `TRELLIS_SYNC_TOKEN_HASHES`).
- Client secrets in the browser (sync server token, WebDAV password) live in localStorage; moving them to encrypted IndexedDB is
  being done by the app red-team fixes. The AI key is already encrypted under a non-extractable device key, which protects
  against copying storage, not against script running in the page.
- Rate limits and running totals are in memory: a restart resets them; several server processes don't share them.
- Delta node ownership (R6-01) is trust on first use: a node without a bound key (an older client that sends none, or a log
  whose binding table is full) can still be pushed as by any write-capable token of the sync space, and a peer that binds an
  older client's node id before that client upgrades makes the client's delta pushes fall back to snapshot exchanges (no data
  is lost). A token that can write can already change the library directly, so this only adds a targeted way to demote a
  device to snapshot sync.
- Encrypted delta sync: a server can withhold the newest batches of every device at once (no later batch then names them) or
  serve a device nothing new (freeze), as it can with snapshots; it can drop batches only by also dropping every later batch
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
- The DOM safety net covers elements added after load; the event-attribute list is long but finite.
- With DOMPurify loaded, `notesMarkdownHTML` keeps `data-*` attributes from raw HTML in a note (DOMPurify's default), so a note can contain a button carrying an app `data-act` (a click runs that in-app action, no script). Fix: `ALLOW_DATA_ATTR: false` in its DOMPurify call (`app/js/parity.js`, owned by the app red-team fixes; the app's own links are added after DOMPurify, so they are unaffected).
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
  encrypted library wait unencrypted on the server until the device fetches them.
- Embeds (`app/js/docs-embeds.js`) load third-party players only after a click, in sandboxed frames without
  `allow-same-origin`; once loaded, the provider sees the viewer's address like any web page would.
- The server's `/v1/link-preview`, `/v1/fetch-ics` and plug-in download fetch public URLs on the user's behalf (SSRF-safe, but
  they reveal the server's address to those hosts).
