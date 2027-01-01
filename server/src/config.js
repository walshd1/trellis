"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { smtpFromEnv } = require("./smtp");
const { findWebDir } = require("./webapp");
const { applyOidcPreset } = require("./int-suites"); // wave Q: TRELLIS_SYNC_OIDC_PRESET / TRELLIS_SYNC_OIDC_CLAIMS

const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{20,512}$/;

function int(v, def) { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : def; }
const FLAG_ON = /^(?:1|true|yes|on)$/i, FLAG_OFF = /^(?:0|false|no|off)$/i;
/**
 * A feature switch from env[name]: 1, true, yes or on turn it on and 0, false, no or off turn it off (any letter case,
 * spaces around ignored); unset or empty gives def. Any other word stops start-up with a readable message naming the
 * variable (never echoing its value), so a typing error cannot leave a feature on or off by surprise.
 */
function flag(env, name, def = false) {
  const raw = env[name];
  if (raw === undefined || raw === null) return def;
  const v = String(raw).trim();
  if (v === "") return def;
  if (FLAG_ON.test(v)) return true;
  if (FLAG_OFF.test(v)) return false;
  throw new Error(`${name} is not an on/off value: use 1, true, yes or on to turn it on, and 0, false, no or off to turn it off`);
}
/** TRELLIS_SYNC_TRUST_PROXY: an on/off word (on = 1 trusted hop) or a number of trusted hops (at most 10); unset: 0.
 * Any other value stops start-up (flag). */
function proxyHops(env) {
  const v = String(env.TRELLIS_SYNC_TRUST_PROXY == null ? "" : env.TRELLIS_SYNC_TRUST_PROXY).trim();
  if (/^\d+$/.test(v)) return Math.min(Number(v), 10);
  return flag(env, "TRELLIS_SYNC_TRUST_PROXY") ? 1 : 0;
}
function list(v) { return String(v || "").split(/[,\n]/).map(s => s.trim()).filter(Boolean); }

/** TRELLIS_SYNC_SECURITY_CONTACT → null (the project's contact), "off", or a checked https: / mailto: address. */
function securityContactOf(v) {
  const s = String(v || "").trim();
  if (!s) return null;
  if (/^(off|0|false|no)$/i.test(s)) return "off";
  const ok = require("./security-txt").checkContact(s);
  if (!ok) throw new Error("TRELLIS_SYNC_SECURITY_CONTACT must be an https: address or a mailto: address (or off)");
  return ok;
}

const MB = 1024 * 1024;
/** Who may use the server: the configured tokens and token hashes, the development token, hosted accounts. */
function accessConfig(env) {
  const tokens = list(env.TRELLIS_SYNC_TOKENS);
  if (env.TRELLIS_SYNC_TOKENS_FILE) {
    const raw = fs.readFileSync(env.TRELLIS_SYNC_TOKENS_FILE, "utf8");
    tokens.push(...list(raw.split("\n").filter(l => !l.trim().startsWith("#")).join("\n")));
  }
  const bad = tokens.filter(t => !TOKEN_RE.test(t));
  if (bad.length) throw new Error(`${bad.length} configured token(s) are invalid: each must be 20-512 characters of letters, digits or . _ ~ + / = -`);
  const allowInsecureDev = flag(env, "TRELLIS_SYNC_ALLOW_INSECURE_DEV");
  // wave 11: TRELLIS_SYNC_TOKEN_HASHES lists sha256 hex digests of tokens, so the server's own configuration need not hold a
  // token in plain text (a namespace is the token's sha256 anyway). `node -e 'console.log(require("crypto").createHash("sha256").update(process.argv[1]).digest("hex"))' <token>`
  const tokenHashes = list(env.TRELLIS_SYNC_TOKEN_HASHES).map(h => h.toLowerCase());
  const badHash = tokenHashes.filter(h => !/^[a-f0-9]{64}$/.test(h));
  if (badHash.length) throw new Error(`${badHash.length} entries in TRELLIS_SYNC_TOKEN_HASHES are not sha256 hex digests (64 hex characters)`);
  const saas = flag(env, "TRELLIS_SYNC_SAAS"); // hosted accounts (src/accounts.js): libraries come from sign-ups, so no token is needed
  const saasSecret = env.TRELLIS_SYNC_SAAS_SECRET || "";
  if (saas && saasSecret && saasSecret.length < 32) throw new Error("TRELLIS_SYNC_SAAS_SECRET must be at least 32 characters (or leave it unset: the server makes DATA_DIR/_saas.key)");
  if (!tokens.length && !tokenHashes.length && !allowInsecureDev && !saas) {
    throw new Error("No tokens configured. Set TRELLIS_SYNC_TOKENS (comma-separated) or TRELLIS_SYNC_TOKENS_FILE. For local development only, TRELLIS_SYNC_ALLOW_INSECURE_DEV=1 starts with a fixed dev token.");
  }
  if (!tokens.length && !tokenHashes.length && allowInsecureDev) tokens.push("dev-insecure-token-change-me-0000");
  return {
    tokens: [...new Set(tokens)],
    // every accepted token as its sha256 hex (= its namespace): plain tokens hashed here, plus TRELLIS_SYNC_TOKEN_HASHES
    tokenHashes: [...new Set(tokens.map(t => crypto.createHash("sha256").update(t).digest("hex")).concat(tokenHashes))],
    allowInsecureDev,
    saas, saasSecret,
  };
}

/** Where the server listens, keeps its data and is reached: address, data directory, public address, contact, other origins. */
function listenConfig(env) {
  return {
    port: int(env.PORT || env.TRELLIS_SYNC_PORT, 8787),
    host: env.TRELLIS_SYNC_HOST || "0.0.0.0",
    dataDir: path.resolve(env.TRELLIS_SYNC_DATA_DIR || "./data"),
    publicUrl: (env.TRELLIS_SYNC_PUBLIC_URL || "").replace(/(?<!\/)\/+$/, ""),
    securityContact: securityContactOf(env.TRELLIS_SYNC_SECURITY_CONTACT), // Contact of /.well-known/security.txt (https: or mailto:; off: no file; unset: the project's advisory form)
    // without a public URL: the host names (Host header) links may be built from besides loopback, the listen host and this
    // machine's own names and addresses (src/http-util.js createSelfHostCheck); "*.example.com" covers subdomains
    allowedHosts: list(env.TRELLIS_SYNC_ALLOWED_HOSTS).map(h => h.toLowerCase()),
    corsOrigins: list(env.TRELLIS_SYNC_CORS_ORIGINS),
  };
}

