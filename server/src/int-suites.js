"use strict";
/**
 * Sovereign workplace presets (wave Q): openDesk (Germany: Nextcloud, OpenProject, Open-Xchange, Element / Matrix, Keycloak,
 * Collabora, XWiki) and La Suite numérique (France: ProConnect, Docs, Tchap / Matrix, Grist), plus OpenID Connect provider
 * presets for the administrator sign-in (src/oidc.js).
 *
 * OIDC presets (TRELLIS_SYNC_OIDC_PRESET): fill in the scopes, the required acr and the claims request a provider expects,
 * unless the matching TRELLIS_SYNC_OIDC_* variable is set. The issuer, client id and secret are always the owner's.
 *   keycloak    Keycloak (openDesk's identity provider): issuer https://<host>/realms/<realm>
 *   nextcloud   Nextcloud as the identity provider (the "OpenID Connect Provider" app): issuer https://<cloud host>
 *   proconnect  ProConnect (France's sign-in for public servants): scopes openid email given_name usual_name uid siret idp_id,
 *               acr_values eidas1 (the ID token's acr must say eidas1), and a claims request asking for amr. ProConnect's ID
 *               token carries no e-mail, so TRELLIS_SYNC_OIDC_ALLOWED lists subjects (sub).
 * TRELLIS_SYNC_OIDC_CLAIMS: a JSON claims request (OpenID Connect Core 5.5) sent as the claims parameter.
 *
 * GET /v1/suites → {presets, status}: which pieces of each suite this server and account have set up (sign-in, Nextcloud,
 * OpenProject source, Open-Xchange CalDAV, Matrix notices), so the Settings page can show a checklist. Grist is not wired
 * (no task shape in its REST API that would fit without bloat); see docs/integrations/opendesk-lasuite.md.
 */
const { HttpError } = require("./http-util");
const { safeJsonParse } = require("./security");

const OIDC_PRESETS = {
  keycloak: { label: "Keycloak", scopes: "openid email profile", issuerHint: "https://<host>/realms/<realm>" },
  nextcloud: { label: "Nextcloud (OpenID Connect Provider app)", scopes: "openid email profile", issuerHint: "https://<cloud host>" },
  proconnect: { label: "ProConnect", scopes: "openid email given_name usual_name uid siret idp_id", acr: ["eidas1"], claims: { id_token: { amr: { essential: true } } },
    issuerHint: "https://auth.proconnect.gouv.fr/api/v2 (integration: https://fca.integ01.dev-agentconnect.fr/api/v2)" },
};

/** Apply TRELLIS_SYNC_OIDC_PRESET and TRELLIS_SYNC_OIDC_CLAIMS to a loaded config (throws on a bad value). */
function applyOidcPreset(env, cfg) {
  const name = String(env.TRELLIS_SYNC_OIDC_PRESET || "").trim().toLowerCase();
  if (env.TRELLIS_SYNC_OIDC_CLAIMS) {
    let c; try { c = safeJsonParse(String(env.TRELLIS_SYNC_OIDC_CLAIMS), { maxDepth: 6 }); } catch { c = null; }
    if (!c || typeof c !== "object" || Array.isArray(c) || String(env.TRELLIS_SYNC_OIDC_CLAIMS).length > 2000) throw new Error("TRELLIS_SYNC_OIDC_CLAIMS must be a JSON object (an OpenID Connect claims request) of at most 2000 characters");
    cfg.oidcClaims = c;
  }
  if (!name) return cfg;
  const GOV = require("./int-gov-oidc").PRESETS; // the government presets are applied by src/int-gov-oidc.js
  if (Object.hasOwn(GOV, name)) return cfg;
  const p = Object.hasOwn(OIDC_PRESETS, name) ? OIDC_PRESETS[name] : null;
  if (!p) throw new Error(`TRELLIS_SYNC_OIDC_PRESET must be one of ${Object.keys(OIDC_PRESETS).concat(Object.keys(GOV)).join(", ")}`);
  cfg.oidcPreset = name;
  if (!env.TRELLIS_SYNC_OIDC_SCOPES && p.scopes) cfg.oidcScopes = p.scopes;
  if (!env.TRELLIS_SYNC_OIDC_REQUIRE_ACR && p.acr) cfg.oidcRequireAcr = p.acr.slice();
  if (!env.TRELLIS_SYNC_OIDC_CLAIMS && p.claims) cfg.oidcClaims = structuredClone(p.claims);
  return cfg;
}

const SUITES = {
  opendesk: { label: "openDesk", pieces: [
    { id: "signin", what: "Keycloak sign-in for the server administrator", how: "TRELLIS_SYNC_OIDC_PRESET=keycloak with the realm's issuer" },
    { id: "nextcloud", what: "Nextcloud files, tasks and calendar", how: "Settings → Nextcloud → Connect" },
    { id: "openproject", what: "OpenProject work packages as tasks", how: "Settings → Integrations → task sources → OpenProject" },
    { id: "ox", what: "Open-Xchange (OX App Suite) calendar and tasks over CalDAV", how: "Settings → Nextcloud → Other CalDAV account" },
    { id: "matrix", what: "Reminders and digest in an Element room", how: "Settings → Nextcloud → Chat notifications → Matrix" },
  ] },
  lasuite: { label: "La Suite numérique", pieces: [
    { id: "signin", what: "ProConnect sign-in for the server administrator", how: "TRELLIS_SYNC_OIDC_PRESET=proconnect" },
    { id: "matrix", what: "Reminders and digest in a Tchap room", how: "Settings → Nextcloud → Chat notifications → Matrix (Tchap homeserver)" },
    { id: "nextcloud", what: "Files and tasks on a Nextcloud, where the organisation runs one", how: "Settings → Nextcloud → Connect" },
  ] },
};

/** GET /v1/suites. deps: {config, accounts: async ns → [{kind}], chat: async ns → {matrix, talk}, sources: async ns → [{type}]}. */
async function suitesView(ns, { config, accounts, chat, sources }) {
  const acc = await accounts(ns).catch(() => []), ch = await chat(ns).catch(() => ({})), src = await sources(ns).catch(() => []);
  const signin = !!(config.oidcIssuer && config.oidcClientId);
  const have = {
    signin, nextcloud: acc.some(a => a.kind === "nextcloud"), ox: acc.some(a => a.kind === "caldav"),
    openproject: src.some(s => s.type === "openproject"), matrix: !!(ch && ch.matrix),
  };
  const status = {};
  for (const [k, s] of Object.entries(SUITES)) status[k] = s.pieces.map(p => Object.assign({ done: !!have[p.id] }, p));
  return { presets: { oidc: Object.fromEntries(Object.entries(OIDC_PRESETS).map(([k, v]) => [k, { label: v.label, issuerHint: v.issuerHint, scopes: v.scopes, acr: v.acr || [] }])), suites: Object.fromEntries(Object.entries(SUITES).map(([k, v]) => [k, v.label])) }, oidcPreset: config.oidcPreset || null, status };
}
async function suitesRoute(req, res, { seg, M, ns, send }, deps) {
  if (seg.length === 1 && M === "GET") return send(res, 200, await suitesView(ns, deps));
  throw new HttpError(404, "not found");
}

module.exports = { OIDC_PRESETS, SUITES, applyOidcPreset, suitesView, suitesRoute };
