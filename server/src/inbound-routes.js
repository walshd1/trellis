"use strict";
/**
 * The route register of the inbound gate (src/inbound.js; docs/SECURITY-MODEL.md "Inbound gate"). Every request the
 * sync server answers must match one entry here, or the gate refuses it before any handler runs (404 route_unknown /
 * 405 method_not_allowed). test/inbound-routes.test.js finds the routes in the source of every src/*.js file and fails
 * for one with no entry, and for an entry whose route no longer exists, so a builder who adds a route also declares
 * what it takes.
 *
 * Entry: [methods, path pattern, spec] (src/inbound.js compile): spec.q is the query allow-list ({key: schema}; "*" = any
 * key, generic checks only, with spec.why), spec.body the body (NONE, json(schema, {max}), raw({ct, max}), message(channel),
 * alt({json, multipart, text, form, other})). A body schema is exact (no unknown keys) unless it is PASS(why): a declared
 * passthrough for documents the route itself checks field by field (a whole library snapshot, a delta batch, a JSON-RPC
 * call, a sealed roster operation, an integration's settings), which still pass the generic checks (depth, prototype
 * keys, control characters, node / key / array caps).
 *
 * buildRoutes(config, {apiRoutes}) → the entries for this server's configuration (the status page's path, the public
 * API's own route table). MESSAGES: one schema per message type of the message channels (POST /v1/live, POST /v1/signal).
 */
const { S, PASS, NONE, json, raw, message, alt } = require("./inbound");
const CP = require("./connect-providers");

const ID = /^[A-Za-z0-9_-]{1,80}$/; // record ids (tasks, projects, areas, sections, pages)
const B64U = /^[A-Za-z0-9_-]+$/;
const PUB = /^[A-Za-z0-9+/]{40,400}={0,2}$/; // a base64 SPKI public key (src/spaces.js PUB_RE checks the exact form)
const NODE = /^[a-z0-9]{1,16}$/;
const DATE = S.str({ max: 64 });
const BOOLISH = S.str({ max: 5, re: /^(?:0|1|true|false|yes|no|)$/ });
const INT_Q = S.str({ max: 12, re: /^-?\d{0,11}$/ });
const TEXT_Q = S.str({ max: 2000 });
const PAGE_Q = { limit: INT_Q, offset: INT_Q };
const WS_Q = { workspace: S.str({ max: 120 }) };

// task fields the REST API takes (src/trellis.js TASK_FIELDS checks each value; here: the names, so an unknown key is refused)
const TASK_FIELDS = Object.keys(require("./trellis").TASK_FIELDS).concat(["description"]);
// server-managed keys of a task as the API returns it: a client may send a task back as it got it; src/trellis.js ignores them
const TASK_MANAGED = ["v", "id", "firedKeys", "calEvents", "remindMode", "nagMin", "relations", "comments", "buckets", "pos", "createdAt", "updatedAt", "completedAt", "archivedAt", "deletedAt", "cancelledAt", "activity", "version"];
const taskProps = () => Object.assign(Object.fromEntries(TASK_MANAGED.map(k => [k, S.ignored("server-managed; src/trellis.js cleanTaskFields ignores it")])),
  Object.fromEntries(TASK_FIELDS.map(k => [k, S.any("value checked by src/trellis.js TASK_FIELDS")])));
// project fields: the names from src/trellis.js PROJECT_FIELDS (which checks each value), plus the server-managed keys it ignores
const PROJECT_MANAGED = ["v", "id", "sections", "views", "viewId", "nextNum", "createdAt", "updatedAt", "deletedAt", "archivedAt", "inbox"];
const TASK_PATCH = S.obj(taskProps(), { maxKeys: 64 });
const PROJECT_FIELDS = S.obj(Object.assign(Object.fromEntries(PROJECT_MANAGED.map(k => [k, S.ignored("server-managed; src/trellis.js cleanProjectFields ignores it")])),
  Object.fromEntries(Object.keys(require("./trellis").PROJECT_FIELDS).map(k => [k, S.any("value checked by src/trellis.js PROJECT_FIELDS")]))), { maxKeys: 64 });
const AREA_FIELDS = S.obj({ name: S.str({ max: 500, nfc: true }), color: S.maybe(S.str({ max: 40 })), icon: S.maybe(S.str({ max: 80 })), order: S.num(), notes: S.str({ max: 100000 }), find: S.bool(), workspaceId: S.maybe(S.str({ max: 120 })) }, { maxKeys: 32 });
// src/areas-sections.js sectionFields: title (or name), notes; projectId on create
const SECTION_FIELDS = S.obj({ title: S.maybe(S.str({ max: 500, nfc: true })), name: S.maybe(S.str({ max: 500, nfc: true })), notes: S.maybe(S.str({ max: 100000 })), projectId: S.str({ max: 80 }), order: S.num(), collapsed: S.bool() }, { maxKeys: 32 });
const LABEL = S.str({ max: 200, nfc: true });

const J = (schema, max = "maxJsonBody", o = {}) => json(schema, Object.assign({ max }, o));
const P = (why, max = "maxJsonBody", { scalars, ...o } = {}) => json(PASS(why, scalars ? { scalars } : {}), Object.assign({ max }, o));
/** P with the top-level fields the handler reads as text, a number or a boolean (an object there is refused at the gate). */
const PS = (why, max, ...scalars) => P(why, max, { scalars });
const EMPTY = J(S.obj({}), 4096); // a POST that takes no fields (an empty body or {})

const DAV_METHODS = "GET HEAD PUT DELETE PROPFIND PROPPATCH REPORT MKCALENDAR MKCOL MOVE COPY LOCK UNLOCK";
/** Paths the web app's static files never take (each of these prefixes has its own entries above it). */
const NOT_STATIC = /^\/(?:v1|api|dav|mcp|broker|calendar|push|hooks|slack|omni|oauth|admin|account|billing|_cluster|p|\.well-known)(?:\/|$)/;

