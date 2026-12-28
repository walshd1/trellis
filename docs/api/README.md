# Trellis public API (v1)

A documented, versioned REST API on the Trellis sync server, for scripts and third-party apps. It lives at `/api/v1` and
is off until the operator sets `TRELLIS_SYNC_PUBLIC_API=1`.

- **Description:** OpenAPI 3.1 at `GET /api/v1/openapi.json` (no token needed), copied to [openapi.json](openapi.json).
- **Code:** `server/src/int-api.js` (routes), `server/src/int-api-openapi.js` (the description). A test fails when a
  route is not documented or a documented operation does not exist (`server/test/public-api-openapi.test.js`).
- The older `/v1` REST API used by the apps and the command-line client is unchanged.

## Tokens and scopes

Every request carries `Authorization: Bearer <token>`. Use a **personal access token** (PAT):

- Create one in the app (**Settings → Sync → API tokens**) or with the library's own token:

  ```sh
  curl -X POST https://sync.example.org/api/v1/tokens \
    -H "Authorization: Bearer $LIBRARY_TOKEN" -H "Content-Type: application/json" \
    -d '{"label": "Weekly report script", "scopes": ["tasks:read", "projects:read"], "expires_in_days": 90}'
  ```

  The answer holds `token` (`tpat_…`) **once**. Store it in a secret store; Trellis keeps only its SHA-256.
- Tokens expire (1 to 3650 days, default 90). Settings and the server's admin page show each token's last use and can
  revoke it. A token can revoke itself: `DELETE /api/v1/tokens/{id}`.