/** Body sizes and the sync library: what one upload may cost, delta sync's log, the encrypted relay, the library's size. */
function syncConfig(env) {
  return {
    maxBody: int(env.TRELLIS_SYNC_MAX_BODY, 50 * MB),
    maxJsonBody: int(env.TRELLIS_SYNC_MAX_JSON_BODY, 2 * MB),
    maxAttachment: int(env.TRELLIS_SYNC_MAX_ATTACHMENT_BYTES, 50 * MB),
    // parts one multipart/form-data body (capture, e-mail in) or MIME message (e-mail in) may hold; past it 413 (src/http-util.js parseMultipart; IMAP capture stops reading parts there)
    multipartMaxParts: int(env.TRELLIS_SYNC_MULTIPART_MAX_PARTS, 1000) || 1000,
    eventsMax: int(env.TRELLIS_SYNC_EVENTS_MAX, 1000) || 1000, // open event streams (GET /v1/events) per process; docs/CAPACITY.md
    maxItems: int(env.TRELLIS_SYNC_MAX_ITEMS, 50000),
    // red team R5-02: per-item merge work one upload may need (src/merge.js mergeWork: items and text lines of the nested
    // fields merged per item, in records both copies hold); past it the upload is refused with 413; 0 = no budget. The
    // 10,000-task benchmark library (app/test/perf-data.js) holds about 94,000 per copy (188,000 for a sync in which every
    // record changed on both sides), so real data fits; at the default the worst-case merge takes about 2.5 s.
    maxMergeItems: int(env.TRELLIS_SYNC_MAX_MERGE_ITEMS, 300000),
    // delta sync (src/delta.js, POST /v1/delta): off = the endpoint answers 404 (devices use the snapshot exchange); the log of
    // changes kept per namespace (delta.json), bounded by entries and bytes (past either the oldest go: devices whose vector
    // needs them fall back to the snapshot exchange); the largest request body and answer
    delta: flag(env, "TRELLIS_SYNC_DELTA", true),
    deltaMaxEntries: int(env.TRELLIS_SYNC_DELTA_MAX_ENTRIES, 5000),
    deltaMaxBytes: int(env.TRELLIS_SYNC_DELTA_MAX_BYTES, 8 * MB),
    deltaMaxBody: int(env.TRELLIS_SYNC_DELTA_MAX_BODY, 8 * MB),
    deltaMaxResponse: int(env.TRELLIS_SYNC_DELTA_MAX_RESPONSE, 4 * MB),
    // a delta device that has not synced for this many days is dropped from the known nodes (item and block tombstones every
    // known node has seen are collected); when it comes back it takes the snapshot exchange. Default 90: the age at which
    // tombstones go anyway, so a device away for less can never bring a collected item back
    // off: item and block tombstones are not collected by vectors (only by the 90-day / 100-per-field bounds)
    deltaGc: flag(env, "TRELLIS_SYNC_DELTA_GC", true),
    // red team R6-02: the known nodes one log keeps (by count and by the bytes of their entries; past either the least recently
    // seen go and take the snapshot exchange when they come back, like a stale node), and the distinct nodes with entries or
    // floors in it (past that the log starts a new epoch: every device takes the snapshot exchange once)
    deltaMaxNodes: int(env.TRELLIS_SYNC_DELTA_MAX_NODES, 200),
    deltaMaxNodeBytes: int(env.TRELLIS_SYNC_DELTA_MAX_NODE_BYTES, 256 * 1024),
    deltaMaxLogNodes: int(env.TRELLIS_SYNC_DELTA_MAX_LOG_NODES, 1000),
    // red team R6-01: node keys (a device's secret, bound to its node id on first use) one log keeps; past it new nodes stay
    // unbound (an existing binding is never taken over); unused ones expire after 4 x TRELLIS_SYNC_DELTA_STALE_DAYS (at least a year)
    deltaMaxKeys: int(env.TRELLIS_SYNC_DELTA_MAX_KEYS, 1000),
    deltaStaleDays: env.TRELLIS_SYNC_DELTA_STALE_DAYS !== undefined && env.TRELLIS_SYNC_DELTA_STALE_DAYS !== "" && Number(env.TRELLIS_SYNC_DELTA_STALE_DAYS) >= 0 ? Number(env.TRELLIS_SYNC_DELTA_STALE_DAYS) : 90,
    // the encrypted relay of an end-to-end encrypted sync space (sealed batches the server stores by node and seq): past half
    // of either bound the devices are asked to compact (a fresh sealed snapshot), past it new batches are refused (507)
    relayMaxBatches: int(env.TRELLIS_SYNC_RELAY_MAX_BATCHES, 2000),
    relayMaxBytes: int(env.TRELLIS_SYNC_RELAY_MAX_BYTES, 32 * MB),
    // size budget of one namespace's synced library (data.json), checked on every write (507 past it); 0 = no budget
    maxDataBytes: int(env.TRELLIS_SYNC_MAX_DATA_BYTES, 100 * MB),
  };
}

