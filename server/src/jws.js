"use strict";
/**
 * Compact JWS (RFC 7515) for the server: the one file that uses the `jose` package (MIT, pinned in package.json and
 * package-lock.json; THIRD_PARTY_NOTICES.md). The token form, the header, the algorithm rules, key import and the
 * signature are jose's; which algorithms a caller accepts, how its key is found and what its claims must say stay with
 * the caller. Nothing here fetches anything.
 *
 *   sign(claims, key, {alg, typ = "JWT", kid}) → "h.p.s"   key: a KeyObject, or the secret's bytes for HS256
 *   verify(token, key, algs) → {header, claims}            throws JwsError: code "form" (not a compact JWS, or its
 *     payload is not a JSON object), "header", "alg" (an algorithm outside algs; "none" is never accepted), "signature"
 *   header(token) → the protected header, unverified (to choose a key), or throws JwsError "form" (not three
 *     base64url parts) or "header" (the first part is not a JSON object naming an algorithm)
 *   keyFromJwk(jwk, alg) → a public key for verify, or throws JwsError "key"
 *
 * Loaded by src/oidc-core.js (provider tokens), src/int-gov-oidc.js (client assertions), src/int-gov-notify.js
 * (the Notify bearer token) and src/webpush.js (VAPID). Tests: test/jws.test.js, and each caller's own suite.
 */
const jose = require("jose");
const { safeJsonParse } = require("./security");

class JwsError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
const FORM = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const text = new TextEncoder();

/** A compact JWS over JSON.stringify(claims). */
async function sign(claims, key, { alg, typ = "JWT", kid } = {}) {
  const head = Object.assign({ alg, typ }, kid ? { kid } : {});
  return new jose.CompactSign(text.encode(JSON.stringify(claims))).setProtectedHeader(head).sign(typeof key === "string" ? text.encode(key) : key);
}
/** The protected header of a compact JWS, before any check of its signature. */
function header(token) {
  if (!FORM.test(String(token || ""))) throw new JwsError("form", "not a compact JWS");
  let h; try { h = jose.decodeProtectedHeader(String(token)); } catch (e) { h = null; }
  if (!h || typeof h.alg !== "string") throw new JwsError("header", "the token's header is not JSON with an algorithm");
  return h;
}
async function keyFromJwk(jwk, alg) {
  try { return await jose.importJWK(jwk, alg); } catch (e) { throw new JwsError("key", "the key could not be read"); }
}
/** Check the token's signature with key, accepting only the algorithms in algs → {header, claims (a JSON object)}. */
async function verify(token, key, algs) {
  const h = header(token);
  if (!algs.includes(h.alg)) throw new JwsError("alg", "the token's algorithm is not accepted");
  let r;
  try { r = await jose.compactVerify(String(token), key, { algorithms: algs }); }
  catch (e) { throw new JwsError(e && e.code === "ERR_JOSE_ALG_NOT_ALLOWED" ? "alg" : e && e.code === "ERR_JWS_INVALID" ? "form" : "signature", "the token does not verify"); }
  let claims = null; try { claims = safeJsonParse(Buffer.from(r.payload).toString("utf8"), { maxDepth: 16 }); } catch (e) { claims = null; }
  if (!claims || typeof claims !== "object" || Array.isArray(claims)) throw new JwsError("form", "the token's payload is not a JSON object");
  return { header: r.protectedHeader, claims };
}

module.exports = { JwsError, sign, verify, header, keyFromJwk };
