"use strict";
/**
 * Optional single sign-on (OpenID Connect) for the server administrator (package l-auth; server/README.md "Server
 * administration"; docs/SECURITY-MODEL.md §4). For people who run an identity provider (Authelia, Keycloak, Authentik,
 * Google …). Node built-ins only: the SSRF-safe fetcher (src/safe-fetch.js, profile oidc in src/fetch-profiles.js: a
 * provider on a private network needs TRELLIS_SYNC_OIDC_ALLOW_HOSTS), JWK import and signature checks by the jose package (src/jws.js). The token form, key lookup,
 * signature, audience and time checks and the pending sign-ins are shared with src/int-gov-oidc.js (src/oidc-core.js).
 *
 * Authorization Code flow with PKCE (S256), state and nonce: start() fetches the provider's discovery document
 * (<issuer>/.well-known/openid-configuration, its `issuer` must equal the configured one; cached an hour), keeps
 * {nonce, verifier, browser binding} under a random 256-bit state for 10 minutes (memory, one use) and answers the
 * authorization URL. callback() takes the state back once, checks the browser binding (a SameSite=Lax cookie set at start,
 * so a sign-in started in another browser cannot be completed in this one), exchanges the code with the verifier
 * (client_secret_post when a secret is configured, else a public client), and verifies the ID token: alg RS256 or ES256
 * only (never "none" or HMAC), the key by kid from the provider's JWKS (fetched again once for an unknown kid), the
 * signature, iss, aud (and azp when there are several audiences), exp / iat / nbf with 60 s of clock skew, and the nonce.
 * The subject must then be on the allowed list (TRELLIS_SYNC_OIDC_ALLOWED: subjects, or e-mail addresses whose
 * email_verified is true). Endpoints must be https, except on a loopback host (a local provider, the tests' fake one).
 *
 * How the person signed in at the provider (package m-webauthn): callback() also answers the ID token's `amr` (RFC 8176
 * method references, e.g. pwd, otp, hwk, swk, phr) and `acr`; amrCheck() compares them with TRELLIS_SYNC_OIDC_REQUIRE_AMR
 * (any one of the listed values must be in amr) and TRELLIS_SYNC_OIDC_REQUIRE_ACR (acr must be one of them). When neither is
 * set and the server requires phishing-resistant MFA, amr must include one of PR_AMR (hwk, swk, phr, phrh). A configured ACR
 * list is sent as acr_values in the authorization request.
 *
 * Microsoft Entra ID (wave Q, docs/integrations/microsoft-365.md): a single-tenant issuer
 * (https://login.microsoftonline.com/<tenant id>/v2.0) needs nothing special. A multi-tenant one (…/organizations/v2.0 or
 * …/common/v2.0) publishes the issuer template https://login.microsoftonline.com/{tenantid}/v2.0 in its discovery document;
 * the template is accepted only when it equals the configured issuer with its tenant segment replaced by "{tenantid}", and
 * then every ID token must carry a GUID `tid` whose own issuer (the template with that tid) equals its `iss` exactly, and,
 * when TRELLIS_SYNC_OIDC_TENANTS is set, `tid` must be on that list. The allowed list may also name Entra object ids
 * (`oid`, stable across apps) once the tenant is checked.
 * Google Workspace: TRELLIS_SYNC_OIDC_HOSTED_DOMAIN sends `hd` with the authorization request (a hint only) and requires
 * the ID token's `hd` claim to equal it (the real check: personal Google accounts carry no `hd`).
 *
 * Config (src/config.js): oidcIssuer, oidcClientId, oidcClientSecret, oidcRedirectUrl, oidcAllowed, oidcScopes,
 * oidcRequireAmr, oidcRequireAcr, oidcTenants, oidcHostedDomain.
 * API: createOidc({config, clock, fetchImpl}) → {enabled, start({redirectUri}) → {url, state, bind}, callback({state, code,
 * bind, redirectUri}) → {iss, sub, email, amr, acr}; errors are OidcError {code}}; amrCheck(who, config, phishingResistant)
 * → null or a reason. Tests: test/admin-oidc.test.js (a fake provider), test/admin-webauthn.test.js (amr / acr).
 */
const { dropTrailingSlash } = require("./http-util");
const { safeJsonParse } = require("./security");
const { OidcError, okUrl, createPending, createProvider, checkNonceAndSub } = require("./oidc-core");
const { oidcFetch } = require("./fetch-profiles");