/** Rate limits, device pairing and the devices of a library. */
function limitsConfig(env) {
  return {
    authFailMax: int(env.TRELLIS_SYNC_AUTH_FAILURE_MAX, 30),
    rateWindowMs: int(env.TRELLIS_SYNC_RATE_WINDOW_MS, 60000),
    rateMax: int(env.TRELLIS_SYNC_RATE_MAX, 600), // per client IP, API routes only (the web app's static files are exempt)
    tokenRateMax: int(env.TRELLIS_SYNC_TOKEN_RATE_MAX, 1200), // per token (several devices share one), same window; 0 = off
    // the reading ledger (src/access-watch.js): a secret that reads more than this in an hour, and far more than it usually
    // does, gives a notice; in MB, 0 = off
    readNoticeBytes: int(env.TRELLIS_SYNC_READ_NOTICE_MB, 10) * 1024 * 1024,
    // what a secret may read in an hour before it is paused (at least; ten times its busiest hour if that is more), in MB, 0 =
    // off; and how long a new API token or MCP secret lasts when its maker does not say, in days, 0 = for good
    decoy: !/^(0|false|off|no)$/i.test(String(env.TRELLIS_SYNC_DECOY || "")), // DATA_DIR/_admin-token.txt (src/decoy.js)
    readBudgetBytes: int(env.TRELLIS_SYNC_READ_BUDGET_MB, 100) * 1024 * 1024, tokenDays: int(env.TRELLIS_SYNC_TOKEN_DAYS, 90),
    // devices (src/devices.js, package j-devices): pairing requests per IP and wrong pairing codes per library in each rate window,
    // how long a pairing request lasts, devices per library
    pairRateMax: int(env.TRELLIS_SYNC_PAIR_RATE_MAX, 10), pairClaimFailMax: int(env.TRELLIS_SYNC_PAIR_CLAIM_FAIL_MAX, 10),
    // the other pairing limits (src/devices.js pairLimits; 0 = off): "add me again" requests per IP per hour; open requests per
    // IP and server-wide; status reads (one every 2 s) and protocol steps per request and side per minute; wrong pairing secrets
    // that cancel a request; claims per library per rate window, claimed requests in progress per library, claims per library
    // per hour; the escalating lock after TRELLIS_SYNC_PAIR_CLAIM_FAIL_MAX wrong codes (seconds, comma-separated); keys per
    // limiter map (the oldest go past it)
    pairReaddMax: int(env.TRELLIS_SYNC_PAIR_READD_MAX, 5),
    pairPendingIpMax: int(env.TRELLIS_SYNC_PAIR_PENDING_PER_IP, 5), pairMax: int(env.TRELLIS_SYNC_PAIR_MAX_PENDING, 500) || 500,
    pairPollMax: int(env.TRELLIS_SYNC_PAIR_POLL_MAX, 30), pairStepMax: int(env.TRELLIS_SYNC_PAIR_STEP_MAX, 10),
    pairSecretFailMax: int(env.TRELLIS_SYNC_PAIR_SECRET_FAIL_MAX, 5),
    pairClaimMax: int(env.TRELLIS_SYNC_PAIR_CLAIM_MAX, 20), pairLibraryPendingMax: int(env.TRELLIS_SYNC_PAIR_PENDING_PER_LIBRARY, 3),
    pairLibraryHourlyMax: int(env.TRELLIS_SYNC_PAIR_LIBRARY_HOURLY, 20),
    pairLockSteps: list(env.TRELLIS_SYNC_PAIR_LOCK_STEPS).map(Number).filter(n => Number.isFinite(n) && n > 0).concat(env.TRELLIS_SYNC_PAIR_LOCK_STEPS ? [] : [60, 300, 900, 3600]),
    pairLimiterKeys: int(env.TRELLIS_SYNC_PAIR_LIMITER_KEYS, 10000) || 10000,
    pairTtlMs: int(env.TRELLIS_SYNC_PAIR_TTL_MS, 10 * 60 * 1000), maxDevices: int(env.TRELLIS_SYNC_MAX_DEVICES, 100),
  };
}

/** Transport security, the proxies in front, the storage budget and the service's own set-up: log, mail, web app, models. */
function serviceConfig(env) {
  return {
    maxMcpBody: int(env.TRELLIS_SYNC_MAX_MCP_BODY, 4 * MB), // MCP connector and broker requests
    hsts: flag(env, "TRELLIS_SYNC_HSTS"), // force Strict-Transport-Security (it is sent anyway on TLS / a trusted https proxy)
    // transport security (src/transport-sec.js, src/server-key.js; docs/SECURITY-MODEL.md 5h): HSTS includeSubDomains + preload
    // (opt-in: preload lists are hard to leave), plain http from public addresses (refused with 426 unless set), the device
    // proof policy (off | enrolled | all), its time window, and a server identity key file shared by a cluster's nodes
    ...transportConfig(env),
    // per-namespace storage budget over all attachments, capture audio and blobs (src/quota.js); unset = 2 GB (or the older
    // TRELLIS_SYNC_BLOB_QUOTA_BYTES when only that is set)
    storageQuotaBytes: env.TRELLIS_SYNC_STORAGE_QUOTA_BYTES ? int(env.TRELLIS_SYNC_STORAGE_QUOTA_BYTES, undefined) : undefined,
    // "1" / "true" / "yes": one proxy in front (its X-Forwarded-For entry, the rightmost, is the client); a number N: N proxies in a row
    trustProxyHops: proxyHops(env),
    trustProxy: proxyHops(env) > 0,
    // "1": the trusted proxy in front sets (overwrites) X-Request-Id and the W3C trace context itself, so its id is logged
    // as upstream_rid and its traceparent continued (src/obs.js); off: the server's own id only, every trace starts here
    upstreamIds: flag(env, "TRELLIS_SYNC_UPSTREAM_IDS") && proxyHops(env) > 0,
    // days a legacy token (made before device tagging, tied to no device) keeps working after this version's first start;
    // 0 (the default): no limit (src/untied-tokens.js)
    // signed answers v1 for clients that do not ask for v2: "on" / "off"; unset: off for a new data directory, on for
    // one that already held data (DATA_DIR/_transport.json keeps the choice; src/transport-sec.js resolveSigV1)
    sigV1: ({ true: "on", false: "off", null: "" })[flag(env, "TRELLIS_SYNC_SIG_V1", null)],
    legacyTokenDays: Math.min(Math.max(int(env.TRELLIS_SYNC_LEGACY_TOKEN_DAYS, 0), 0), 3650),
    brokerPsk: (env.TRELLIS_SYNC_BROKER_PSK || "").trim(),
    brokerRequireSig: flag(env, "TRELLIS_SYNC_BROKER_REQUIRE_SIG"),
    logLevel: env.TRELLIS_SYNC_LOG_LEVEL || "info",
    logRequests: flag(env, "TRELLIS_SYNC_LOG_REQUESTS"),
    smtp: smtpFromEnv(env),
    webDir: findWebDir(env),
    // wave H (src/models.js): speech models served at /v1/models; "off" (or 0) turns the routes off
    modelsDir: (v => (v === "off" || v === "0" ? null : path.resolve(v || path.join(path.resolve(env.TRELLIS_SYNC_DATA_DIR || "./data"), "models"))))(String(env.TRELLIS_SYNC_MODELS_DIR || "").trim()),
  };
}

