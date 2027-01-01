"use strict";
/**
 * Configuration of the government sign-in presets (src/int-gov-oidc.js), GOV.UK Notify (src/int-gov-notify.js) and the
 * public API (src/int-api.js), merged into src/config.js loadConfig. Every feature here is off unless its variable is set.
 * Docs: docs/integrations/government-uk.md, docs/integrations/government-eu.md, docs/api/README.md; reference rows in
 * server/README.md "Environment variables".
 */
const fs = require("node:fs");

const list = v => String(v || "").split(/[,\n]/).map(s => s.trim()).filter(Boolean);
const bool = v => v === "1" || v === "true" || v === "yes";
const int = (v, def) => { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : def; };
/** A secret from VAR, or from the file VAR_FILE names (trimmed); "" when neither is set. */
function secret(value, fileName, name) {
  if (fileName) { try { return fs.readFileSync(fileName, "utf8").trim(); } catch (e) { throw new Error(`${name}_FILE could not be read`); } }
  return String(value || "").trim();
}

function govApiConfig(env) {
  return {
    // government identity providers for administrator single sign-on (src/int-gov-oidc.js)
    oidcPreset: (env.TRELLIS_SYNC_OIDC_PRESET || "").trim().toLowerCase(),
    oidcClientAuth: (env.TRELLIS_SYNC_OIDC_CLIENT_AUTH || "").trim(),
    oidcPrivateKey: secret(env.TRELLIS_SYNC_OIDC_PRIVATE_KEY, env.TRELLIS_SYNC_OIDC_PRIVATE_KEY_FILE, "TRELLIS_SYNC_OIDC_PRIVATE_KEY"),
    oidcKeyId: (env.TRELLIS_SYNC_OIDC_KEY_ID || "").trim(),
    oidcVtr: list(env.TRELLIS_SYNC_OIDC_VTR),
    oidcMinLoa: (env.TRELLIS_SYNC_OIDC_MIN_LOA || "").trim().toLowerCase(),
    oidcLoaMap: list(env.TRELLIS_SYNC_OIDC_LOA_MAP),
    oidcUserinfo: env.TRELLIS_SYNC_OIDC_USERINFO === undefined || env.TRELLIS_SYNC_OIDC_USERINFO === "" ? null : bool(env.TRELLIS_SYNC_OIDC_USERINFO),
    oidcUiLocales: (env.TRELLIS_SYNC_OIDC_UI_LOCALES || "").trim().slice(0, 40),
    oidcAllowHosts: list(env.TRELLIS_SYNC_OIDC_ALLOW_HOSTS),
    oidcScopesSet: !!(env.TRELLIS_SYNC_OIDC_SCOPES || "").trim(),
    // GOV.UK Notify (src/int-gov-notify.js)
    notifyApiKey: secret(env.TRELLIS_SYNC_NOTIFY_API_KEY, env.TRELLIS_SYNC_NOTIFY_API_KEY_FILE, "TRELLIS_SYNC_NOTIFY_API_KEY"),
    notifyBaseUrl: (env.TRELLIS_SYNC_NOTIFY_BASE_URL || "").trim(),
    notifyAllowHosts: list(env.TRELLIS_SYNC_NOTIFY_ALLOW_HOSTS),
    notifyEmailTemplate: (env.TRELLIS_SYNC_NOTIFY_EMAIL_TEMPLATE_ID || "").trim().toLowerCase(),
    notifyDigestEmailTemplate: (env.TRELLIS_SYNC_NOTIFY_DIGEST_EMAIL_TEMPLATE_ID || "").trim().toLowerCase(),
    notifySmsTemplate: (env.TRELLIS_SYNC_NOTIFY_SMS_TEMPLATE_ID || "").trim().toLowerCase(),
    notifyDigestSmsTemplate: (env.TRELLIS_SYNC_NOTIFY_DIGEST_SMS_TEMPLATE_ID || "").trim().toLowerCase(),
    // the public API at /api/v1 (src/int-api.js)
    publicApi: bool(env.TRELLIS_SYNC_PUBLIC_API),
    apiRateMax: int(env.TRELLIS_SYNC_API_RATE_MAX, 600),
    apiCorsOrigins: list(env.TRELLIS_SYNC_API_CORS_ORIGINS).filter(o => o !== "*").map(o => o.replace(/(?<!\/)\/+$/, "")),
    // outgoing webhooks (src/push-hooks.js): turned off after this many deliveries in a row gave up (every retry failed)
    hookDisableAfter: int(env.TRELLIS_SYNC_HOOK_DISABLE_AFTER, 3),
  };
}

module.exports = { govApiConfig };