const TENANT_SLOT = "{tenantid}"; // Entra's multi-tenant issuer template (wave Q)
const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PR_AMR = ["hwk", "swk", "phr", "phrh"]; // phishing-resistant method references (RFC 8176 hwk / swk; phr / phrh as IdPs emit them)


/** The OIDC client. opts: {config, clock: () → Date, fetchImpl (default global fetch)}. */
function createOidc({ config, clock = () => new Date(), fetchImpl = null }) {
  const issuer = dropTrailingSlash(String(config.oidcIssuer || ""));
  const enabled = !!(issuer && config.oidcClientId);
  const doFetch = fetchImpl || oidcFetch(config).fetch; // SSRF-safe: a provider on a private network needs TRELLIS_SYNC_OIDC_ALLOW_HOSTS
  const pending = createPending(clock); // state → {nonce, verifier, bindHash, at, redirectUri} (src/oidc-core.js)
  let tmpl = null; // the multi-tenant issuer template, when the provider has one
  const tenants = (config.oidcTenants || []).map(t => String(t).trim().toLowerCase()).filter(Boolean);
  const hd = String(config.oidcHostedDomain || "").trim().toLowerCase();
  /** The template is the configured issuer with exactly its tenant segment (organizations, common …) swapped for {tenantid}. */
  function templateFits(t) {
    const a = t.split("/"), b = issuer.split("/");
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { if (a[i] !== TENANT_SLOT) return false; diff++; }
    return diff === 1;
  }
  /** The ID token's issuer check: the configured issuer, or (multi-tenant) the template filled with the token's GUID tid;
      then the tenant list and the hosted domain. */
  function issuerOk(c) {
    const iss = dropTrailingSlash(String(c.iss || ""));
    const tid = typeof c.tid === "string" ? c.tid.toLowerCase() : "";
    if (tmpl) {
      if (!GUID_RE.test(tid)) throw new OidcError("bad_iss", "the ID token names no tenant");
      if (iss !== tmpl.split(TENANT_SLOT).join(tid)) throw new OidcError("bad_iss", "the ID token's issuer does not match its tenant");
    } else if (iss !== issuer) throw new OidcError("bad_iss", "the ID token is from another issuer");
    if (tenants.length && !tenants.includes(tid)) throw new OidcError("bad_tenant", "this organisation's directory is not allowed to sign in (TRELLIS_SYNC_OIDC_TENANTS)");
    if (hd && String(c.hd || "").toLowerCase() !== hd) throw new OidcError("bad_hd", "this Google account is not in the allowed Workspace domain (TRELLIS_SYNC_OIDC_HOSTED_DOMAIN)");
  }
  /** GET a JSON document from the provider (https or loopback; 1 MB, 10 s). */
  async function getJson(url, init = {}) {
    if (!okUrl(url)) throw new OidcError("provider_url", "the identity provider's address must be https");
    let r;
    try { r = await doFetch(url, Object.assign({ redirect: "error", signal: AbortSignal.timeout(10000) }, init)); }
    catch (e) { throw new OidcError("provider_unreachable", "the identity provider could not be reached"); } // refused, unknown or silent alike
    const text = await r.text();
    if (text.length > 1024 * 1024) throw new OidcError("provider_answer", "the identity provider's answer is too large");
    let j; try { j = safeJsonParse(text); } catch (e) { j = null; }
    if (!r.ok || !j || typeof j !== "object") throw new OidcError("provider_answer", `the identity provider answered ${r.status}`);
    return j;
  }
  /** The discovery document (src/oidc-core.js; cached an hour): the configured issuer, or an Entra multi-tenant template
      (…/{tenantid}/v2.0) that fits it. */
  const provider = createProvider({ issuer, clock, getDoc: url => getJson(url), acceptIssuer: di => {
    const t = di.includes(TENANT_SLOT) && templateFits(di) ? di : null;
    if (di !== issuer && !t) return false;
    tmpl = t; return true;
  } });
  const discovery = provider.discovery;
  /** Verify a compact JWS ID token and its claims → the claims (form, alg, key, signature, then issuerOk, aud, time, nonce). */
  const verifyIdToken = async (token, nonce) => checkNonceAndSub(await provider.verifyJws(token, { clientId: config.oidcClientId, checkIssuer: issuerOk, what: "ID token" }), nonce);
  /** Begin a sign-in → {url (the provider's authorization URL), state, bind (the browser-binding cookie value)}. */
  async function start({ redirectUri }) {
    if (!enabled) throw new OidcError("disabled", "single sign-on is not configured");
    const d = await discovery();
    const { state, nonce, bind, challenge } = pending.begin(redirectUri);
    const u = new URL(d.authorization_endpoint);
    const q = { response_type: "code", client_id: config.oidcClientId, redirect_uri: redirectUri, scope: config.oidcScopes || "openid email profile", state, nonce, code_challenge: challenge, code_challenge_method: "S256" };
    if ((config.oidcRequireAcr || []).length) q.acr_values = config.oidcRequireAcr.join(" ");
    if (hd) q.hd = hd; // a hint for Google's account chooser; the ID token's hd claim is what is checked
    if (config.oidcClaims) q.claims = JSON.stringify(config.oidcClaims); // OpenID Connect Core 5.5 (TRELLIS_SYNC_OIDC_CLAIMS / a preset, src/int-suites.js)
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    return { url: u.toString(), state, bind };
  }
  /** Finish a sign-in (the provider redirected back with ?code&state) → {iss, sub, email, emailVerified, name}. */
  async function callback({ state, code, bind }) {
    if (!enabled) throw new OidcError("disabled", "single sign-on is not configured");
    const p = pending.take(state, bind);
    if (typeof code !== "string" || !code || code.length > 2048) throw new OidcError("bad_code", "the provider sent no code");
    const d = await discovery();
    const form = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: p.redirectUri, client_id: config.oidcClientId, code_verifier: p.verifier });
    if (config.oidcClientSecret) form.set("client_secret", config.oidcClientSecret);
    const tok = await getJson(d.token_endpoint, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form.toString() });
    const c = await verifyIdToken(tok.id_token, p.nonce);
    const allowed = (config.oidcAllowed || []).map(s => String(s).trim()).filter(Boolean);
    const email = typeof c.email === "string" ? c.email.toLowerCase() : null;
    const okOid = typeof c.oid === "string" && GUID_RE.test(String(c.tid || "").toLowerCase()) && allowed.map(s => s.toLowerCase()).includes(c.oid.toLowerCase()); // an Entra object id, once issuerOk checked the tenant
    const okSub = allowed.includes(c.sub) || okOid, okMail = !!email && c.email_verified === true && allowed.map(s => s.toLowerCase()).includes(email);
    if (!okSub && !okMail) throw new OidcError("not_allowed", "this account is not on the server's list of administrators (TRELLIS_SYNC_OIDC_ALLOWED)");
    const amr = Array.isArray(c.amr) ? c.amr.filter(x => typeof x === "string").slice(0, 20).map(x => x.slice(0, 40)) : [];
    const acr = typeof c.acr === "string" ? c.acr.slice(0, 200) : null;
    return { iss: dropTrailingSlash(String(c.iss || issuer)), tid: typeof c.tid === "string" ? c.tid.toLowerCase() : null, hd: typeof c.hd === "string" ? c.hd.toLowerCase() : null, sub: c.sub, email, emailVerified: c.email_verified === true, name: typeof c.name === "string" ? c.name.slice(0, 80) : null, amr, acr };
  }
  return { enabled, issuer, start, callback, verifyIdToken, _pending: pending.map };
}

/**
 * Whether a verified sign-in {amr, acr} meets the configured requirements → null when it does, else "amr" or "acr".
 * config: {oidcRequireAmr, oidcRequireAcr}; phishingResistant: the server requires phishing-resistant MFA from this sign-in
 * (then, with neither list set, amr must include one of PR_AMR).
 */
function amrCheck(who, config, phishingResistant) {
  const amr = (who && who.amr) || [], acr = who && who.acr;
  const needAmr = (config.oidcRequireAmr || []).map(s => s.toLowerCase()), needAcr = config.oidcRequireAcr || [];
  const want = needAmr.length ? needAmr : !needAcr.length && phishingResistant ? PR_AMR : [];
  if (want.length && !amr.some(x => want.includes(String(x).toLowerCase()))) return "amr";
  if (needAcr.length && !needAcr.includes(acr)) return "acr";
  return null;
}

module.exports = { createOidc, OidcError, okUrl, amrCheck, PR_AMR };