function buildRoutes(config = {}, { apiRoutes = [] } = {}) {
  const R = [];
  // authed: the entry is served by src/app.js v1() only (after authentication, the role gate and the scope check), so the
  // gate's refusal for it waits for those (src/inbound.js prepare) and keeps their 401 / 403 first, as before the gate
  let authed = false;
  const add = (m, p, spec = {}) => R.push([m, p, authed ? Object.assign({ authed: true }, spec) : spec]);

  /* ---------------- health, readiness, discovery ---------------- */
  add("GET", "/health"); add("GET", "/ready"); add("GET", "/v1/health");
  add("GET", "/.well-known/caldav");
  add("GET", "/.well-known/security.txt", { why: "where to report a vulnerability (RFC 9116; src/security-txt.js)" });
  add("GET", "/.well-known/trellis-server-key", { why: "the server's public identity key (src/server-key.js; docs/SECURITY-MODEL.md 5h)" });
  add("GET", "/v1", { why: "the /v1 root: authenticated, then 404" });

  /* ---------------- public routes (no bearer token; a path secret, an invite or a signature is the credential) ---------------- */
  add("POST", "/v1/email-in/:secret", { body: raw({ ct: ["*"], max: "maxAttachment" }), why: "mail services post MIME, JSON or form bodies: src/email-in.js reads them (multipart part cap, charset checks)" });
  add("POST", "/v1/join", { body: J(S.obj({ spaceId: S.id(ID, { max: 80 }), secret: S.id(B64U, { max: 200 }), preview: S.bool(), name: S.str({ max: 200, nfc: true }), node: S.str({ max: 40 }), proof: S.str({ max: 200 }), signPub: S.maybe(S.str({ max: 400 })), dhPub: S.maybe(S.str({ max: 400 })) }), 16 * 1024, { code: "invite_invalid_input" }) });
  // the connect endpoint (src/connect.js): the connection token and, when set, an HMAC over the exact bytes are checked first;
  // then the body is parsed with the gate's generic checks and checked against the operation's own schema (its manifest)
  add("GET", "/v1/connect/openapi.json", { why: "the connect endpoint's OpenAPI document (src/connect.js openapi)" });
  add("POST", "/v1/connect/:provider/:operation", { params: { provider: CP.PROVIDER_RE, operation: CP.OP_RE }, body: raw({ ct: ["application/json", "none"], max: 64 * 1024 }), why: "an HMAC may cover the exact bytes: src/connect.js verifies it, then parses them (inbound parseJson) and checks the operation's manifest schema before anything runs" });
  add("POST", "/v1/devices/pair-request", { body: J(S.obj({ pub: S.str({ max: 200 }), name: S.str({ max: 200, nfc: true }), platform: S.str({ max: 100 }), prev: S.maybe(S.str({ max: 200 })) }), 4096) });
  add("GET POST", "/v1/devices/pair-request/:pid", { params: { pid: /^[A-Za-z0-9_-]{22}$/ }, body: P("a pairing step {step, commit | nonce | …}: src/devices.js checks each field of each step", 4096) });
  add("GET POST", "/v1/abuse/challenge", { q: { kind: S.str({ max: 40 }) }, body: P("a proof-of-work answer, checked by src/edge-abuse.js", 4096) });
  add("GET", "/calendar/:file", { params: { file: /^[A-Za-z0-9_-]{16,200}\.ics$/ } });
  add("GET POST DELETE", "/mcp", { body: P("a JSON-RPC 2.0 call: src/mcp.js checks the envelope and each tool's arguments", "maxMcpBody", { ownParseError: true }), why: "the MCP endpoint with a named secret in the Authorization header (src/mcp.js)" });
  add("GET POST DELETE", "/mcp/:secret", { body: P("a JSON-RPC 2.0 call: src/mcp.js checks the envelope and each tool's arguments", "maxMcpBody", { ownParseError: true }) });
  add("POST", "/broker/:secret", { body: raw({ ct: ["application/json", "text/plain", "none"], max: "maxMcpBody" }), why: "OmniProject broker wire format, parsed by src/broker.js" });
  add("POST", "/push/action/:tok", { params: { tok: /^[A-Za-z0-9_-]{20,400}\.[A-Za-z0-9_-]{16,40}$/ }, q: { a: S.str({ max: 40 }), m: INT_Q }, body: raw({ ct: ["*"], max: 4096 }), why: "a notification action: the action token is the credential; the body (optional JSON {action, minutes}) is read by src/push-hooks.js" });
  add("POST", "/hooks/in/:secret", { body: raw({ ct: ["*"], max: "maxJsonBody" }), why: "incoming webhooks take JSON, form or text from any service: src/push-hooks.js parseInbound keeps known fields only" });
  add("POST", "/slack/in/:secret", { body: raw({ ct: ["application/x-www-form-urlencoded", "application/json", "none"], max: 64 * 1024 }), why: "the Slack signature covers the exact bytes: verified before parsing (src/push-hooks.js slackVerify)" });
  add("POST", "/omni/in/:secret", { body: raw({ ct: ["application/json", "none"], max: 1024 * 1024 }), why: "the OmniProject HMAC covers the exact bytes: verified before parsing (src/int-omniproject.js)" });
  add("GET", "/oauth/ws/begin", { q: { s: S.str({ max: 200 }), c: S.str({ max: 16 }) } });
  add("GET", "/oauth/ws/callback", { q: "*", why: "the provider's OAuth parameters (code, state, error, session_state …): generic checks; state and the binding cookie are checked by src/int-ws.js" });
  add("POST", "/hooks/ws/:provider/:secret", { params: { provider: /^(?:graph|google)$/ }, q: { validationToken: S.str({ max: 1024 }) }, body: raw({ ct: ["*"], max: 512 * 1024 }), why: "Microsoft Graph / Google push notifications, parsed by src/int-ws.js" });
  add("GET POST", "/p/:slug", { params: { slug: /^[^/]{1,200}$/ }, q: "*", body: raw({ ct: ["application/x-www-form-urlencoded"], max: 64 * 1024 }), why: "published pages: visitors' links may carry any query (generic checks); forms post urlencoded fields that src/publish.js reads field by field" });
  add("GET POST", "/p/:slug/report", { params: { slug: /^[A-Za-z0-9_-]{3,64}$/ }, body: raw({ ct: ["application/x-www-form-urlencoded", "application/json", "text/plain", "none"], max: 64 * 1024 }), why: "an abuse report on a published page (src/edge-reports.js)" });
  if (config.statusPath) {
    const sp = config.statusPath;
    add("GET", sp); add("GET", sp + ".json"); add("GET", sp + "/feed.atom");
  }

  /* ---------------- server administration (same origin; a session and CSRF token) ---------------- */
  add("GET", "/admin"); add("GET", "/admin/app.js"); add("GET", "/admin/app.css");
  add("GET", "/admin/oidc/start", { q: "*", why: "OIDC sign-in start (src/admin/single-sign-on.js oidcRoute)" });
  add("GET POST", "/admin/oidc/callback", { q: "*", body: raw({ ct: ["application/x-www-form-urlencoded", "none"], max: 64 * 1024 }), why: "the identity provider's redirect (code, state, error …): state, nonce and PKCE are checked by src/oidc.js" });
  add("GET", "/admin/oidc/jwks.json");
  add("POST", "/admin/oidc/backchannel-logout", { body: raw({ ct: ["application/x-www-form-urlencoded"], max: 64 * 1024 }), why: "a signed logout token (src/int-gov-oidc.js verifies it)" });
  const A = "/admin/api";
  const ADMIN_PASS = (why, ...scalars) => P(why, 16 * 1024, scalars.length ? { scalars } : {});
  add("GET", A + "/state");
  add("POST", A + "/bootstrap", { body: J(S.obj({ setupKey: S.str({ max: 512 }), name: S.str({ max: 64, nfc: true }), password: S.str({ max: 1024 }), bearer: S.bool() }), 16 * 1024) });
  add("POST", A + "/login", { body: J(S.obj({ name: S.str({ max: 256, nfc: true }), password: S.str({ max: 1024 }), bearer: S.bool() }), 16 * 1024) });
  add("POST", A + "/login/mfa", { body: J(S.obj({ code: S.str({ max: 32 }), recovery: S.str({ max: 64 }) }), 16 * 1024) });
  add("POST", A + "/login/passkey", { body: ADMIN_PASS("a WebAuthn assertion (src/webauthn.js checks it)") });
  add("POST", A + "/webauthn/auth/options", { body: ADMIN_PASS("WebAuthn options request") });
  add("POST", A + "/webauthn/register/:step", { params: { step: /^(?:options|verify)$/ }, body: ADMIN_PASS("WebAuthn registration (src/webauthn.js)", "code", "name") });
  add("GET", A + "/passkeys"); add("PATCH", A + "/passkeys/:id", { body: J(S.obj({ name: S.str({ max: 200, nfc: true }) }), 16 * 1024) });
  add("DELETE", A + "/passkeys/:id", { body: ADMIN_PASS("step-up fields (a current second factor: code or assertion)", "code") });
  add("POST", A + "/logout", { body: EMPTY });
  add("POST", A + "/totp/:step", { params: { step: /^(?:new|confirm)$/ }, body: J(S.obj({ code: S.str({ max: 32 }), password: S.str({ max: 1024 }), assertion: S.any("a passkey assertion for the step-up (src/admin/second-factor.js stepUp; src/webauthn.js checks it)") }), 16 * 1024) });
  add("POST", A + "/recovery-codes", { body: ADMIN_PASS("step-up fields (password or a second factor)", "code") });
  add("GET", A + "/sessions"); add("DELETE", A + "/sessions/:id", { body: EMPTY });
  add("GET POST", A + "/admins", { body: ADMIN_PASS("a new administrator (name, password; src/admin/operators.js checks each)", "name", "password") });
  add("DELETE", A + "/admins/:id", { body: EMPTY });
  add("POST", A + "/admins/:id/policy", { body: J(S.obj({ requirePhishingResistant: S.bool() }), 16 * 1024) });
  add("GET PUT POST", A + "/settings", { body: ADMIN_PASS("the server-wide sign-in policy", "requirePhishingResistant") });
  add("GET", A + "/audit", { q: { limit: INT_Q, action: S.str({ max: 80 }), actor: S.str({ max: 200 }), result: S.str({ max: 20 }), since: DATE, q: TEXT_Q } }); // src/audit-log.js read filters
  add("GET", A + "/audit/verify");
  add("GET", A + "/ha"); add("POST", A + "/ha/promote", { body: ADMIN_PASS("promotion confirmation", "confirm") });
  add("GET", A + "/features"); add("GET", A + "/devices"); add("GET", A + "/spaces");
  add("GET", A + "/accounts", { q: { limit: INT_Q } });
  add("GET", A + "/accounts/:id"); add("POST", A + "/accounts/:id/delete", { body: J(S.obj({ confirm: S.bool(), purge: S.bool(), reason: S.str({ max: 500 }) }), 16 * 1024) });
  add("POST", A + "/accounts/:id/delete/cancel", { body: EMPTY });
  add("GET", A + "/libraries"); add("GET", A + "/libraries/:id");
  add("POST", A + "/libraries/:id/setup-key", { body: J(S.obj({ confirm: S.bool() }), 16 * 1024) });
  add("DELETE", A + "/libraries/:id/tokens/:kind/:tid", { body: EMPTY });
  add("DELETE", A + "/libraries/:id/devices/:did", { q: { wipe: BOOLISH }, body: EMPTY });
  // package p-edge (src/edge.js): status incidents, abuse stats / bans / reports
  add("GET POST", A + "/status/incidents", { body: PS("an incident (src/edge-status.js checks each field)", 64 * 1024, "kind", "title", "impact", "status", "startsAt", "endsAt", "message") });
  add("PATCH DELETE", A + "/status/incidents/:id", { body: PS("incident changes (src/edge-status.js)", 64 * 1024, "title", "impact", "startsAt", "endsAt") });
  add("POST", A + "/status/incidents/:id/updates", { body: PS("an incident update (src/edge-status.js)", 64 * 1024, "status", "message") });
  add("GET", A + "/abuse/stats"); add("GET POST", A + "/abuse/bans", { body: PS("a ban (src/edge.js checks kind, value, reason, expiry)", 16 * 1024, "key", "minutes") });
  add("DELETE", A + "/abuse/bans/:id", { body: EMPTY });
  add("GET", A + "/abuse/reports", { q: { status: S.str({ max: 40 }) } });
  add("POST", A + "/abuse/reports/:id", { body: PS("a report decision (src/edge-reports.js)", 16 * 1024, "action") });
  // package p-billing (src/billing.js)
  add("GET", A + "/billing"); add("GET", A + "/billing/subscriptions", { q: { limit: INT_Q, status: S.str({ max: 40 }) } });
  add("POST", A + "/billing/:kind/:id/plan", { params: { kind: /^(?:accounts|orgs)$/ }, body: PS("a plan change (src/billing.js checks the plan id)", 16 * 1024, "plan") });

  /* ---------------- hosted accounts (src/accounts.js; same origin, session cookie + CSRF) ---------------- */
  const AC = "/account/api";
  const PUBACC = (schema, max = 8192) => J(schema, max);
  const PASSPHRASE = S.str({ max: 1024 });
  const EMAIL = S.str({ max: 320, nfc: true });
  add("GET", AC, { why: "the account API root (404 from src/accounts.js)" }); add("GET", AC + "/info");
  add("POST", AC + "/signup", { body: PS("sign-up fields (e-mail, passphrase, proof of work, invite): src/accounts.js checks each", 8192, "email", "passphrase") });
  add("POST", AC + "/verify", { body: PUBACC(S.obj({ token: S.str({ max: 512 }), passphrase: PASSPHRASE })) });
  add("POST", AC + "/signin", { body: PS("sign-in fields (e-mail, passphrase, second factor, bearer): src/accounts.js", 8192, "email", "passphrase") });
  add("POST", AC + "/signin/passkey/options", { body: P("WebAuthn options request", 8192) });
  add("POST", AC + "/signin/passkey", { body: P("a WebAuthn assertion (src/webauthn.js)", 16384) });
  add("POST", AC + "/reset-request", { body: PUBACC(S.obj({ email: EMAIL })) });
  add("POST", AC + "/reset", { body: PUBACC(S.obj({ token: S.str({ max: 512 }), passphrase: PASSPHRASE, signOutAll: S.bool() })) });
  add("POST", AC + "/signout", { body: EMPTY });
  add("GET", AC + "/me");
  add("POST", AC + "/passphrase", { body: PUBACC(S.obj({ current: PASSPHRASE, passphrase: PASSPHRASE })) });
  add("GET", AC + "/sessions"); add("DELETE", AC + "/sessions/:id", { body: EMPTY });
  add("POST", AC + "/passkeys/options", { body: PS("step-up fields and WebAuthn options", 8192, "passphrase") });
  add("POST", AC + "/passkeys", { body: PS("a WebAuthn registration (src/webauthn.js)", 16384, "name") });
  add("DELETE", AC + "/passkeys/:id", { body: EMPTY });
  add("GET POST", AC + "/devices", { body: PS("an account device (src/accounts.js deviceRoute)", 8192, "account", "id", "credential", "name", "platform") });
  add("DELETE", AC + "/devices/:id", { body: EMPTY });
  add("POST", AC + "/export", { body: PS("step-up fields", 8192, "passphrase") });
  add("POST", AC + "/delete", { body: PS("step-up fields", 8192, "passphrase") });
  add("POST", AC + "/delete/cancel", { body: EMPTY });
  add("GET POST", AC + "/orgs", { body: P("a new organisation (src/account-orgs.js)", 8192) });
  add("POST", AC + "/orgs/accept", { body: PS("an organisation invite (src/account-orgs.js)", 8192, "token") });
  add("GET PATCH DELETE", AC + "/orgs/:id", { body: PS("organisation changes (src/account-orgs.js)", 8192, "passphrase") });
  add("GET POST", AC + "/orgs/:id/invites", { body: PS("an organisation invite (src/account-orgs.js)", 8192, "email", "role") });
  add("DELETE", AC + "/orgs/:id/invites/:iid", { body: EMPTY });
  add("PATCH DELETE", AC + "/orgs/:id/members/:mid", { body: PS("a member change (src/account-orgs.js)", 8192, "role") });
  add("POST", AC + "/orgs/:id/transfer", { body: PS("a transfer (src/account-orgs.js)", 8192, "passphrase", "to") });
  add("GET POST", AC + "/orgs/:id/spaces", { body: PS("an organisation space (src/account-orgs.js)", 8192, "spaceId") });
  add("DELETE", AC + "/orgs/:id/spaces/:sid", { body: EMPTY });
  add("GET", AC + "/billing"); add("POST", AC + "/billing/:op", { params: { op: /^(?:checkout|portal|cancel|resume)$/ }, body: PS("a billing request (src/billing.js appRoute)", 8192, "org", "plan", "interval") });
  add("POST", "/billing/stripe/webhook", { body: raw({ ct: ["application/json"], max: 1024 * 1024 }), why: "the Stripe-Signature HMAC covers the exact bytes: verified before parsing (src/billing-stripe.js)" });

  /* ---------------- the public API (src/int-api.js; its own route table) ---------------- */
  add("GET", "/api", { why: "answered 404 by src/int-api.js" });
  for (const r of apiRoutes) {
    const p = "/api/v1" + (r.path === "/" ? "" : r.path.replace(/\{(\w+)\}/g, ":$1"));
    add(r.method, p, { params: { id: ID, commentId: ID }, q: "*", body: r.method === "GET" ? NONE : P("a public API body: src/int-api.js checks each field (problem+json answers)", "maxJsonBody", { ownParseError: true }), why: "public API " + r.op + " (query: list filters and cursors, generic checks)" });
  }

  /* ---------------- replication and cluster peers ---------------- */
  add("GET", "/v1/replica/:what", { params: { what: /^(?:status|changes|manifest|file)$/ }, q: { since: INT_Q, instance: S.str({ max: 200 }), wait: INT_Q, path: S.str({ max: 1024 }), cursor: S.str({ max: 200 }), ns: S.str({ re: /^[a-f0-9]{64}$/ }) } });
  add("GET POST", "/_cluster/**", { q: "*", rest: /^[A-Za-z0-9_.:-]{1,200}$/, body: raw({ ct: ["*"], max: 64 * 1024 * 1024 }), why: "the cluster's internal API: answered only with the node token (src/cluster/node.js preRoute), each route checks its own fields" });

  /* ---------------- CalDAV ---------------- */
  add(DAV_METHODS, "/dav/**", { q: "*", body: raw({ ct: ["*"], max: "maxJsonBody" }), why: "CalDAV / WebDAV: XML and iCalendar bodies parsed by src/caldav.js; clients add their own query" });

  /* ---------------- /v1 (bearer token; authenticated before the body is read) ---------------- */
  const V = "/v1";
  authed = true;
  add("GET PUT", V + "/data", { q: { delta: S.str({ max: 200 }), vector: S.str({ max: 8192 }), dk: S.str({ max: 200 }) }, body: P("a whole library snapshot (plain or sealed): src/service.js and src/merge.js check it", "maxBody", { limits: { maxDepth: 256 } }) });
  add("POST", V + "/delta", { code: "invalid_delta", body: P("a delta batch (src/delta.js checks the envelope and each entry; its own depth cap answers too_deep)", "deltaMaxBody", { limits: { maxDepth: 256 } }) });
  add("GET", V + "/live", { q: { tab: S.str({ max: 16 }) } });
  add("POST", V + "/live", { body: message("live") });
  add("GET", V + "/signal", { q: { rooms: S.str({ max: 400 }), after: INT_Q, wait: INT_Q }, code: "signal_bad" });
  add("POST", V + "/signal", { body: message("signal"), code: "signal_bad" });
  add("GET", V + "/events", { q: { device: S.str({ max: 200 }) } });
  // src/event-stream.js presencePost: {device?, deviceName, on, taskId, since}
  add("GET POST", V + "/presence", { body: J(S.obj({ device: S.str({ max: 200 }), deviceName: S.maybe(S.str({ max: 200 })), on: S.bool(), taskId: S.maybe(S.str({ max: 200 })), since: S.maybe(S.oneOf(S.num(), S.str({ max: 40 }))) })) });
  add("PUT", V + "/attachments/blobs/:hash", { params: { hash: /^[0-9a-f]{64}$/ }, body: raw({ ct: ["*"], max: "maxAttachment" }), why: "a content-addressed file (src/blob-store.js checks the hash)" });
  // tasks
  const TASKS_Q = Object.assign({ query: TEXT_Q, status: S.str({ max: 40 }), all: BOOLISH, deleted: BOOLISH, projectId: S.str({ max: 80 }), isFocusedToday: BOOLISH }, PAGE_Q, WS_Q);
  add("GET", V + "/tasks", { q: TASKS_Q });
  add("POST", V + "/tasks", { body: J(S.obj({ title: S.str({ max: 2000 }), input: S.str({ max: 100000 }), props: S.obj(taskProps(), { maxKeys: 64 }) })) });
  add("GET", V + "/tasks/:id", { params: { id: ID }, q: { deleted: BOOLISH } });
  add("PATCH", V + "/tasks/:id", { params: { id: ID }, body: J(TASK_PATCH) });
  add("DELETE", V + "/tasks/:id", { params: { id: ID }, q: { purge: BOOLISH }, body: EMPTY });
  add("POST", V + "/tasks/:id/:act", { params: { id: ID, act: /^(?:complete|archive|restore)$/ }, body: EMPTY });
  add("POST", V + "/tasks/:id/reopen", { params: { id: ID }, body: J(S.obj({ status: S.str({ max: 40 }) })) });
  add("POST", V + "/tasks/:id/comments", { params: { id: ID }, body: J(S.obj({ text: S.str({ max: 20000 }), restore: S.any("a removed comment to put back, checked by src/trellis.js addComment") })) });
  add("DELETE", V + "/tasks/:id/comments/:cid", { params: { id: ID, cid: ID }, body: EMPTY });
  add("GET POST", V + "/contexts", { body: J(S.obj({ name: S.str({ max: 200, nfc: true }), read: S.str({ max: 2000 }), write: S.str({ max: 2000 }), filter: S.str({ max: 2000 }) })) });
  add("DELETE", V + "/contexts/:name", { params: { name: /^[^/]{1,200}$/ }, body: EMPTY });
  add("POST", V + "/import", { body: J(S.obj({ format: S.enumOf("taskwarrior"), text: S.str({ max: 50 * 1024 * 1024 }) }, { req: ["format", "text"] }), "maxBody") });
  add("GET PUT", V + "/webdav", { body: J(S.obj({ url: S.maybe(S.str({ max: 2048 })) })) });
  add("POST", V + "/webdav/request", { body: J(S.obj({ method: S.str({ max: 16, re: /^[A-Za-z]{1,16}$/ }), url: S.str({ max: 2048 }), headers: S.obj({}, { extra: S.str({ max: 4096 }), maxKeys: 32 }), body: S.maybe(S.str({ max: 50 * 1024 * 1024 })) }), "maxBody") });
  // projects, areas, sections, people, search, pages
  add("GET", V + "/projects", { q: Object.assign({ deleted: BOOLISH, query: TEXT_Q }, PAGE_Q, WS_Q) });
  add("POST", V + "/projects", { body: J(PROJECT_FIELDS) });
  add("GET", V + "/projects/:id", { params: { id: ID }, q: { deleted: BOOLISH } });
  add("PATCH", V + "/projects/:id", { params: { id: ID }, body: J(PROJECT_FIELDS) });
  add("DELETE", V + "/projects/:id", { params: { id: ID }, body: EMPTY });
  add("GET POST", V + "/areas", { q: { deleted: BOOLISH }, body: J(AREA_FIELDS) });
  add("GET PATCH DELETE", V + "/areas/:id", { params: { id: ID }, body: J(AREA_FIELDS) });
  add("GET POST", V + "/sections", { q: { deleted: BOOLISH, projectId: S.str({ max: 80 }) }, body: J(SECTION_FIELDS) });
  add("GET PATCH DELETE", V + "/sections/:id", { params: { id: ID }, body: J(SECTION_FIELDS) });
  add("GET", V + "/people", { q: { deleted: BOOLISH } });
  add("GET", V + "/search", { q: Object.assign({ query: TEXT_Q, q: TEXT_Q, taskLimit: INT_Q, taskOffset: INT_Q, projectLimit: INT_Q, projectOffset: INT_Q }, PAGE_Q) });
  add("GET", V + "/pages", { q: Object.assign({ query: TEXT_Q, deleted: BOOLISH, body: BOOLISH }, PAGE_Q, WS_Q) });
  add("GET", V + "/pages/:id", { params: { id: /^[^/]{1,200}$/ }, q: { deleted: BOOLISH } });
  // capture (JSON, a multipart form with a recording, or plain text)
  const CAPTURE = S.obj({ text: S.str({ max: 100000 }), transcription: S.str({ max: 100000 }), title: S.str({ max: 2000 }), captureId: S.maybe(S.oneOf(S.str({ max: 200 }), S.int())), recordedAt: S.any("a date, checked by src/service.js capture"), source: S.str({ max: 200 }), url: S.str({ max: 4096 }), audio: S.any("a multipart part name") }, { maxKeys: 64, extra: "drop" }); // watches, Shortcuts and automations add their own fields: dropped, never passed on
  add("POST", V + "/capture", { body: alt({ json: J(CAPTURE), multipart: raw({ ct: ["multipart/form-data"], max: "maxAttachment" }), text: raw({ ct: ["text/plain"], max: "maxJsonBody" }), other: raw({ ct: ["none"], max: "maxJsonBody" }) }), schema: CAPTURE, why: "multipart fields are checked against the same schema (src/handlers/capture.js readCapture)" });
  // tokens and secret addresses
  add("GET POST", V + "/api-tokens", { body: J(S.obj({ label: LABEL, scopes: S.arr(S.str({ max: 40 }), { max: 20 }), projects: S.arr(S.str({ max: 80 }), { max: 100 }), expiresAt: S.maybe(S.str({ max: 64 })), expiresInDays: S.maybe(S.num({ min: -1e9, max: 1e9 })) })) });
  add("DELETE", V + "/api-tokens/:id", { body: EMPTY });
  add("GET POST", V + "/capture-tokens", { body: J(S.obj({ label: S.maybe(LABEL) })) });
  add("DELETE", V + "/capture-tokens/:id", { body: EMPTY });
  add("GET PUT DELETE", V + "/recovery", { body: J(S.obj({ token: S.str({ max: 200 }) }), 4096) });
  add("GET POST", V + "/mcp-keys", { body: J(S.obj({ name: S.maybe(LABEL), label: S.maybe(LABEL), scopes: S.arr(S.str({ max: 40 }), { max: 20 }), projects: S.arr(S.str({ max: 80 }), { max: 100 }), expiresAt: S.maybe(S.str({ max: 64 })), expiresInDays: S.maybe(S.num({ min: -1e9, max: 1e9 })), pathForm: S.maybe(S.bool()) })) });
  add("DELETE", V + "/mcp-keys/:id", { body: EMPTY });
  add("GET POST DELETE", V + "/:secretUrl", { params: { secretUrl: /^(?:calendar-feed|mcp-url|broker-url|email-in)$/ }, body: EMPTY });
  add("GET", V + "/access"); // what opens the library from outside, and how much it read (src/handlers/access.js)
  add("POST", V + "/access/cut-off", { body: J(S.obj({ devices: S.bool() }), 4096) });
  add("POST", V + "/access/outgoing", { body: EMPTY });
  add("POST", V + "/access/decoys", { body: J(S.obj({ label: S.str({ max: 100 }) }, { req: ["label"] }), 4096) });
  add("POST", V + "/access/decoys/release", { body: EMPTY });
  add("POST", V + "/access/:kind/:id", { params: { kind: /^[a-z]{2,20}$/, id: ID }, body: J(S.obj({ action: S.enumOf("pause", "resume", "revoke") }, { req: ["action"] }), 4096) });
  // devices and the setup key (src/devices.js)
  add("GET POST", V + "/setup-key", { body: EMPTY });
  add("GET POST", V + "/devices", { body: J(S.obj({ id: S.str({ max: 64 }), credential: S.str({ max: 200 }), name: S.str({ max: 200, nfc: true }), platform: S.str({ max: 100 }), proofKey: S.maybe(S.str({ max: 200 })) }), 4096) });
  add("GET", V + "/devices/activity", { q: { since: DATE } });
  add("GET PATCH PUT", V + "/devices/settings", { body: J(S.obj({ wipe: S.bool() }), 4096) });
  add("POST", V + "/devices/pair/claim", { body: J(S.obj({ code: S.str({ max: 32 }), pub: S.str({ max: 200 }) }), 4096) });
  add("GET POST DELETE", V + "/devices/pair/:pid", { params: { pid: /^[A-Za-z0-9_-]{22}$/ }, body: P("a pairing step (src/devices.js pairRoute checks each)", 4096) });
  add("DELETE", V + "/devices/untied", { body: EMPTY }); // tokens tied to no device (src/untied-tokens.js)
  add("DELETE", V + "/devices/untied/:tid", { params: { tid: ID }, body: EMPTY });
  add("POST", V + "/devices/untied/:tid/keep", { params: { tid: ID }, body: EMPTY });
  add("PATCH DELETE", V + "/devices/:id", { q: { untied: BOOLISH }, body: J(S.obj({ name: S.str({ max: 200, nfc: true }) }), 4096) });
  add("PUT", V + "/devices/:id/proof-key", { body: J(S.obj({ proofKey: S.str({ max: 200 }) }, { req: ["proofKey"] }), 4096), why: "a device binds its credential to its device key (src/devices.js; docs/SECURITY-MODEL.md 5h)" });
  add("PUT", V + "/devices/:id/credential", { body: J(S.obj({ credential: S.str({ max: 200 }), others: S.enumOf("remove", "keep") }), 4096) });
  // speech models, link previews, Unsplash, conversion, calendar fetch
  add("GET", V + "/models/:file", { params: { file: /^[^/]{1,200}$/ } });
  add("GET", V + "/link-preview", { q: { url: S.str({ max: 4096 }) } });
  add("GET", V + "/unsplash"); add("GET", V + "/unsplash/search", { q: { query: TEXT_Q, q: TEXT_Q, page: INT_Q } });
  add("POST", V + "/unsplash/download", { body: J(S.obj({ url: S.str({ max: 4096 }) })) });
  add("GET POST", V + "/convert", { q: { to: S.str({ max: 16, re: /^[a-z0-9]{1,16}$/ }) }, body: raw({ ct: ["*"], max: "convertMaxBytes" }), why: "a document to convert (src/convert.js checks its type)" });
  add("GET", V + "/fetch-ics", { q: { url: S.str({ max: 4096 }) } });
  // publishing (src/publish.js)
  add("GET POST", V + "/publish", { body: P("a published item: kind, title, ref, alias, expiry and its document, which src/publish.js cleanDoc rebuilds field by field", "maxJsonBody") });
  add("GET PUT DELETE", V + "/publish/:id", { body: P("published item changes (src/publish.js cleanDoc)", "maxJsonBody") });
  add("POST", V + "/publish/:id/rotate", { body: EMPTY });
  add("GET DELETE", V + "/publish/:id/submissions", { q: { ids: S.str({ max: 64 * 1024 }) }, body: EMPTY });
  add("GET POST", V + "/publish/:id/talk", { body: J(S.obj({ op: S.enumOf("hide", "show", "delete"), ids: S.arr(S.str({ max: 200 }), { max: 1000 }) }), 64 * 1024) });
  // attachments
  add("POST DELETE", V + "/attachments/orphans", { body: EMPTY });
  add("GET PUT DELETE", V + "/attachments/**", { rest: /^[^\u0000-\u001f\u007f/\\]{1,200}$/, body: raw({ ct: ["*"], max: "maxAttachment" }), why: "attachment files (src/handlers/attachments.js attachmentPath allows [A-Za-z0-9._-] names, at most 8 deep)" });
  // integrations (each area's settings are rebuilt field by field by its module: declared passthrough)
  const INT = why => P(why, "maxJsonBody");
  add("GET PATCH PUT", V + "/integrations", { body: INT("integration settings: src/integrations.js applyPatch keeps known fields only") });
  add("POST", V + "/integrations/email/:act", { params: { act: /^(?:test|digest|verify)$/ }, body: EMPTY });
  add("POST", V + "/integrations/email/confirm", { body: J(S.obj({ token: S.str({ max: 60, re: /^tmv_[A-Za-z0-9_-]{43}$/ }) }, { req: ["token"] }), 4096) });
  add("POST", V + "/integrations/sources/worklog", { body: INT("a work log entry (src/integrations.js worklog)") });
  add("POST", V + "/integrations/sources/sync", { body: J(S.obj({ ids: S.maybe(S.arr(S.str({ max: 200 }), { max: 500 })) })) });
  add("POST", V + "/integrations/prs", { body: INT("pull request sources (src/prsync.js list checks each)") });
  add("GET PATCH PUT", V + "/integrations/govuk-notify", { body: INT("GOV.UK Notify settings (src/int-gov-notify.js applyPatch)") });
  add("POST", V + "/integrations/govuk-notify/test", { body: INT("a test message request") });
  add("GET PUT DELETE", V + "/integrations/imap", { body: INT("IMAP settings (src/imap-watch.js configure checks host, port, folder)") });
  add("POST", V + "/integrations/imap/check", { body: EMPTY });
  add("GET PATCH PUT", V + "/integrations/omniproject", { body: INT("OmniProject settings (src/int-omniproject.js)") });
  add("POST PUT DELETE", V + "/integrations/omniproject/connect", { body: INT("an OmniProject connection (src/int-omniproject.js connect)") });
  add("GET", V + "/integrations/omniproject/catalogue");
  add("POST", V + "/integrations/omniproject/notify/test", { body: EMPTY });
  add("POST", V + "/integrations/omniproject/sync", { body: EMPTY });
  add("POST DELETE", V + "/integrations/omniproject/webhook", { body: INT("webhook settings") });
  add("GET", V + "/push"); add("POST", V + "/push/subscriptions", { body: INT("a Web Push subscription: src/push-hooks.js cleanSub rebuilds it") });
  add("DELETE", V + "/push/subscriptions", { body: J(S.obj({ endpoint: S.str({ max: 4096 }) })) });
  add("DELETE", V + "/push/subscriptions/:id", { body: EMPTY });
  add("POST", V + "/push/test", { body: EMPTY });
  add("GET PATCH PUT", V + "/hooks", { body: INT("outgoing webhooks: src/push-hooks.js patchHooks keeps known fields only") });
  add("POST", V + "/hooks/test", { body: J(S.obj({ id: S.str({ max: 200 }) })) });
  add("GET PUT PATCH DELETE", V + "/hooks/before", { body: INT("the before-write hook (src/push-hooks.js patchBefore)") });
  add("POST", V + "/hooks/incoming", { body: J(S.obj({ label: S.maybe(LABEL) })) });
  add("DELETE", V + "/hooks/incoming/:id", { body: EMPTY });
  add("POST", V + "/hooks/slack/:act", { params: { act: /^(?:test|send)$/ }, body: INT("a Slack message (src/push-hooks.js slackSend)") });
  add("GET POST DELETE", V + "/hooks/slack/capture", { body: EMPTY });
  add("POST", V + "/hooks/flush", { body: EMPTY });
  add("POST", V + "/plugins/fetch", { body: J(S.obj({ url: S.str({ max: 4096 }) })) });
  add("GET PATCH", V + "/workspace", { body: INT("workspace settings (src/int-ws.js patch)") });
  add("POST", V + "/workspace/notify/test", { body: J(S.obj({ channel: S.str({ max: 40 }) })) });
  add("DELETE", V + "/workspace/:provider", { params: { provider: /^(?:microsoft|google)$/ }, body: EMPTY });
  add("POST", V + "/workspace/:provider/:act", { params: { provider: /^(?:microsoft|google)$/, act: /^(?:connect|link|subscriptions|watch)$/ }, body: INT("a connection request (src/int-ws.js)") });
  add("POST", V + "/workspace/microsoft/calendar/sync", { body: EMPTY });
  add("GET", V + "/workspace/google/gmail/labels");
  add("POST", V + "/workspace/google/gmail/import", { body: EMPTY });
  add("GET", V + "/oauth/google"); add("POST", V + "/oauth/google/token", { body: raw({ ct: ["application/x-www-form-urlencoded", "application/json", "none"], max: "maxJsonBody" }), why: "an OAuth token request, form or JSON as Google's own endpoint takes it: src/oauth-google.js keeps the known grant fields only" });
  add("GET", V + "/nextcloud");
  add("POST", V + "/nextcloud/login", { body: INT("a Nextcloud login flow start (src/int-nextcloud.js)") });
  add("POST", V + "/nextcloud/login/poll", { body: INT("a Nextcloud login poll (src/int-nextcloud.js)") });
  add("POST", V + "/nextcloud/sync", { body: J(S.obj({ ids: S.maybe(S.arr(S.str({ max: 200 }), { max: 500 })) })) });
  add("POST", V + "/nextcloud/accounts", { body: INT("a CalDAV account (src/int-nextcloud.js addCaldav)") });
  add("PATCH DELETE", V + "/nextcloud/accounts/:id", { body: INT("account changes (src/int-nextcloud.js patchAccount)") });
  add("POST", V + "/nextcloud/accounts/:id/:act", { params: { act: /^(?:discover|deck|backup)$/ }, body: EMPTY });
  add("GET", V + "/nextcloud/accounts/:id/files", { q: { path: S.str({ max: 2048 }) } });
  add("POST", V + "/nextcloud/accounts/:id/files/link", { body: INT("a file link (src/int-nextcloud.js linkFile)") });
  add("GET", V + "/nextcloud/accounts/:id/files/content", { q: { path: S.str({ max: 2048 }) } });
  add("GET PATCH PUT", V + "/chat-notify", { body: INT("chat notices settings (src/int-chat-notify.js applyPatch)") });
  add("POST", V + "/chat-notify/:act", { params: { act: /^(?:test|digest)$/ }, body: J(S.obj({ channel: S.str({ max: 40 }) })) });
  add("GET", V + "/suites");
  // shared spaces (src/spaces.js, space-e2e.js, space-collab.js, space-share.js)
  const SPID = { id: /^[A-Za-z0-9_-]{22}$/ }; // src/spaces.js ID_RE
  // the connect endpoint's management (src/connect.js manage; the library token only)
  const CONN_ID = { id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/ };
  add("GET PUT", V + "/connectors", { body: J(S.obj({ enabled: S.bool() }, { req: ["enabled"] }), 1024) });
  add("GET POST", V + "/connectors/connections", { body: J(S.obj({ provider: S.id(CP.PROVIDER_RE, { max: 32 }), label: LABEL, projects: S.arr(S.id(ID, { max: 80 }), { max: 20 }), expiresAt: S.str({ max: 40 }), expiresInDays: S.int({ min: 1, max: 365 }), signing: S.bool(),
    custom: S.any("a custom provider's definition: JSON data only, checked by src/connect-providers.js checkOperations (no templates or expressions)") }, { req: ["provider", "label"] }), 64 * 1024) });
  add("DELETE", V + "/connectors/connections/:id", { params: CONN_ID, body: EMPTY });
  add("POST", V + "/connectors/connections/:id/rotate", { params: CONN_ID, body: J(S.obj({ signing: S.bool() }), 1024) });
  add("GET POST", V + "/spaces", { body: J(S.obj({ name: S.str({ max: 200, nfc: true }), node: S.str({ max: 40 }), memberName: S.str({ max: 200, nfc: true }), e2e: S.bool(), signPub: S.maybe(S.str({ max: 400 })), dhPub: S.maybe(S.str({ max: 400 })), genesis: S.any("an e2e space's signed genesis operation (src/space-e2e.js)"), keyWrap: S.any("the owner's key wrap (src/space-e2e.js)") }), 16 * 1024) });
  add("POST", V + "/spaces/:id/link", { params: SPID, body: J(S.obj({ memberToken: S.str({ max: 200 }) }), 16 * 1024) });
  add("GET PATCH DELETE", V + "/spaces/:id", { params: SPID, body: J(S.obj({ name: S.str({ max: 200, nfc: true }), settingsAllow: S.any("checked by src/spaces.js patch") }), 16 * 1024) });
  add("GET POST", V + "/spaces/:id/invites", { params: SPID, body: J(S.obj({ role: S.str({ max: 20 }), mode: S.str({ max: 20 }), expiresIn: S.maybe(S.num({ min: 0, max: 1e12 })), maxUses: S.maybe(S.int({ min: 0, max: 1e6 })), keyWrap: S.any("an e2e link invite's key wrap (src/space-e2e.js)"), share: S.any("a page share (src/space-share.js)"), label: S.maybe(LABEL) }), 16 * 1024) });
  add("DELETE", V + "/spaces/:id/invites/:iid", { params: SPID, body: EMPTY });
  add("POST DELETE", V + "/spaces/:id/members/:mid", { params: SPID, body: J(S.obj({ approve: S.bool(), role: S.str({ max: 20 }) }), 16 * 1024) });
  add("POST", V + "/spaces/:id/transfer", { params: SPID, body: J(S.obj({ to: S.str({ max: 80 }) }), 16 * 1024) });
  add("GET", V + "/spaces/:id/audit", { params: SPID });
  add("GET POST", V + "/spaces/:id/comments", { params: SPID, q: { after: INT_Q, since: INT_Q, limit: INT_Q }, body: P("a comment operation: plain {coll, id, op, comment} (src/spaces.js comments) or a sealed one (src/space-e2e.js commentShape)", 64 * 1024) });
  add("GET POST", V + "/spaces/:id/roster", { params: SPID, body: P("signed roster operations (src/space-e2e.js checks each signature and rule)", 256 * 1024) });
  add("GET", V + "/spaces/:id/keys/mine", { params: SPID });
  add("GET POST", V + "/spaces/:id/chat", { params: SPID, q: { since: INT_Q, after: INT_Q, limit: INT_Q, before: INT_Q }, body: P("a chat operation (src/space-collab.js checks it; e2e: boxShape)", 64 * 1024) });
  add("POST", V + "/spaces/:id/notify", { params: SPID, body: P("a mention notice (src/space-collab.js notify)", 64 * 1024) });
  add("GET", V + "/spaces/:id/inbox", { params: SPID, q: { since: INT_Q, after: INT_Q, limit: INT_Q } });
  add("GET POST DELETE", V + "/spaces/:id/push", { params: SPID, body: P("a member's push subscription (src/push-hooks.js cleanSub)", 64 * 1024) });
  add("GET", V + "/spaces/:id/shared", { params: SPID });
  add("GET PUT", V + "/spaces/:id/shared/:pid", { params: Object.assign({ pid: /^[A-Za-z0-9_.:-]{1,80}$/ }, SPID), body: P("a shared page's new content (src/space-share.js writeShared checks it)", "maxJsonBody") });
  add("GET POST", V + "/spaces/:id/shares", { params: SPID, body: J(S.obj({ page: S.str({ max: 80 }), member: S.str({ max: 80 }), level: S.maybe(S.str({ max: 20 })) }), 16 * 1024) });
  add("GET POST", V + "/spaces/:id/project-roles", { params: SPID, body: J(S.obj({ project: S.str({ max: 80 }), member: S.str({ max: 80 }), role: S.maybe(S.str({ max: 20 })), restricted: S.bool() }), 16 * 1024) });
  // WS4 (G9-G11): project guests, converting a space to end-to-end encryption, a member device's keys, re-joining
  add("GET POST", V + "/spaces/:id/project-shares", { params: SPID, body: J(S.obj({ project: S.str({ max: 80 }), member: S.str({ max: 80 }), level: S.maybe(S.str({ max: 20 })) }), 16 * 1024) });
  add("GET", V + "/spaces/:id/guest-projects", { params: SPID });
  add("GET", V + "/spaces/:id/guest-projects/:pid", { params: Object.assign({ pid: /^[A-Za-z0-9_.:-]{1,80}$/ }, SPID) });
  add("POST", V + "/spaces/:id/guest-projects/:pid/intake", { params: Object.assign({ pid: /^[A-Za-z0-9_.:-]{1,80}$/ }, SPID), body: J(S.obj({ title: S.str({ max: 2000 }), notes: S.str({ max: 20000 }) }), 64 * 1024) });
  add("POST", V + "/spaces/:id/convert", { params: SPID, body: J(S.obj({ signPub: S.str({ max: 400 }), dhPub: S.str({ max: 400 }), preview: S.bool() }), 16 * 1024) });
  add("POST", V + "/spaces/:id/keys", { params: SPID, body: J(S.obj({ signPub: S.str({ max: 400 }), dhPub: S.str({ max: 400 }) }, { req: ["signPub", "dhPub"] }), 16 * 1024) });
  add("POST", V + "/spaces/:id/rejoin", { params: SPID, body: J(S.obj({ name: S.str({ max: 200, nfc: true }), node: S.str({ max: 40 }), signPub: S.str({ max: 400 }), dhPub: S.str({ max: 400 }), memberToken: S.str({ max: 200 }) }, { req: ["node"] }), 16 * 1024) });

  authed = false;
  /* ---------------- the web app's static files (last: everything not under an API prefix) ---------------- */
  add("GET", "/**", { q: "*", exclude: NOT_STATIC, why: "the web app's files (src/webapp.js resolves inside its folder); cache-busting queries take generic checks" });
  return R;
}

