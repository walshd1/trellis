"use strict";
/**
 * Government identity providers for administrator single sign-on (docs/integrations/government-uk.md and
 * government-eu.md). A drop-in for src/oidc.js (same start / callback interface, used by src/admin.js) when
 * TRELLIS_SYNC_OIDC_PRESET or TRELLIS_SYNC_OIDC_CLIENT_AUTH=private_key_jwt is set; otherwise src/oidc.js runs unchanged.
 *
 * Adds what public-sector providers need, from their public OIDC documentation:
 *   - private_key_jwt client authentication (RFC 7523): a client assertion signed with the operator's RS256 or ES256 key
 *     (TRELLIS_SYNC_OIDC_PRIVATE_KEY_FILE or _PRIVATE_KEY, PEM), its public half published at /admin/oidc/jwks.json;
 *   - GOV.UK One Login's vectors of trust (`vtr`, default ["Cl.Cm"]; the ID token's `vot` must be one asked for);
 *   - the userinfo endpoint (JSON, or a signed JWT as FranceConnect answers), whose `sub` must equal the ID token's;
 *   - levels of assurance: acr / vot values mapped to eIDAS low / substantial / high (LOA_MAP, plus
 *     TRELLIS_SYNC_OIDC_LOA_MAP) and a minimum per deployment (TRELLIS_SYNC_OIDC_MIN_LOA), asked for with acr_values when
 *     the preset knows the value, and checked on the answer (an unknown or missing value counts as below any minimum);
 *   - OpenID Connect Back-Channel Logout 1.0: POST /admin/oidc/backchannel-logout with a logout_token (signature, iss, aud,
 *     iat, the back-channel event, no nonce, sub or sid, jti used once) ends the administrator sessions it names.
 * Same safety as src/oidc.js: state (one use, 10 minutes, bound to the browser by a cookie), nonce, PKCE S256, RS256 / ES256
 * only, the issuer must match discovery, https endpoints (http only on loopback), 60 s clock skew. Every request goes
 * through the SSRF-safe fetcher (src/safe-fetch.js); TRELLIS_SYNC_OIDC_ALLOW_HOSTS lets a broker on a private network
 * (Keycloak in front of BundID, SPID, CIE …) be reached. SAML is never parsed here: put a broker in front.
 *
 * createGovOidc({config, clock, fetchImpl}) → {enabled, issuer, preset, start, callback, verifyIdToken, backchannel,
 * jwks, extraRoute}. Tests: test/qd-gov-oidc.test.js (local fakes of One Login, EU Login and a Keycloak broker).
 */
const crypto = require("node:crypto");
const { safeJsonParse } = require("./security");
const { OidcError, okUrl } = require("./oidc");
const { createSafeFetch } = require("./safe-fetch");
const { readBody } = require("./http-util");

const STATE_TTL_MS = 10 * 60 * 1000, DISCOVERY_TTL_MS = 3600 * 1000, SKEW_S = 60, MAX_PENDING = 1000, LOGOUT_MAX_AGE_S = 600;
const KEY_TYPES = { RS256: "RSA", ES256: "EC" };
const LEVELS = ["low", "substantial", "high"];
const BCL_EVENT = "http://schemas.openid.net/event/backchannel-logout";
/** Known acr / vot values → eIDAS level (public documentation of each scheme; approximate where a scheme has no eIDAS
 *  notification, e.g. GOV.UK One Login's credential vectors). TRELLIS_SYNC_OIDC_LOA_MAP adds or overrides entries. */