/** Content fetched for or published by a library: calendar feeds, link previews, public pages and forms, Unsplash. */
function contentConfig(env) {
  return {
    icsFetch: flag(env, "TRELLIS_SYNC_ICS_FETCH", true), // GET /v1/fetch-ics (src/fetch-ics.js)
    icsFetchAllowHosts: list(env.TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS),
    icsFetchMaxBytes: int(env.TRELLIS_SYNC_ICS_FETCH_MAX_BYTES, 5 * MB),
    icsFetchTimeoutMs: int(env.TRELLIS_SYNC_ICS_FETCH_TIMEOUT_MS, 10000),
    integrationsTickMs: int(env.TRELLIS_SYNC_INTEGRATIONS_TICK_MS, 60000),
    linkPreview: flag(env, "TRELLIS_SYNC_LINK_PREVIEW", true), // GET /v1/link-preview (src/link-preview.js)
    // docs wave (src/publish.js): public pages, views and intake forms at /p/<slug>
    publish: flag(env, "TRELLIS_SYNC_PUBLISH", true),
    publishMaxBytes: int(env.TRELLIS_SYNC_PUBLISH_MAX_BYTES, 6 * MB), // one published copy, images included
    publishMinFillMs: int(env.TRELLIS_SYNC_PUBLISH_MIN_FILL_MS, 2500), // a form answer sent sooner after the form was served is refused
    publishViewMax: int(env.TRELLIS_SYNC_PUBLISH_VIEW_MAX, 300), // public page views per IP per minute
    formPostMax: int(env.TRELLIS_SYNC_FORM_POST_MAX, 5), // form answers per IP per form per 10 minutes
    formPostFormMax: int(env.TRELLIS_SYNC_FORM_POST_FORM_MAX, 100), // form answers per form per hour
    talkPostMax: int(env.TRELLIS_SYNC_TALK_POST_MAX, 5), // visitor comments on a published view per IP per view per 10 minutes
    talkViewMax: int(env.TRELLIS_SYNC_TALK_VIEW_MAX, 60), // visitor comments per published view per hour
    voteMax: int(env.TRELLIS_SYNC_VOTE_MAX, 30), // visitor votes on a published view per IP per view per 10 minutes
    voteViewMax: int(env.TRELLIS_SYNC_VOTE_VIEW_MAX, 300), // visitor votes per published view per hour, from every address (security review v80)
    unsplashKey: (env.TRELLIS_SYNC_UNSPLASH_KEY || "").trim(), // operator's Unsplash access key for /v1/unsplash (src/unsplash.js)
  };
}

/** Document conversion (src/convert.js) and its sandbox. */
function convertConfig(env) {
  return {
    // document conversion with LibreOffice (src/convert.js, POST /v1/convert): off unless this names a soffice binary (an
    // absolute path) or is "auto" (the admin opts in to finding soffice on PATH and in the usual install places)
    libreoffice: (env.TRELLIS_SYNC_LIBREOFFICE || "").trim(),
    convertMaxBytes: int(env.TRELLIS_SYNC_CONVERT_MAX_BYTES, 20 * MB), // the uploaded ODF file
    convertMaxOutputBytes: int(env.TRELLIS_SYNC_CONVERT_MAX_OUTPUT_BYTES, 100 * MB),
    convertTimeoutMs: int(env.TRELLIS_SYNC_CONVERT_TIMEOUT_MS, 60000), // wall clock per run; the process group is killed after it
    convertConcurrency: int(env.TRELLIS_SYNC_CONVERT_CONCURRENCY, 2), // soffice runs at once; more wait in a queue
    convertQueue: int(env.TRELLIS_SYNC_CONVERT_QUEUE, 8), // waiting requests; past it 503
    convertRateMax: int(env.TRELLIS_SYNC_CONVERT_RATE_MAX, 10), // conversions per token per window (0 = no limit)
    convertRateWindowMs: int(env.TRELLIS_SYNC_CONVERT_RATE_WINDOW_MS, 60000),
    convertTmpDir: (env.TRELLIS_SYNC_CONVERT_TMP || "").trim(), // where each run's private directory is made (default: the OS temp dir)
    // filesystem / network sandbox around soffice (src/convert.js, README "Document conversion"): auto (bwrap, else unshare,
    // detected at start-up) | bwrap | unshare | off; required → conversion stays off when no sandbox works; extra read-only paths
    convertSandbox: (env.TRELLIS_SYNC_CONVERT_SANDBOX || "auto").trim().toLowerCase(),
    convertSandboxRequired: flag(env, "TRELLIS_SYNC_CONVERT_SANDBOX_REQUIRED"),
    convertSandboxBind: String(env.TRELLIS_SYNC_CONVERT_SANDBOX_BIND || "").split(path.delimiter).map(s => s.trim()).filter(s => s && path.isAbsolute(s)),
  };
}