/* ------------------------------------------------------------- message channels ------------------------------------------------------------- */
const TAB = S.str({ max: 16 });
const REC = S.obj({ coll: S.str({ max: 20 }), id: S.str({ max: 80 }) });
const POS = S.maybe(S.obj({ b: S.str({ max: 40 }), n: S.int({ min: 0, max: 9999 }), i: S.int({ min: 0, max: 99999 }), o: S.int({ min: 0, max: 1000000 }), pre: S.str({ max: 64 }) }));
const SESSION = { rec: REC, field: S.str({ max: 20 }), seg: S.int({ min: 0, max: 999 }), block: S.str({ max: 40 }), base: S.str({ max: 64 }) };
/** One schema per message type (the `kind` of POST /v1/live, src/live.js; the one shape of POST /v1/signal, src/signal.js). */
const MESSAGES = {
  live: {
    by: "kind", code: "live_bad_message",
    types: {
      presence: S.obj({ kind: S.str(), tab: TAB, view: S.maybe(S.str({ max: 200 })), rec: S.maybe(REC), on: S.bool() }),
      cursor: S.obj({ kind: S.str(), tab: TAB, rec: REC, field: S.str({ max: 20 }), seg: S.int({ min: 0, max: 999 }), a: POS, h: POS, canvas: S.obj({ x: S.num(), y: S.num() }), sel: S.arr(S.str({ max: 80 }), { max: 200 }), out: S.bool() }, { req: ["kind", "rec"] }),
      op: S.obj(Object.assign({ kind: S.str(), tab: TAB, q: S.int({ min: 0, max: 1e9 }), ops: S.arr(S.any("live-text ops: vendor/live-text.js validOps rebuilds them"), { min: 1, max: 200 }) }, SESSION), { req: ["kind", "rec", "block", "base", "ops"] }),
      sync: S.obj(Object.assign({ kind: S.str(), tab: TAB, want: S.bool(), to: S.str({ max: 40 }), toTab: S.maybe(TAB), nonce: S.str({ max: 16 }), part: S.int({ min: 0, max: 63 }), parts: S.int({ min: 1, max: 64 }), state: S.str({ max: 3600 }) }, SESSION), { req: ["kind", "rec", "block", "base"] }),
      changed: S.obj({ kind: S.str(), tab: TAB }),
      sealed: S.obj({ kind: S.str(), tab: TAB, w: S.bool(), epoch: S.int({ min: 1, max: 1e9 }), kid: S.str({ max: 26 }), ctr: S.int({ min: 1 }), iv: S.str({ max: 16 }), data: S.str({ min: 1, max: 3600 }), sig: S.str({ max: 120 }), to: S.str({ max: 40 }), toTab: S.maybe(TAB) }, { req: ["kind", "epoch", "kid", "ctr", "iv", "data"] }),
    },
  },
  signal: { code: "signal_bad", schema: S.obj({ room: S.str({ min: 43, max: 43, re: /^[A-Za-z0-9_-]{43}$/ }), blob: S.str({ min: 1, max: 22000, re: /^[A-Za-z0-9_-]+$/ }) }, { req: ["room", "blob"] }) },
};

module.exports = { buildRoutes, MESSAGES, TASK_FIELDS, NOT_STATIC };