| Scope | Allows |
| --- | --- |
| `tasks:read` | List, get and search tasks |
| `tasks:write` | Create, change, complete and delete tasks |
| `projects:read` | List, get and search projects (the app's projects and lists) |
| `projects:write` | Create, change and delete projects |
| `tags:read` | List tags |
| `comments:read` | List a task's comments |
| `comments:write` | Add and remove comments |
| `webhooks:manage` | Manage webhook subscriptions |

The library's own token has every scope and is the only one that manages tokens. Older API tokens from `/v1/api-tokens`
work too: `read` counts as all `:read` scopes and `write` as all `:write` scopes (not `webhooks:manage`). A token limited to
some projects sees and changes only those projects and their tasks. Capture-only tokens, shared-space member tokens and
device credentials are refused (403).

Every request works inside the token's own library. An id from another library answers 404, exactly like an id that
does not exist.

## Examples

```sh
API=https://sync.example.org/api/v1
AUTH="Authorization: Bearer $TRELLIS_PAT"

# who am I, which scopes
curl -H "$AUTH" $API/me

# open tasks tagged "work", 50 at a time
curl -H "$AUTH" "$API/tasks?tag=work&limit=50"
# next page: pass next_cursor back (or follow the Link header)
curl -H "$AUTH" "$API/tasks?tag=work&limit=50&cursor=WzE3NjQ..."

# create a task, safely retried with an idempotency key
curl -X POST $API/tasks -H "$AUTH" -H "Content-Type: application/json" \
  -H "Idempotency-Key: 6c1f0a52-report-2026-12-07" \
  -d '{"title": "Send the weekly report", "due": "2026-12-11", "tags": ["work"]}'

# change it only if nobody else did since you read it
ETAG=$(curl -sI -H "$AUTH" $API/tasks/$ID | awk 'tolower($1)=="etag:" {print $2}' | tr -d '\r')
curl -X PATCH $API/tasks/$ID -H "$AUTH" -H "Content-Type: application/json" -H "If-Match: $ETAG" -d '{"priority": 3}'

# complete, comment, search
curl -X POST $API/tasks/$ID/complete -H "$AUTH"
curl -X POST $API/tasks/$ID/comments -H "$AUTH" -H "Content-Type: application/json" -d '{"text": "Sent to the team"}'
curl -H "$AUTH" "$API/search?q=report"
```

## Conventions

- **JSON** in and out (`Content-Type: application/json`). Dates are ISO 8601; task dates (`due`, `start`, `planned`) are
  `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM` in the library's local time.
- **Lists** answer `{"data": [...], "next_cursor": "..." | null}` and a `Link: <...>; rel="next"` header. `limit` is 1 to
  200 (default 50). Cursors are opaque; a cursor that this API did not give out is a 400.
- **Versions:** single resources carry a strong `ETag`. Send it back as `If-Match` on `PATCH`, `DELETE`, `complete` and
  comment writes; a stale value answers 412 `version_conflict` and nothing changes. `If-None-Match` on a `GET` answers 304.
- **Idempotency:** `POST`, `PATCH` and `DELETE` take `Idempotency-Key` (1 to 255 visible characters). The first answer for
  that key and token is replayed for 24 hours (with `Idempotent-Replayed: true`); the same key with a different request is
  422 `idempotency_key_reused`; while the first request is still running, 409. Keys are kept in the server's memory, so a
  restart forgets them.
- **Errors** are RFC 9457 problem details, `Content-Type: application/problem+json`:

  ```json
  {"type": "/api/v1/problems/insufficient_scope", "title": "Forbidden", "status": 403,
   "detail": "this token needs the tasks:write scope", "code": "insufficient_scope", "required": "tasks:write"}
  ```

  `code` is stable; `detail` is for people and may change. Codes: `unauthorized`, `token_not_accepted`,
  `insufficient_scope`, `project_not_allowed`, `library_token_required`, `not_found`, `method_not_allowed`,
  `invalid_request`, `invalid_json`, `invalid_parameter`, `invalid_cursor`, `invalid_limit`, `validation_failed`,
  `unsupported_media_type`, `payload_too_large`, `version_conflict`, `invalid_idempotency_key`, `idempotency_key_reused`,
  `idempotency_in_progress`, `token_limit`, `webhook_limit`, `unsafe_url`, `rate_limited`, `storage_full`,
  `not_available`, `internal_error`.
- **Rate limits:** per token, `TRELLIS_SYNC_API_RATE_MAX` requests per window (default 600 a minute) on top of the
  server's general per-token limit. Answers carry `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`; over the
  limit you get 429 `rate_limited` with `Retry-After`. Failed sign-ins count against the address like everywhere else.
- **CORS** is off. The operator can allow browser apps from exact origins with `TRELLIS_SYNC_API_CORS_ORIGINS`
  (comma-separated; `*` is ignored).
- **Audit:** every write is recorded in the server's audit log (`api.write`: library, token id, method, route, status),
  never with the request body. Token creation and revocation are audited too. Tokens are never written to logs.

## Webhooks

Subscribe a URL to task events (`task.created`, `task.completed`, `task.updated`, `task.deleted`):

```sh
curl -X POST $API/webhooks -H "$AUTH" -H "Content-Type: application/json" \
  -d '{"url": "https://hooks.example.org/trellis", "events": ["task.created", "task.completed"]}'
```

The answer holds `secret` (`whsec_…`) once. Each delivery is a `POST` with:

- `X-Trellis-Event`, `X-Trellis-Delivery` (an id: ignore repeats), `X-Trellis-Timestamp` (Unix seconds)
- `X-Trellis-Signature: sha256=<hex HMAC-SHA256 of "<timestamp>.<raw body>" with the secret>`

Verify it like this (Node.js):

```js
const crypto = require("node:crypto");
function verify(secret, headers, rawBody) {
  const ts = headers["x-trellis-timestamp"], sig = String(headers["x-trellis-signature"] || "");
  if (!ts || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // replay window: 5 minutes
  const want = "sha256=" + crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  return sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}
```

- Answer 2xx within 10 seconds. Anything else is retried after 1, 5, 30, 120 and 720 minutes.
- After `TRELLIS_SYNC_HOOK_DISABLE_AFTER` deliveries in a row gave up (default 3), the subscription is turned off
  (`active: false`, `disabledReason: "repeated_failures"`). Turn it on again with `PATCH /api/v1/webhooks/{id}`
  `{"active": true}`.
- `GET /api/v1/webhooks/{id}/deliveries` shows recent attempts; `POST /api/v1/webhooks/{id}/test` sends a signed `ping`;
  `PATCH` with `{"rotate_secret": true}` gives a new secret.
- Addresses must be public: private, loopback and link-local addresses (and host names that resolve to them) are refused
  when you subscribe and again on every delivery, and redirects are never followed. The operator can allow a receiver on
  a private network with `TRELLIS_SYNC_HOOK_ALLOW_HOSTS`.

These are the same outgoing webhooks as Settings → Automation in the app (docs/automation.md).

## Versioning and deprecation policy

- The version is in the path. Within `v1`, changes are additive only: new endpoints, new optional parameters, new fields
  in answers, new problem codes, new webhook event types. Clients must ignore fields they do not know.
- Anything that would break a client (removing or renaming a field or endpoint, changing a type or a default, tightening
  validation that valid clients relied on) goes into `/api/v2`.
- When an endpoint or field is to go, it is marked `deprecated: true` in the OpenAPI document and its answers carry a
  `Deprecation` header (RFC 9745) and a `Sunset` header (RFC 8594) with the date. It keeps working for at least 6 months
  after the first release that marks it, and the CHANGELOG lists it.
- When `v2` arrives, `v1` stays available for at least 12 months.

## Third-party apps (OAuth 2.0): plan

Personal access tokens cover scripts and apps the library owner sets up. OAuth 2.0 client registration (authorization code
with PKCE, a consent screen naming the app and its scopes) is not built yet, because the sync server has no user accounts
to sign in to: a library is identified by its token. The plan:

1. A consent page served by the sync server, reached from the app (which holds the library token) rather than by a
   password sign-in.
2. Registered clients (name, redirect URLs, allowed scopes) managed from the admin page, with public clients required to
   use PKCE (S256) and exact redirect URL matching.
3. The authorization code exchanged for a PAT-like access token with the granted scopes and an expiry, plus a refresh
   token that rotates on use; both revocable from Settings like PATs.
4. The same scopes, problem details and audit entries as today.

Until then, give a third-party app a PAT with only the scopes it needs and a short expiry.