/** The audit log, administrators' sign-in and their single sign-on. */
function adminConfig(env) {
  return {
    // DATA_DIR/_audit.log (src/security.js): rotated past this size, keeping this many older files (_audit.log.1 … .N)
    auditMaxBytes: int(env.TRELLIS_SYNC_AUDIT_MAX_BYTES, 10 * MB),
    auditKeep: int(env.TRELLIS_SYNC_AUDIT_KEEP, 5),
    // server administration (src/admin.js, /admin; package l-auth): admin sign-in over plain http to a non-loopback host is
    // refused unless this is set (a trusted LAN without TLS); the issuer name authenticator apps show
    adminAllowHttp: flag(env, "TRELLIS_SYNC_ADMIN_ALLOW_HTTP"),
    adminIssuer: (env.TRELLIS_SYNC_ADMIN_ISSUER || "Trellis sync").trim().slice(0, 60),
    // admin passkeys / security keys (src/webauthn.js; package m-webauthn): the WebAuthn RP id (default: the request's host
    // name; must be a domain name, not an IP address), the page origins accepted (comma-separated; default: this server's
    // public URL and the request's own origin), whether user verification is required (default) or only preferred, and the
    // server-wide "phishing-resistant MFA required" policy (TOTP refused once an administrator has a passkey)
    adminRpId: (env.TRELLIS_SYNC_ADMIN_RP_ID || "").trim().toLowerCase(),
    adminOrigins: list(env.TRELLIS_SYNC_ADMIN_ORIGIN).map(s => s.replace(/(?<!\/)\/+$/, "")),
    adminPasskeyUv: /^preferred$/i.test(String(env.TRELLIS_SYNC_ADMIN_PASSKEY_UV || "").trim()) ? "preferred" : "required",
    adminRequirePhishingResistant: flag(env, "TRELLIS_SYNC_ADMIN_REQUIRE_PHISHING_RESISTANT"),
    // optional single sign-on for administrators (src/oidc.js): the provider's issuer URL (https; discovery at
    // <issuer>/.well-known/openid-configuration), the client id and secret (no secret: a public client with PKCE), the
    // redirect URL registered with the provider (default <public URL>/admin/oidc/callback), the subjects or verified e-mail
    // addresses allowed to administer (comma-separated; empty = nobody), the scopes, and whether the provider's own
    // multi-factor sign-in replaces the TOTP step (1) or TOTP is still asked after it (default)
    oidcIssuer: (env.TRELLIS_SYNC_OIDC_ISSUER || "").trim(),
    oidcClientId: (env.TRELLIS_SYNC_OIDC_CLIENT_ID || "").trim(),
    oidcClientSecret: (env.TRELLIS_SYNC_OIDC_CLIENT_SECRET || "").trim(),
    oidcRedirectUrl: (env.TRELLIS_SYNC_OIDC_REDIRECT_URL || "").trim(),
    oidcAllowed: list(env.TRELLIS_SYNC_OIDC_ALLOWED),
    oidcScopes: (env.TRELLIS_SYNC_OIDC_SCOPES || "openid email profile").trim(),
    oidcTrustMfa: flag(env, "TRELLIS_SYNC_OIDC_TRUST_MFA"),
    // how the administrator must have signed in at the provider (RFC 8176 amr values / acr values, comma-separated; empty =
    // no check, except that a server requiring phishing-resistant MFA with TRELLIS_SYNC_OIDC_TRUST_MFA=1 then needs amr to
    // include hwk, swk, phr or phrh); a configured ACR list is also sent as acr_values
    oidcRequireAmr: list(env.TRELLIS_SYNC_OIDC_REQUIRE_AMR),
    oidcRequireAcr: list(env.TRELLIS_SYNC_OIDC_REQUIRE_ACR),
  };
}

/** Outgoing requests to addresses users name: the hosts that may be private, WebDAV, Nextcloud. */
function outgoingConfig(env) {
  return {
    // wave 10 (src/push-hooks.js): hosts webhooks / push endpoints may use even when private or plain http; VAPID keys (else generated)
    sealKeyFile: String(env.TRELLIS_SYNC_SEAL_KEY_FILE || "").trim(), // the sealing key outside the data directory (src/sealed-secrets.js)
    auditHeadUrl: auditHeadUrl(env.TRELLIS_SYNC_AUDIT_HEAD_URL), auditHeadToken: String(env.TRELLIS_SYNC_AUDIT_HEAD_TOKEN || ""), // src/audit-anchor.js
    outgoingHosts: list(env.TRELLIS_SYNC_OUTGOING_HOSTS), // the only hosts to contact for a library (empty: any public host; src/safe-fetch.js limitOutgoing)
    hookAllowHosts: list(env.TRELLIS_SYNC_HOOK_ALLOW_HOSTS),
    // task-source base URLs (Jira, GitLab, Gitea … on the LAN) that may be private; every other address must be public
    sourceAllowHosts: list(env.TRELLIS_SYNC_SOURCE_ALLOW_HOSTS),
    // the web page's WebDAV relay (src/webdav-proxy.js, /v1/webdav): on unless TRELLIS_SYNC_WEBDAV_PROXY=0; WebDAV hosts that may
    // be private or plain http (a NAS on the LAN); every other address must be public https
    webdavProxy: flag(env, "TRELLIS_SYNC_WEBDAV_PROXY", true),
    webdavAllowHosts: list(env.TRELLIS_SYNC_WEBDAV_ALLOW_HOSTS),
    // wave Q (src/int-nextcloud.js): Nextcloud / CalDAV accounts, Talk and Matrix notices, /v1/suites; 0 turns every route off
    nextcloud: flag(env, "TRELLIS_SYNC_NEXTCLOUD", true),
  };
}