const LOA_MAP = {
  "http://eidas.europa.eu/LoA/low": "low", "http://eidas.europa.eu/LoA/substantial": "substantial", "http://eidas.europa.eu/LoA/high": "high",
  eidas1: "low", eidas2: "substantial", eidas3: "high", // FranceConnect
  "https://www.spid.gov.it/SpidL1": "low", "https://www.spid.gov.it/SpidL2": "substantial", "https://www.spid.gov.it/SpidL3": "high", // SPID (through a broker)
  "STORK-QAA-Level-1": "low", "STORK-QAA-Level-2": "low", "STORK-QAA-Level-3": "substantial", "STORK-QAA-Level-4": "high", // BundID / Nutzerkonto Bund
  "https://ecas.ec.europa.eu/loa/basic": "low", "https://ecas.ec.europa.eu/loa/medium": "substantial", "https://ecas.ec.europa.eu/loa/high": "high", // EU Login
  Cl: "low", "Cl.Cm": "substantial", // GOV.UK One Login credential vectors (vot)
};
/** Provider presets: defaults only; every TRELLIS_SYNC_OIDC_* variable set by the operator wins. */
const PRESETS = {
  "govuk-one-login": { issuer: "https://oidc.account.gov.uk", clientAuth: "private_key_jwt", scopes: "openid email", vtr: ["Cl.Cm"], userinfo: true },
  "govuk-one-login-integration": { issuer: "https://oidc.integration.account.gov.uk", clientAuth: "private_key_jwt", scopes: "openid email", vtr: ["Cl.Cm"], userinfo: true },
  "eu-login": { issuer: "https://ecas.ec.europa.eu/cas/oauth2", clientAuth: "private_key_jwt", scopes: "openid email profile", userinfo: true, acr: { low: "https://ecas.ec.europa.eu/loa/basic", substantial: "https://ecas.ec.europa.eu/loa/medium", high: "https://ecas.ec.europa.eu/loa/high" } },
  "eu-login-acceptance": { issuer: "https://ecas.acceptance.ec.europa.eu/cas/oauth2", clientAuth: "private_key_jwt", scopes: "openid email profile", userinfo: true, acr: { low: "https://ecas.ec.europa.eu/loa/basic", substantial: "https://ecas.ec.europa.eu/loa/medium", high: "https://ecas.ec.europa.eu/loa/high" } },
  franceconnect: { issuer: "https://oidc.franceconnect.gouv.fr/api/v2", clientAuth: "client_secret_post", scopes: "openid email given_name family_name", userinfo: true, acr: { low: "eidas1", substantial: "eidas2", high: "eidas3" } },
  "franceconnect-integration": { issuer: "https://fcp-low.sbx.dev-franceconnect.fr/api/v2", clientAuth: "client_secret_post", scopes: "openid email given_name family_name", userinfo: true, acr: { low: "eidas1", substantial: "eidas2", high: "eidas3" } },
  // a Keycloak (or other OIDC) broker in front of a national scheme: BundID / Nutzerkonto Bund and the German eID
  // (online-Ausweis), SPID, CIE … The broker speaks SAML or the scheme's protocol; Trellis only speaks OIDC to the broker.
  "keycloak-broker": { clientAuth: "client_secret_post", scopes: "openid email profile", userinfo: true, acr: { low: "http://eidas.europa.eu/LoA/low", substantial: "http://eidas.europa.eu/LoA/substantial", high: "http://eidas.europa.eu/LoA/high" } },
  bundid: { clientAuth: "client_secret_post", scopes: "openid email profile", userinfo: true, acr: { low: "STORK-QAA-Level-1", substantial: "STORK-QAA-Level-3", high: "STORK-QAA-Level-4" } },
  "spid-cie-broker": { clientAuth: "client_secret_post", scopes: "openid email profile", userinfo: true, acr: { low: "https://www.spid.gov.it/SpidL1", substantial: "https://www.spid.gov.it/SpidL2", high: "https://www.spid.gov.it/SpidL3" } },
};

