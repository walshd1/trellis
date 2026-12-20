"use strict";
/**
 * The part of administrator single sign-on that both OpenID Connect clients share (clean code audit EXT-05 step 3):
 * src/oidc.js (any provider, with the Entra tenant and Google hosted-domain rules) and src/int-gov-oidc.js (government
 * providers: private_key_jwt, levels of assurance, back-channel logout). Each client keeps its own claim rules and its
 * own HTTP call; what a well-formed token is, which key verifies it and how a sign-in is remembered is written once here.
 *
 *  - OidcError {code}, okUrl(u) (https, or http on a loopback host), b64u, rand (256 random bits), the time constants.
 *  - createPending(clock) → {begin(redirectUri), take(state, bind), sweep(), map}: a sign-in's state (one use,
 *    STATE_TTL_MS, at most MAX_PENDING kept), its nonce, PKCE verifier and S256 challenge, and the browser binding (the
 *    SHA-256 of a cookie value, compared in constant time).
 *  - createProvider({issuer, clock, getDoc, acceptIssuer, extraCheck}) → {discovery(), keyFor(header), verifyJws(token,
 *    opts)}: the discovery document (its issuer accepted by acceptIssuer, the authorization, token and JWKS endpoints
 *    https; cached DISCOVERY_TTL_MS), the JWKS cache (fetched again once unless exactly one key fits the token's alg,
 *    curve, use and kid), and the JWS check, in this order: three non-empty base64url parts, a JSON object as claims,
 *    alg RS256 or ES256 (never none or HMAC), the key, the signature, then checkIssuer(claims) (the client's own rule),
 *    aud (and azp when there are several audiences), exp (unless requireExp is false), iat and nbf with SKEW_S of skew.
 *
 * Loaded by: src/oidc.js, src/int-gov-oidc.js. Tests: server/test/oidc-tokens.test.js (OT-01 to OT-04, the same table
 * against both clients), test/admin-oidc.test.js, test/admin-oidc-providers.test.js, test/gov-oidc.test.js, test/admin-webauthn.test.js.
 */
const crypto = require("node:crypto");
const { safeJsonParse } = require("./security");

const STATE_TTL_MS = 10 * 60 * 1000, DISCOVERY_TTL_MS = 60 * 60 * 1000, SKEW_S = 60, MAX_PENDING = 1000;
const ALGS = { RS256: { kty: "RSA" }, ES256: { kty: "EC", crv: "P-256" } };

class OidcError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
const b64u = buf => Buffer.from(buf).toString("base64url");
const rand = () => b64u(crypto.randomBytes(32));
const sha = s => crypto.createHash("sha256").update(String(s)).digest();
/** A provider address this server may talk to: https, or http on a loopback host. */
function okUrl(u) {
  let x; try { x = new URL(u); } catch (e) { return false; }
  return x.protocol === "https:" || (x.protocol === "http:" && /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(x.hostname));
}

/** Sign-ins in progress, in memory: state → {nonce, verifier, bindHash, at, redirectUri}. */
function createPending(clock) {
  const map = new Map();
  /** Drop expired sign-ins (and the oldest past MAX_PENDING). */
  function sweep() {
    const t = clock().getTime();
    for (const [k, v] of map) if (t - v.at > STATE_TTL_MS) map.delete(k);
    while (map.size >= MAX_PENDING) map.delete(map.keys().next().value);
  }
  /** A new sign-in → {state, nonce, bind, challenge} (the verifier stays here). */
  function begin(redirectUri) {
    sweep();
    const state = rand(), nonce = rand(), verifier = rand(), bind = rand();
    map.set(state, { nonce, verifier, bindHash: sha(bind).toString("hex"), at: clock().getTime(), redirectUri });
    return { state, nonce, bind, challenge: b64u(sha(verifier)) };
  }
  /** The sign-in for state, once, if it is recent and was started in this browser → {nonce, verifier, redirectUri}. */
  function take(state, bind) {
    const p = typeof state === "string" ? map.get(state) : null;
    if (!p) throw new OidcError("bad_state", "this sign-in is unknown or was already used; start again");
    map.delete(state);
    if (clock().getTime() - p.at > STATE_TTL_MS) throw new OidcError("bad_state", "this sign-in took too long; start again");
    if (!crypto.timingSafeEqual(Buffer.from(sha(String(bind || "")).toString("hex")), Buffer.from(p.bindHash))) throw new OidcError("bad_state", "this sign-in was started in another browser");
    return p;
  }
  return { begin, take, sweep, map };
}

/**
 * The provider: discovery, keys and the JWS check. getDoc(url) → the parsed JSON document (the client's own HTTP call);
 * acceptIssuer(issuer of the discovery document) → whether it is this provider (default: equal to the configured one);
 * extraCheck(document) throws for a document the client also refuses.
 */