/** Google and Microsoft 365 connections, the organisations allowed to sign in, and Web Push keys. */
function suitesConfig(env) {
  return {
    // Google sign-in for the web page's two-way calendar sync (src/oauth-google.js, POST /v1/oauth/google/token): this server keeps
    // the OAuth client's secret and does the code exchange and refreshes; the token URL is overridable for local fakes in tests
    googleClientId: (env.TRELLIS_SYNC_GOOGLE_CLIENT_ID || "").trim(),
    googleClientSecret: (env.TRELLIS_SYNC_GOOGLE_CLIENT_SECRET || "").trim(),
    googleTokenUrl: (env.TRELLIS_SYNC_GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token").trim(),
    // wave Q (src/int-ws.js; docs/integrations/microsoft-365.md, google-workspace.md): organisation-grade Microsoft 365 and
    // Google Workspace connections held by this server (delegated OAuth, tokens kept here). Microsoft: the Entra app's client
    // id and secret, the tenant (a tenant id for one organisation, or "organizations"), which directories may connect, and the
    // login / Graph addresses (overridable for local fakes in tests). Google: the client above, plus the authorization and API
    // addresses, the Gmail scope (gmail.metadata, the smallest that can read a starred mail's subject, or gmail.readonly) and
    // an optional Workspace domain. Admin sign-in: the Entra tenants and the Google Workspace domain allowed (src/oidc.js).
    msClientId: (env.TRELLIS_SYNC_MS_CLIENT_ID || "").trim(),
    msClientSecret: (env.TRELLIS_SYNC_MS_CLIENT_SECRET || "").trim(),
    msTenant: (env.TRELLIS_SYNC_MS_TENANT || "organizations").trim(),
    msTenants: list(env.TRELLIS_SYNC_MS_TENANTS).map(s => s.toLowerCase()),
    msAuthority: (env.TRELLIS_SYNC_MS_AUTHORITY || "https://login.microsoftonline.com").trim().replace(/(?<!\/)\/+$/, ""),
    msGraphUrl: (env.TRELLIS_SYNC_MS_GRAPH_URL || "https://graph.microsoft.com/v1.0").trim().replace(/(?<!\/)\/+$/, ""),
    googleAuthUrl: (env.TRELLIS_SYNC_GOOGLE_AUTH_URL || "https://accounts.google.com/o/oauth2/v2/auth").trim(),
    googleApiUrl: (env.TRELLIS_SYNC_GOOGLE_API_URL || "https://www.googleapis.com").trim().replace(/(?<!\/)\/+$/, ""),
    googleGmailScope: /^readonly$/i.test(String(env.TRELLIS_SYNC_GOOGLE_GMAIL_SCOPE || "").trim()) ? "https://www.googleapis.com/auth/gmail.readonly" : "https://www.googleapis.com/auth/gmail.metadata",
    googleHostedDomain: (env.TRELLIS_SYNC_GOOGLE_HOSTED_DOMAIN || "").trim().toLowerCase(),
    oidcTenants: list(env.TRELLIS_SYNC_OIDC_TENANTS).map(s => s.toLowerCase()),
    oidcHostedDomain: (env.TRELLIS_SYNC_OIDC_HOSTED_DOMAIN || "").trim().toLowerCase(),
    vapidSubject: (env.TRELLIS_SYNC_VAPID_SUBJECT || "").trim(),
    vapidPublicKey: (env.TRELLIS_SYNC_VAPID_PUBLIC_KEY || "").trim(),
    vapidPrivateKey: (env.TRELLIS_SYNC_VAPID_PRIVATE_KEY || "").trim(),
  };
}

/** Hosted accounts (src/accounts.js) beyond the switch and the key, which accessConfig reads. */
function hostedConfig(env) {
  return {
    // hosted accounts (src/accounts.js, docs/saas.md): off unless TRELLIS_SYNC_SAAS=1. The key that signs account links,
    // CSRF values and passkey challenges (unset: DATA_DIR/_saas.key; a cluster's nodes need the same one), sign-up open,
    // the service's name in mails, plain http on a non-loopback host, per-address limits per hour (sign-ups, resets) or
    // 15 minutes (failed sign-ins), invites per account per day, the deletion grace period, organisations per account,
    // seats per organisation (0 = no limit), and the passkey relying party, page origins and user verification
    saasSignup: flag(env, "TRELLIS_SYNC_SAAS_SIGNUP", true),
    saasName: (env.TRELLIS_SYNC_SAAS_NAME || "").replace(/[\r\n]/g, " ").slice(0, 60),
    saasAllowHttp: flag(env, "TRELLIS_SYNC_SAAS_ALLOW_HTTP"),
    saasSignupMax: int(env.TRELLIS_SYNC_SAAS_SIGNUP_MAX, 5),
    saasSigninMax: int(env.TRELLIS_SYNC_SAAS_SIGNIN_MAX, 20),
    saasResetMax: int(env.TRELLIS_SYNC_SAAS_RESET_MAX, 5),
    saasInviteMax: int(env.TRELLIS_SYNC_SAAS_INVITE_MAX, 50),
    saasDeleteGraceDays: int(env.TRELLIS_SYNC_SAAS_DELETE_GRACE_DAYS, 7),
    saasOrgsMax: int(env.TRELLIS_SYNC_SAAS_ORGS_MAX, 5),
    saasOrgSeats: int(env.TRELLIS_SYNC_SAAS_ORG_SEATS, 0),
    saasRpId: (env.TRELLIS_SYNC_SAAS_RP_ID || "").trim().toLowerCase(),
    saasOrigins: list(env.TRELLIS_SYNC_SAAS_ORIGIN),
    saasAppOrigins: require("./account-util").appOrigins(env.TRELLIS_SYNC_SAAS_APP_ORIGINS), // the app on other origins (bearer sessions)
    saasPasskeyUv: env.TRELLIS_SYNC_SAAS_PASSKEY_UV === "preferred" ? "preferred" : "required",
  };
}

/** Shared spaces beyond their switch (see loadConfig): members and invites, the live channel, chat, signalling. */
function spacesConfig(env) {
  return {
    spaceCreators: list(env.TRELLIS_SYNC_SPACE_CREATORS).map(h => h.toLowerCase()).filter(h => /^[a-f0-9]{64}$/.test(h)),
    spacesMax: int(env.TRELLIS_SYNC_SPACES_MAX, 20),
    spaceMaxMembers: int(env.TRELLIS_SYNC_SPACE_MAX_MEMBERS, 50),
    inviteMaxTtl: int(env.TRELLIS_SYNC_INVITE_MAX_TTL, 7 * 86400),
    inviteDefaultTtl: int(env.TRELLIS_SYNC_INVITE_DEFAULT_TTL, 48 * 3600),
    joinFailMax: int(env.TRELLIS_SYNC_JOIN_FAILURE_MAX, 10),
    joinFailSpaceMax: int(env.TRELLIS_SYNC_JOIN_FAILURE_SPACE_MAX, 50),
    // the live channel of shared spaces (src/live.js, /v1/live: presence, cursors, "changed" nudges; memory only, one
    // process): on with spaces unless TRELLIS_SYNC_LIVE=0; open streams per process; messages per second per member token
    live: flag(env, "TRELLIS_SYNC_LIVE", true),
    liveMaxSubs: int(env.TRELLIS_SYNC_LIVE_MAX_SUBS, 200),
    liveMaxSubsTenant: int(env.TRELLIS_SYNC_LIVE_MAX_SUBS_TENANT, 0), // 0: a quarter of liveMaxSubs, at least 64 (src/live.js)
    liveRate: int(env.TRELLIS_SYNC_LIVE_RATE, 20),
    // step S7: live co-editing ("op" and "sync" messages) has its own per-member budget, so typing (one op batch per 50 ms
    // at most) and the 50 ms cursor updates of the same person fit side by side; a burst of twice that
    liveOpRate: int(env.TRELLIS_SYNC_LIVE_OP_RATE, 30),
    // round "collab" (src/space-collab.js): chat operations and notices (each recipient counts) per member token per minute
    chatRate: int(env.TRELLIS_SYNC_CHAT_RATE, 30),
    notifyRate: int(env.TRELLIS_SYNC_NOTIFY_RATE, 60),
    // step P6: the signalling relay of direct sync (src/signal.js, /v1/signal; memory only): off unless TRELLIS_SYNC_SIGNAL=1;
    // TRELLIS_SYNC_SIGNAL_ONLY=1 turns it on and every other route off; posts per minute per token
    signal: flag(env, "TRELLIS_SYNC_SIGNAL") || flag(env, "TRELLIS_SYNC_SIGNAL_ONLY"),
    signalOnly: flag(env, "TRELLIS_SYNC_SIGNAL_ONLY"),
    signalRate: int(env.TRELLIS_SYNC_SIGNAL_RATE, 30),
  };
}

/** TRELLIS_SYNC_AUDIT_HEAD_URL: an http(s) address without credentials, or "". Throws for anything else. */
function auditHeadUrl(v) {
  const t = String(v || "").trim(); if (!t) return "";
  let u; try { u = new URL(t); } catch (e) { u = null; }
  if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error("TRELLIS_SYNC_AUDIT_HEAD_URL is not a valid http(s) address (put a secret in TRELLIS_SYNC_AUDIT_HEAD_TOKEN)");
  return u.href;
}
/**
 * Build the runtime config from an env object (process.env by default).
 * Throws with a readable message on a fatal misconfiguration.
 */
function loadConfig(env = process.env) {
  // the sections are read in this order, so of two wrong values the same one is always reported
  return applyOidcPreset(env, {
    ...accessConfig(env),
    ...listenConfig(env),
    ...syncConfig(env),
    ...limitsConfig(env),
    ...serviceConfig(env),
    ...contentConfig(env),
    ...convertConfig(env),
    ...adminConfig(env),
    ...outgoingConfig(env),
    ...suitesConfig(env),
    // shared spaces (src/spaces.js, docs/P2P-MULTIUSER-PLAN.md Feature 2): off unless TRELLIS_SYNC_SPACES=1 (then every
    // /v1/spaces route, POST /v1/join and member tokens answer as if they did not exist). Creators: sha256 hex of the server
    // tokens that may create spaces (default every server token); spaces per creator; members (active + pending) per space;
    // invite lifetime (seconds: the longest allowed, and the default); failed joins per client IP and per space per window
    spaces: flag(env, "TRELLIS_SYNC_SPACES"),
    ...hostedConfig(env),
    ...spacesConfig(env),
    ...haConfig(env),
    ...clusterConfig(env),
    // _secrets.json: from this many entries, changes go to an append-only journal instead of rewriting the file (src/store.js)
    secretsJournalMin: int(env.TRELLIS_SYNC_SECRETS_JOURNAL_MIN, 5000),
    // libraries kept in memory between writes, so a small write costs what it changes (src/lib-cache.js); MB, 0 = off
    libraryCacheMb: int(env.TRELLIS_SYNC_LIBRARY_CACHE_MB, 256),
    ...require("./int-gov-api-config").govApiConfig(env), // wave Q: government sign-in presets, GOV.UK Notify, the public API /api/v1
    ...require("./edge-config").edgeConfig(env), // package p-edge: status page, abuse controls, abuse reports (src/edge.js)
    ...require("./billing-config").billingConfig(env), // package p-billing: plans and Stripe (src/billing.js); off unless TRELLIS_SYNC_BILLING=stripe
    ...require("./bus/config").busConfig(env), // the message bus (src/bus/index.js): TRELLIS_BUS=memory (default) | amqp | kafka | hybrid
  });
}

/** Whether a URL is https, or http to a loopback host (or http is allowed). */
function transportOk(u, allowHttp) {
  if (u.protocol === "https:") return true;
  return u.protocol === "http:" && (allowHttp || /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(u.hostname));
}
/** A configured server address value of the variable name (https, or http to loopback / with allowHttp), without a trailing slash; "" when unset. */
/** Transport security settings (see loadConfig): TRELLIS_SYNC_HSTS_PRELOAD, TRELLIS_SYNC_ALLOW_HTTP,
 *  TRELLIS_SYNC_REQUIRE_PROOF (off | enrolled | all; default enrolled), TRELLIS_SYNC_PROOF_WINDOW_S (30 to 900, default
 *  120), TRELLIS_SYNC_SERVER_KEY_FILE (default DATA_DIR/_server-key.json). */
function transportConfig(env) {
  const requireProof = String(env.TRELLIS_SYNC_REQUIRE_PROOF || "enrolled").trim().toLowerCase();
  if (!["off", "enrolled", "all"].includes(requireProof)) throw new Error("TRELLIS_SYNC_REQUIRE_PROOF must be off, enrolled or all");
  const keyFile = String(env.TRELLIS_SYNC_SERVER_KEY_FILE || "").trim();
  return {
    hstsPreload: flag(env, "TRELLIS_SYNC_HSTS_PRELOAD"),
    allowHttp: flag(env, "TRELLIS_SYNC_ALLOW_HTTP"),
    requireProof,
    proofWindowS: Math.min(900, Math.max(30, int(env.TRELLIS_SYNC_PROOF_WINDOW_S, 120))),
    serverKeyFile: keyFile ? path.resolve(keyFile) : "",
  };
}
function haUrl(value, name, allowHttp) {
  const v = String(value || "").trim().replace(/(?<!\/)\/+$/, "");
  if (!v) return "";
  let u; try { u = new URL(v); } catch (e) { throw new Error(`${name} is not a valid address`); }
  if (u.username || u.password || u.search || u.hash) throw new Error(`${name} must be a plain address (no user name, query or fragment)`);
  if (!transportOk(u, allowHttp)) throw new Error(`${name} must use https:// (plain http only to a loopback address, or with TRELLIS_SYNC_REPLICA_ALLOW_HTTP=1 on a trusted network)`);
  return v;
}
/**
 * Warm standby (package n-ha; src/ha.js, docs/OPERATIONS.md "High availability (warm standby)"): this server's role
 * (primary, the default, or standby; DATA_DIR/_epoch.json written by `promote` / `standby` overrides it), the replica token
 * (32+ characters; turns the primary's /v1/replica API on and is what a standby presents), the primary a standby pulls
 * from, the primary's public address a standby names in its 503 answers, plain http between the two on a trusted network,
 * the peer a primary checks for a higher epoch (fencing) and how often, the change feed's ring size and safety-net scan,
 * the standby's periodic manifest check, and the readiness probe's timeout.
 */
function haConfig(env) {
  const role = String(env.TRELLIS_SYNC_ROLE || "primary").trim().toLowerCase();
  if (role !== "primary" && role !== "standby") throw new Error("TRELLIS_SYNC_ROLE must be primary or standby");
  const replicaToken = String(env.TRELLIS_SYNC_REPLICA_TOKEN || "").trim();
  if (replicaToken && (replicaToken.length < 32 || replicaToken.length > 512 || /\s/.test(replicaToken))) throw new Error("TRELLIS_SYNC_REPLICA_TOKEN must be 32 to 512 characters without spaces");
  const replicaAllowHttp = flag(env, "TRELLIS_SYNC_REPLICA_ALLOW_HTTP");
  const replicaFrom = haUrl(env.TRELLIS_SYNC_REPLICA_FROM, "TRELLIS_SYNC_REPLICA_FROM", replicaAllowHttp);
  return {
    role, replicaToken, replicaAllowHttp, replicaFrom,
    primaryUrl: haUrl(env.TRELLIS_SYNC_PRIMARY_URL, "TRELLIS_SYNC_PRIMARY_URL", true),
    peer: haUrl(env.TRELLIS_SYNC_PEER, "TRELLIS_SYNC_PEER", replicaAllowHttp),
    peerCheckMs: int(env.TRELLIS_SYNC_PEER_CHECK_MS, 15000),
    replicaRing: int(env.TRELLIS_SYNC_REPLICA_RING, 10000),
    replicaScanMs: int(env.TRELLIS_SYNC_REPLICA_SCAN_MS, 60000),
    replicaReconcileMs: int(env.TRELLIS_SYNC_REPLICA_RECONCILE_MS, 30 * 60 * 1000),
    readyTimeoutMs: int(env.TRELLIS_SYNC_READY_TIMEOUT_MS, 2000),
    ...witnessClientConfig(env, replicaAllowHttp),
  };
}
/**
 * The witness a primary / standby pair asks for the write lease (src/witness.js; docs/OPERATIONS.md "Witness"): its
 * address, the token both servers and the witness share (32 to 512 characters), and the lease length (default 10000 ms,
 * 1000 to 120000). No address: {witnessUrl: ""}, the pair as before (no arbiter). An address without a token is an error.
 */
function witnessClientConfig(env, allowHttp = flag(env, "TRELLIS_SYNC_REPLICA_ALLOW_HTTP")) {
  const witnessUrl = haUrl(env.TRELLIS_SYNC_WITNESS_URL, "TRELLIS_SYNC_WITNESS_URL", allowHttp);
  const witnessToken = String(env.TRELLIS_SYNC_WITNESS_TOKEN || "").trim();
  const W = require("./witness");
  if (witnessUrl && !W.witnessTokenOk(witnessToken)) throw new Error("TRELLIS_SYNC_WITNESS_URL needs TRELLIS_SYNC_WITNESS_TOKEN: 32 to 512 characters without spaces");
  const witnessLeaseMs = W.clampTtl(int(env.TRELLIS_SYNC_WITNESS_LEASE_MS, 10000)); // the write lease's length; renewed every third of it
  return { witnessUrl, witnessToken: witnessUrl ? witnessToken : "", witnessLeaseMs };
}

/**
 * A node in a cluster (package o-scale; src/cluster/node.js, docs/OPERATIONS.md "Cluster"): TRELLIS_NODE_ID (this node's
 * name in the node map: lower-case letters, digits and "-", 1 to 32), TRELLIS_PROXY_NODE_TOKEN (the secret the proxies,
 * nodes and the control node share, 32 to 512 characters; a request carrying it may set the client address and request
 * id), TRELLIS_NODE_CONTROL_URL (the control node, for the node map and placements), TRELLIS_CLUSTER_PAUSE_MS (the
 * longest a request waits during a move's write pause, default 5000; then 503 + Retry-After), TRELLIS_CLUSTER_GRACE_MS (how
 * long a moved library's old copy stays on the source, read-only, default 24 h), TRELLIS_CLUSTER_ALLOW_HTTP=1 (accept the
 * node token over plain http from any address; by default only over TLS or from a loopback or private address). Neither id
 * nor token set: {cluster: null}, the server as before. One without the other is a configuration error. A node also needs
 * TRELLIS_SYNC_SERVER_KEY_FILE: the server identity key every node shares (made once with `trellis-sync-server key init
 * --file FILE`); a node signing with a key of its own would look like an interception the moment a library moved.
 */
function clusterConfig(env) {
  const nodeId = String(env.TRELLIS_NODE_ID || "").trim();
  const nodeToken = String(env.TRELLIS_PROXY_NODE_TOKEN || "").trim();
  if (!nodeId) return { cluster: null };
  if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(nodeId)) throw new Error("TRELLIS_NODE_ID must be 1 to 32 lower-case letters, digits or -");
  if (nodeToken.length < 32 || nodeToken.length > 512 || /\s/.test(nodeToken)) throw new Error("a node in a cluster needs TRELLIS_PROXY_NODE_TOKEN: 32 to 512 characters without spaces");
  if (!String(env.TRELLIS_SYNC_SERVER_KEY_FILE || "").trim()) throw new Error("a node in a cluster needs TRELLIS_SYNC_SERVER_KEY_FILE: the same server identity key file on every node (make it once with `trellis-sync-server key init --file FILE`)");
  const controlUrl = String(env.TRELLIS_NODE_CONTROL_URL || "").trim().replace(/(?<!\/)\/+$/, "");
  if (controlUrl) { let u; try { u = new URL(controlUrl); } catch (e) { throw new Error("TRELLIS_NODE_CONTROL_URL is not a valid address"); } if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error("TRELLIS_NODE_CONTROL_URL must be a plain http(s) address"); }
  return {
    cluster: {
      nodeId, nodeToken, controlUrl,
      pauseMs: Math.max(100, int(env.TRELLIS_CLUSTER_PAUSE_MS, 5000)),
      graceMs: int(env.TRELLIS_CLUSTER_GRACE_MS, 24 * 3600 * 1000),
      allowHttp: flag(env, "TRELLIS_CLUSTER_ALLOW_HTTP"),
      mapPollMs: Math.max(200, int(env.TRELLIS_CLUSTER_MAP_POLL_MS, 5000)),
      controlBreakerMs: int(env.TRELLIS_CLUSTER_CONTROL_BREAKER_MS, 5000), // after a failed control-node call, decide locally this long, then probe once (0 = off)
    },
  };
}

module.exports = { loadConfig, TOKEN_RE, clusterConfig, witnessClientConfig };