const b64u = buf => Buffer.from(buf).toString("base64url");
const rand = () => b64u(crypto.randomBytes(32));
const sha = s => crypto.createHash("sha256").update(String(s)).digest();
const sameSecret = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
/** "value=level, value2=level2" → {value: level}; unknown levels are refused at start-up. */
function parseLoaMap(list) {
  const out = {};
  for (const item of list || []) {
    const i = String(item).lastIndexOf("=");
    const k = i > 0 ? item.slice(0, i).trim() : "", v = i > 0 ? item.slice(i + 1).trim().toLowerCase() : "";
    if (!k || !LEVELS.includes(v)) throw new Error("TRELLIS_SYNC_OIDC_LOA_MAP entries look like <acr value>=low|substantial|high");
    out[k] = v;
  }
  return out;
}
/** The level of assurance a value stands for (null when unknown). */
function levelOf(value, extra = {}) {
  if (typeof value !== "string") return null;
  if (Object.hasOwn(extra, value)) return extra[value];
  return Object.hasOwn(LOA_MAP, value) ? LOA_MAP[value] : null;
}
const atLeast = (level, min) => !min || (LEVELS.includes(level) && LEVELS.indexOf(level) >= LEVELS.indexOf(min));

/** The operator's signing key: {key (private KeyObject), alg, kid, jwk (public)} or null. */
function loadSigningKey(pem, kidOverride) {
  if (!pem) return null;
  let key; try { key = crypto.createPrivateKey(pem); } catch (e) { throw new Error("TRELLIS_SYNC_OIDC_PRIVATE_KEY is not a PEM private key"); }
  const pub = crypto.createPublicKey(key).export({ format: "jwk" });
  let alg;
  if (pub.kty === "RSA") alg = "RS256";
  else if (pub.kty === "EC" && pub.crv === "P-256") alg = "ES256";
  else throw new Error("the OIDC signing key must be RSA (RS256) or EC P-256 (ES256)");
  // RFC 7638 thumbprint as the default key id
  const members = pub.kty === "RSA" ? { e: pub.e, kty: "RSA", n: pub.n } : { crv: pub.crv, kty: "EC", x: pub.x, y: pub.y };
  const kid = kidOverride || b64u(sha(JSON.stringify(members)));
  return { key, alg, kid, jwk: Object.assign({}, members, { kid, alg, use: "sig" }) };
}
/** A compact JWS signed with sk. */
function signJwt(sk, claims) {
  const head = b64u(JSON.stringify({ alg: sk.alg, typ: "JWT", kid: sk.kid }));
  const body = b64u(JSON.stringify(claims));
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), sk.alg === "ES256" ? { key: sk.key, dsaEncoding: "ieee-p1363" } : sk.key);
  return head + "." + body + "." + b64u(sig);
}