function createProvider({ issuer, clock, getDoc, acceptIssuer = di => di === issuer, extraCheck = null }) {
  let disc = null, discAt = 0, jwks = null;
  /** The discovery document (cached DISCOVERY_TTL_MS). */
  async function discovery() {
    if (disc && clock().getTime() - discAt < DISCOVERY_TTL_MS) return disc;
    const d = await getDoc(issuer + "/.well-known/openid-configuration");
    if (!acceptIssuer(String(d.issuer || "").replace(/\/+$/, ""))) throw new OidcError("issuer_mismatch", "the discovery document names another issuer");
    for (const k of ["authorization_endpoint", "token_endpoint", "jwks_uri"]) if (!okUrl(d[k])) throw new OidcError("provider_url", `the discovery document's ${k} is missing or not https`);
    if (extraCheck) extraCheck(d);
    disc = d; discAt = clock().getTime(); jwks = null;
    return d;
  }
  /** The signing key for header {alg, kid}: from the cached JWKS, fetched again once unless exactly one key fits. */
  async function keyFor(h) {
    const want = ALGS[h.alg];
    const fits = k => k && k.kty === want.kty && (!want.crv || k.crv === want.crv) && (!k.use || k.use === "sig") && (!k.alg || k.alg === h.alg) && (!h.kid || k.kid === h.kid);
    const pick = doc => (doc && Array.isArray(doc.keys) ? doc.keys.filter(fits) : []);
    let found = pick(jwks);
    if (found.length !== 1) { jwks = await getDoc((await discovery()).jwks_uri); found = pick(jwks); }
    if (found.length !== 1) throw new OidcError("unknown_key", "no unique signing key for the token");
    try { return crypto.createPublicKey({ key: found[0], format: "jwk" }); } catch (e) { throw new OidcError("unknown_key", "the provider's signing key could not be read"); }
  }
  /** Verify a compact JWS from the provider → its claims. opts: {clientId, checkIssuer(claims), requireExp, what}. */
  async function verifyJws(token, { clientId, checkIssuer, requireExp = true, what = "token" }) {
    const parts = String(token || "").split(".");
    if (parts.length !== 3 || parts.some(x => !x || !/^[A-Za-z0-9_-]+$/.test(x))) throw new OidcError("bad_token", `the ${what} is not a compact JWS`);
    let h = null, c = null;
    try { h = safeJsonParse(Buffer.from(parts[0], "base64url").toString("utf8")); c = safeJsonParse(Buffer.from(parts[1], "base64url").toString("utf8")); } catch (e) { h = null; }
    if (!h || !c || typeof c !== "object" || Array.isArray(c) || !Object.hasOwn(ALGS, h.alg)) throw new OidcError("bad_alg", `the ${what} must be signed with RS256 or ES256`);
    const key = await keyFor(h);
    const ok = crypto.verify("sha256", Buffer.from(parts[0] + "." + parts[1]), h.alg === "ES256" ? { key, dsaEncoding: "ieee-p1363" } : key, Buffer.from(parts[2], "base64url"));
    if (!ok) throw new OidcError("bad_signature", `the ${what}'s signature does not verify`);
    const now = Math.floor(clock().getTime() / 1000);
    checkIssuer(c);
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (!aud.includes(clientId)) throw new OidcError("bad_aud", `the ${what} is for another client`);
    if (aud.length > 1 && c.azp !== clientId) throw new OidcError("bad_aud", `the ${what}'s authorized party is another client`);
    if (requireExp && (!Number.isFinite(c.exp) || c.exp + SKEW_S <= now)) throw new OidcError("expired", `the ${what} has expired`);
    if (Number.isFinite(c.iat) && c.iat - SKEW_S > now) throw new OidcError("bad_iat", `the ${what} is issued in the future`);
    if (Number.isFinite(c.nbf) && c.nbf - SKEW_S > now) throw new OidcError("bad_iat", `the ${what} is not valid yet`);
    return c;
  }
  return { discovery, keyFor, verifyJws };
}

/** The ID token's nonce and subject, after verifyJws: the nonce compared in constant time. */
function checkNonceAndSub(c, nonce) {
  if (typeof c.nonce !== "string" || !crypto.timingSafeEqual(sha(c.nonce), sha(nonce))) throw new OidcError("bad_nonce", "the ID token's nonce does not match this sign-in");
  if (typeof c.sub !== "string" || !c.sub) throw new OidcError("bad_token", "the ID token has no subject");
  return c;
}

module.exports = { OidcError, okUrl, b64u, rand, sha, createPending, createProvider, checkNonceAndSub, STATE_TTL_MS, DISCOVERY_TTL_MS, SKEW_S, MAX_PENDING, ALGS };
