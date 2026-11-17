"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { smtpFromEnv } = require("./smtp");
const { findWebDir } = require("./webapp");

const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{20,512}$/;

function int(v, def) { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : def; }
function bool(v) { return v === "1" || v === "true" || v === "yes"; }
function list(v) { return String(v || "").split(/[,\n]/).map(s => s.trim()).filter(Boolean); }

/**
 * Build the runtime config from an env object (process.env by default).
 * Throws with a readable message on a fatal misconfiguration.
 */
function loadConfig(env = process.env) {
  const tokens = list(env.TRELLIS_SYNC_TOKENS);
  if (env.TRELLIS_SYNC_TOKENS_FILE) {
    const raw = fs.readFileSync(env.TRELLIS_SYNC_TOKENS_FILE, "utf8");
    tokens.push(...list(raw.split("\n").filter(l => !l.trim().startsWith("#")).join("\n")));
  }
  const bad = tokens.filter(t => !TOKEN_RE.test(t));
  if (bad.length) throw new Error(`${bad.length} configured token(s) are invalid: each must be 20-512 characters of letters, digits or . _ ~ + / = -`);
  const allowInsecureDev = bool(env.TRELLIS_SYNC_ALLOW_INSECURE_DEV);
  if (!tokens.length && !allowInsecureDev) {
    throw new Error("No tokens configured. Set TRELLIS_SYNC_TOKENS (comma-separated) or TRELLIS_SYNC_TOKENS_FILE. For local development only, TRELLIS_SYNC_ALLOW_INSECURE_DEV=1 starts with a fixed dev token.");
  }
  if (!tokens.length) tokens.push("dev-insecure-token-change-me-0000");
  const MB = 1024 * 1024;
  return {
    tokens: [...new Set(tokens)],
    allowInsecureDev,
    port: int(env.PORT || env.TRELLIS_SYNC_PORT, 8787),
    host: env.TRELLIS_SYNC_HOST || "0.0.0.0",
    dataDir: path.resolve(env.TRELLIS_SYNC_DATA_DIR || "./data"),
    publicUrl: (env.TRELLIS_SYNC_PUBLIC_URL || "").replace(/\/+$/, ""),
    corsOrigins: list(env.TRELLIS_SYNC_CORS_ORIGINS),
    maxBody: int(env.TRELLIS_SYNC_MAX_BODY, 50 * MB),
    maxJsonBody: int(env.TRELLIS_SYNC_MAX_JSON_BODY, 2 * MB),
    maxAttachment: int(env.TRELLIS_SYNC_MAX_ATTACHMENT_BYTES, 50 * MB),
    maxItems: int(env.TRELLIS_SYNC_MAX_ITEMS, 50000),
    authFailMax: int(env.TRELLIS_SYNC_AUTH_FAILURE_MAX, 30),
    rateWindowMs: int(env.TRELLIS_SYNC_RATE_WINDOW_MS, 60000),
    rateMax: int(env.TRELLIS_SYNC_RATE_MAX, 600),
    trustProxy: bool(env.TRELLIS_SYNC_TRUST_PROXY),
    brokerPsk: (env.TRELLIS_SYNC_BROKER_PSK || "").trim(),
    brokerRequireSig: bool(env.TRELLIS_SYNC_BROKER_REQUIRE_SIG),
    logLevel: env.TRELLIS_SYNC_LOG_LEVEL || "info",
    logRequests: bool(env.TRELLIS_SYNC_LOG_REQUESTS),
    smtp: smtpFromEnv(env),
    webDir: findWebDir(env),
    icsFetch: env.TRELLIS_SYNC_ICS_FETCH !== "off" && env.TRELLIS_SYNC_ICS_FETCH !== "0", // GET /v1/fetch-ics (src/fetch-ics.js)
    icsFetchAllowHosts: list(env.TRELLIS_SYNC_ICS_FETCH_ALLOW_HOSTS),
    icsFetchMaxBytes: int(env.TRELLIS_SYNC_ICS_FETCH_MAX_BYTES, 5 * MB),
    icsFetchTimeoutMs: int(env.TRELLIS_SYNC_ICS_FETCH_TIMEOUT_MS, 10000),
    integrationsTickMs: int(env.TRELLIS_SYNC_INTEGRATIONS_TICK_MS, 60000),
    linkPreview: env.TRELLIS_SYNC_LINK_PREVIEW !== "off" && env.TRELLIS_SYNC_LINK_PREVIEW !== "0", // GET /v1/link-preview (src/link-preview.js)
    unsplashKey: (env.TRELLIS_SYNC_UNSPLASH_KEY || "").trim(), // operator's Unsplash access key for /v1/unsplash (src/unsplash.js)
    // wave 10 (src/w10-int.js): hosts webhooks / push endpoints may use even when private or plain http; VAPID keys (else generated)
    hookAllowHosts: list(env.TRELLIS_SYNC_HOOK_ALLOW_HOSTS),
    // task-source base URLs (Jira, GitLab, Gitea … on the LAN) that may be private; every other address must be public
    sourceAllowHosts: list(env.TRELLIS_SYNC_SOURCE_ALLOW_HOSTS),
    vapidSubject: (env.TRELLIS_SYNC_VAPID_SUBJECT || "").trim(),
    vapidPublicKey: (env.TRELLIS_SYNC_VAPID_PUBLIC_KEY || "").trim(),
    vapidPrivateKey: (env.TRELLIS_SYNC_VAPID_PRIVATE_KEY || "").trim(),
  };
}

module.exports = { loadConfig, TOKEN_RE };