function createGovOidc({ config, clock = () => new Date(), fetchImpl = null }) {
  // a suite preset (keycloak, nextcloud, proconnect: src/int-suites.js) has already filled in its values; it brings no defaults here
  const preset = !config.oidcPreset || !Object.hasOwn(PRESETS, config.oidcPreset) ? {} : PRESETS[config.oidcPreset];
  const issuer = String(config.oidcIssuer || preset.issuer || "").replace(/\/+$/, "");
  const clientId = config.oidcClientId;
  const clientAuth = config.oidcClientAuth || preset.clientAuth || "client_secret_post";
  if (!["client_secret_post", "client_secret_basic", "private_key_jwt", "none"].includes(clientAuth)) throw new Error("TRELLIS_SYNC_OIDC_CLIENT_AUTH must be client_secret_post, client_secret_basic, private_key_jwt or none");
  const sk = loadSigningKey(config.oidcPrivateKey, config.oidcKeyId);
  if (clientAuth === "private_key_jwt" && issuer && clientId && !sk) throw new Error("private_key_jwt needs TRELLIS_SYNC_OIDC_PRIVATE_KEY_FILE (or TRELLIS_SYNC_OIDC_PRIVATE_KEY)");
  const vtr = config.oidcVtr && config.oidcVtr.length ? config.oidcVtr : preset.vtr || null;
  const extraLoa = parseLoaMap(config.oidcLoaMap);
  const minLoa = config.oidcMinLoa || null;
  if (minLoa && !LEVELS.includes(minLoa)) throw new Error("TRELLIS_SYNC_OIDC_MIN_LOA must be low, substantial or high");
  const useUserinfo = config.oidcUserinfo == null ? !!preset.userinfo : !!config.oidcUserinfo;
  const scopes = config.oidcScopesSet ? config.oidcScopes : preset.scopes || config.oidcScopes || "openid email profile";
  const enabled = !!(issuer && clientId);
  const safe = createSafeFetch({ allowHosts: config.oidcAllowHosts || [], allowEnv: "TRELLIS_SYNC_OIDC_ALLOW_HOSTS", redirect: "manual", timeoutMs: 10000, maxBytes: 1024 * 1024, agent: "TrellisSync-OIDC" });
  const doFetch = fetchImpl || safe.fetch;
  const pending = new Map();
  const seenJti = new Map(); // logout token jti → expiry (ms)
  let disc = null, discAt = 0, jwksDoc = null;

  async function getDoc(url, init = {}) {
    if (!okUrl(url)) throw new OidcError("provider_url", "the identity provider's address must be https");
    let r;
    try { r = await doFetch(url, Object.assign({ redirect: "manual", signal: AbortSignal.timeout(10000) }, init)); }
    catch (e) { throw new OidcError("provider_unreachable", "the identity provider could not be reached"); }
    const text = await r.text();
    if (text.length > 1024 * 1024) throw new OidcError("provider_answer", "the identity provider's answer is too large");
    const type = String((r.headers && r.headers.get && r.headers.get("content-type")) || "").toLowerCase();
    if (r.ok && type.startsWith("application/jwt")) return { jwt: text.trim() };
    let j = null; try { j = safeJsonParse(text); } catch (e) { j = null; }
    if (!r.ok || !j || typeof j !== "object") throw new OidcError("provider_answer", `the identity provider answered ${r.status}`);
    return j;
  }
  async function discovery() {
    if (disc && clock().getTime() - discAt < DISCOVERY_TTL_MS) return disc;
    const d = await getDoc(issuer + "/.well-known/openid-configuration");
    if (String(d.issuer || "").replace(/\/+$/, "") !== issuer) throw new OidcError("issuer_mismatch", "the discovery document names another issuer");
    for (const k of ["authorization_endpoint", "token_endpoint", "jwks_uri"]) if (!okUrl(d[k])) throw new OidcError("provider_url", `the discovery document's ${k} is missing or not https`);
    if (d.userinfo_endpoint && !okUrl(d.userinfo_endpoint)) throw new OidcError("provider_url", "the discovery document's userinfo_endpoint is not https");
    disc = d; discAt = clock().getTime(); jwksDoc = null;
    return d;
  }
  /** The provider key for a JWS header (refetching the JWKS once for an unknown kid). */
  async function providerKey(h) {
    const kty = KEY_TYPES[h.alg];
    const fits = k => k && k.kty === kty && (kty !== "EC" || k.crv === "P-256") && (!k.use || k.use === "sig") && (!k.alg || k.alg === h.alg) && (!h.kid || k.kid === h.kid);
    const from = doc => (doc && Array.isArray(doc.keys) ? doc.keys.filter(fits) : []);
    let keys = from(jwksDoc);
    if (keys.length !== 1) { jwksDoc = await getDoc((await discovery()).jwks_uri); keys = from(jwksDoc); }
    if (keys.length !== 1) throw new OidcError("unknown_key", "no unique signing key for the token");
    try { return crypto.createPublicKey({ key: keys[0], format: "jwk" }); } catch (e) { throw new OidcError("unknown_key", "the provider's signing key could not be read"); }
  }
  /** Verify a JWS from the provider → claims (signature, iss, aud / azp, exp, iat, nbf). opts: {requireExp}. */
  async function verifyJws(token, { requireExp = true } = {}) {
    const parts = String(token || "").split(".");
    if (parts.length !== 3 || parts.some(x => !x || !/^[A-Za-z0-9_-]+$/.test(x))) throw new OidcError("bad_token", "the token is not a compact JWS");
    let h = null, c = null;
    try { h = safeJsonParse(Buffer.from(parts[0], "base64url").toString("utf8")); c = safeJsonParse(Buffer.from(parts[1], "base64url").toString("utf8")); } catch (e) { h = null; }
    if (!h || !c || typeof c !== "object" || Array.isArray(c) || !Object.hasOwn(KEY_TYPES, h.alg)) throw new OidcError("bad_alg", "the token must be signed with RS256 or ES256");
    const key = await providerKey(h);
    const ok = crypto.verify("sha256", Buffer.from(parts[0] + "." + parts[1]), h.alg === "ES256" ? { key, dsaEncoding: "ieee-p1363" } : key, Buffer.from(parts[2], "base64url"));
    if (!ok) throw new OidcError("bad_signature", "the token's signature does not verify");
    const now = Math.floor(clock().getTime() / 1000);
    if (String(c.iss || "").replace(/\/+$/, "") !== issuer) throw new OidcError("bad_iss", "the token is from another issuer");
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (!aud.includes(clientId)) throw new OidcError("bad_aud", "the token is for another client");
    if (aud.length > 1 && c.azp !== clientId) throw new OidcError("bad_aud", "the token's authorized party is another client");
    if (requireExp && (!Number.isFinite(c.exp) || c.exp + SKEW_S <= now)) throw new OidcError("expired", "the token has expired");
    if (Number.isFinite(c.iat) && c.iat - SKEW_S > now) throw new OidcError("bad_iat", "the token is issued in the future");
    if (Number.isFinite(c.nbf) && c.nbf - SKEW_S > now) throw new OidcError("bad_iat", "the token is not valid yet");
    return c;
  }
  async function verifyIdToken(token, nonce) {
    const c = await verifyJws(token);
    if (typeof c.nonce !== "string" || !sameSecret(c.nonce, nonce)) throw new OidcError("bad_nonce", "the ID token's nonce does not match this sign-in");
    if (typeof c.sub !== "string" || !c.sub) throw new OidcError("bad_token", "the ID token has no subject");
    return c;
  }
  function sweep() {
    const t = clock().getTime();
    for (const [k, v] of pending) if (t - v.at > STATE_TTL_MS) pending.delete(k);
    while (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value);
    for (const [k, exp] of seenJti) if (exp < t) seenJti.delete(k);
  }
  /** acr_values to ask for: the operator's list (TRELLIS_SYNC_OIDC_REQUIRE_ACR), else the preset's value for the minimum. */
  function acrValues() {
    if ((config.oidcRequireAcr || []).length) return config.oidcRequireAcr.join(" ");
    return minLoa && preset.acr && preset.acr[minLoa] ? preset.acr[minLoa] : null;
  }
  async function start({ redirectUri }) {
    if (!enabled) throw new OidcError("disabled", "single sign-on is not configured");
    const d = await discovery(); sweep();
    const state = rand(), nonce = rand(), verifier = rand(), bind = rand();
    pending.set(state, { nonce, verifier, bindHash: sha(bind).toString("hex"), at: clock().getTime(), redirectUri });
    const u = new URL(d.authorization_endpoint);
    const q = { response_type: "code", client_id: clientId, redirect_uri: redirectUri, scope: scopes, state, nonce, code_challenge: b64u(sha(verifier)), code_challenge_method: "S256" };
    if (vtr) q.vtr = JSON.stringify(vtr);
    const acr = acrValues(); if (acr) q.acr_values = acr;
    if (config.oidcUiLocales) q.ui_locales = config.oidcUiLocales;
    if (config.oidcClaims) q.claims = JSON.stringify(config.oidcClaims); // TRELLIS_SYNC_OIDC_CLAIMS (src/int-suites.js)
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    return { url: u.toString(), state, bind };
  }
  /** The token request's client authentication → {headers, form fields}. */
  function clientAuthFor(tokenEndpoint) {
    if (clientAuth === "private_key_jwt") {
      const now = Math.floor(clock().getTime() / 1000);
      return { headers: {}, form: { client_id: clientId, client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", client_assertion: signJwt(sk, { iss: clientId, sub: clientId, aud: tokenEndpoint, jti: rand(), iat: now, exp: now + 300 }) } };
    }
    if (clientAuth === "client_secret_basic" && config.oidcClientSecret) return { headers: { Authorization: "Basic " + Buffer.from(encodeURIComponent(clientId) + ":" + encodeURIComponent(config.oidcClientSecret)).toString("base64") }, form: {} };
    return { headers: {}, form: Object.assign({ client_id: clientId }, clientAuth === "client_secret_post" && config.oidcClientSecret ? { client_secret: config.oidcClientSecret } : {}) };
  }
  async function userinfo(d, accessToken, sub) {
    if (!useUserinfo || !d.userinfo_endpoint || typeof accessToken !== "string" || !accessToken) return {};
    const r = await getDoc(d.userinfo_endpoint, { headers: { Authorization: "Bearer " + accessToken, Accept: "application/json, application/jwt" } });
    const info = r.jwt ? await verifyJws(r.jwt, { requireExp: false }) : r;
    if (info.sub !== sub) throw new OidcError("userinfo_mismatch", "the userinfo answer is about another person");
    return info;
  }
  async function callback({ state, code, bind }) {
    if (!enabled) throw new OidcError("disabled", "single sign-on is not configured");
    const p = typeof state === "string" ? pending.get(state) : null;
    if (!p) throw new OidcError("bad_state", "this sign-in is unknown or was already used; start again");
    pending.delete(state);
    if (clock().getTime() - p.at > STATE_TTL_MS) throw new OidcError("bad_state", "this sign-in took too long; start again");
    if (!crypto.timingSafeEqual(Buffer.from(sha(String(bind || "")).toString("hex")), Buffer.from(p.bindHash))) throw new OidcError("bad_state", "this sign-in was started in another browser");
    if (typeof code !== "string" || !code || code.length > 2048) throw new OidcError("bad_code", "the provider sent no code");
    const d = await discovery();
    const auth = clientAuthFor(d.token_endpoint);
    const form = new URLSearchParams(Object.assign({ grant_type: "authorization_code", code, redirect_uri: p.redirectUri, code_verifier: p.verifier }, auth.form));
    const tok = await getDoc(d.token_endpoint, { method: "POST", headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, auth.headers), body: form.toString() });
    const c = await verifyIdToken(tok.id_token, p.nonce);
    if (vtr && !vtr.includes(c.vot)) throw new OidcError("bad_vot", "the provider did not sign you in with the level of confidence asked for (vot)");
    const info = await userinfo(d, tok.access_token, c.sub);
    const acr = typeof c.acr === "string" ? c.acr.slice(0, 200) : null;
    const loa = levelOf(acr, extraLoa) || levelOf(c.vot, extraLoa);
    if (!atLeast(loa, minLoa)) throw new OidcError("loa_too_low", `this server needs the level of assurance "${minLoa}" or higher; the provider reported ${acr || c.vot ? `"${acr || c.vot}"` : "none"}`);
    const email = typeof (info.email || c.email) === "string" ? String(info.email || c.email).toLowerCase() : null;
    const emailVerified = (info.email ? info.email_verified : c.email_verified) === true;
    const allowed = (config.oidcAllowed || []).map(s => String(s).trim()).filter(Boolean);
    const okSub = allowed.includes(c.sub), okMail = !!email && emailVerified && allowed.map(s => s.toLowerCase()).includes(email);
    if (!okSub && !okMail) throw new OidcError("not_allowed", "this account is not on the server's list of administrators (TRELLIS_SYNC_OIDC_ALLOWED)");
    const amr = Array.isArray(c.amr) ? c.amr.filter(x => typeof x === "string").slice(0, 20).map(x => x.slice(0, 40)) : [];
    const name = [info.given_name, info.family_name].filter(x => typeof x === "string").join(" ") || (typeof (info.name || c.name) === "string" ? info.name || c.name : null);
    return { iss: issuer, sub: c.sub, email, emailVerified, name: name ? String(name).slice(0, 80) : null, amr, acr, loa, vot: typeof c.vot === "string" ? c.vot : null, sid: typeof c.sid === "string" ? c.sid.slice(0, 200) : null };
  }
  /** Verify a back-channel logout token → {iss, sub, sid}. */
  async function backchannel(token) {
    if (!enabled) throw new OidcError("disabled", "single sign-on is not configured");
    const c = await verifyJws(token, { requireExp: false });
    const now = Math.floor(clock().getTime() / 1000);
    if (!Number.isFinite(c.iat) || Math.abs(now - c.iat) > LOGOUT_MAX_AGE_S) throw new OidcError("bad_iat", "the logout token is too old");
    if (!c.events || typeof c.events !== "object" || !c.events[BCL_EVENT] || typeof c.events[BCL_EVENT] !== "object") throw new OidcError("bad_token", "not a back-channel logout token");
    if (Object.hasOwn(c, "nonce")) throw new OidcError("bad_token", "a logout token must not carry a nonce");
    const sub = typeof c.sub === "string" && c.sub ? c.sub : null, sid = typeof c.sid === "string" && c.sid ? c.sid : null;
    if (!sub && !sid) throw new OidcError("bad_token", "the logout token names no subject or session");
    if (typeof c.jti !== "string" || !c.jti || c.jti.length > 200) throw new OidcError("bad_token", "the logout token has no jti");
    sweep();
    if (seenJti.has(c.jti)) throw new OidcError("replayed", "this logout token was already used");
    seenJti.set(c.jti, clock().getTime() + 2 * LOGOUT_MAX_AGE_S * 1000);
    return { iss: issuer, sub, sid };
  }
  /** The public signing key as a JWKS (register its address, /admin/oidc/jwks.json, with the provider). */
  const jwks = () => ({ keys: sk ? [sk.jwk] : [] });
  /**
   * /admin/oidc/jwks.json and /admin/oidc/backchannel-logout for src/admin.js → true when answered. ctx: {send, audit,
   * endSessions(match(idp) → bool) → count}. The logout answer is 200 with no body, 400 {error} when the token is refused.
   */
  async function extraRoute(req, res, p, { send, audit, endSessions }) {
    if (p === "/admin/oidc/jwks.json") {
      if (req.method !== "GET" && req.method !== "HEAD") { send(res, 405, { error: "method not allowed" }, { Allow: "GET" }); return true; }
      send(res, 200, jwks(), { "Content-Type": "application/jwk-set+json", "Cache-Control": "public, max-age=300" }); return true;
    }
    if (p !== "/admin/oidc/backchannel-logout") return false;
    if (req.method !== "POST") { send(res, 405, { error: "method not allowed" }, { Allow: "POST" }); return true; }
    const raw = (await readBody(req, 64 * 1024)).toString("utf8");
    const token = new URLSearchParams(raw).get("logout_token");
    let who;
    try { who = await backchannel(token); }
    catch (e) { audit("admin.signout", { result: "fail", via: "oidc-backchannel", reason: e.code || "error" }); send(res, 400, { error: "invalid_request", error_description: e.code || "invalid logout token" }, { "Cache-Control": "no-store" }); return true; }
    const n = await endSessions(idp => !!idp && idp.iss === who.iss && (who.sid ? idp.sid === who.sid : idp.sub === who.sub));
    audit("admin.signout", { result: "ok", via: "oidc-backchannel", count: n });
    send(res, 200, "", { "Cache-Control": "no-store" }); return true;
  }
  return { enabled, issuer, preset: config.oidcPreset || null, minLoa, start, callback, verifyIdToken, backchannel, jwks, extraRoute, _pending: pending };
}

/** Whether the gov client should replace src/oidc.js for this config. */
const wantsGovOidc = config => !!((config.oidcPreset && Object.hasOwn(PRESETS, config.oidcPreset)) || config.oidcClientAuth || config.oidcPrivateKey || (config.oidcVtr && config.oidcVtr.length) || config.oidcMinLoa);

module.exports = { createGovOidc, wantsGovOidc, PRESETS, LOA_MAP, levelOf, parseLoaMap, signJwt, loadSigningKey };
