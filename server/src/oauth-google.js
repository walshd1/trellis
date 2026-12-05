"use strict";
/**
 * Google OAuth token exchange for the web page's two-way calendar sync (app js/calendar/google-calendar.js).
 *
 * Google's token endpoint asks Web-application clients for their client secret even with PKCE, and a secret can't live in a
 * web page. This server keeps it (TRELLIS_SYNC_GOOGLE_CLIENT_ID + TRELLIS_SYNC_GOOGLE_CLIENT_SECRET) and the page sends its
 * authorization code (with its PKCE verifier) or its refresh token here instead of to Google:
 *
 *   POST /v1/oauth/google/token   (full sync tokens only; form-encoded or JSON, like Google's own endpoint)
 *     grant_type=authorization_code, code, code_verifier, redirect_uri[, client_id]
 *     grant_type=refresh_token, refresh_token[, client_id]
 *   → Google's answer, limited to access_token, expires_in, refresh_token, token_type and scope (errors: its error and
 *     error_description, with its status). 501 when the server has no client configured; 400 for another client_id.
 *
 * The server is a stateless relay: it stores no Google token, and the tokens stay on the device (the page's vault). Only the
 * configured token URL is ever contacted (TRELLIS_SYNC_GOOGLE_TOKEN_URL, default https://oauth2.googleapis.com/token; tests
 * point it at a local fake), through the SSRF-safe fetcher with that one host allowed.
 */
const { readBody, send, HttpError } = require("./http-util");
const { safeJsonParse } = require("./security");
const { createSafeFetch } = require("./safe-fetch");

const KEEP = ["access_token", "expires_in", "refresh_token", "token_type", "scope"];

/** createOAuthGoogle({config, fetchImpl?}) → {route(req, res, {seg, M, auth}), configured()} */
function createOAuthGoogle({ config, fetchImpl = null }) {
  const configured = () => !!(config.googleClientId && config.googleClientSecret);
  let host = ""; try { host = new URL(config.googleTokenUrl).hostname; } catch { host = ""; }
  const safe = createSafeFetch({ allowHosts: host ? [host] : [], redirect: "error", timeoutMs: 15000, maxBytes: 64 * 1024, agent: "TrellisSync-OAuth/1" });
  const doFetch = fetchImpl || safe.fetch;
  /** The request's fields: form-encoded (as GX.exchangeCode sends) or a JSON object. */
  async function fields(req) {
    const buf = await readBody(req, 16 * 1024); const text = buf.toString("utf8");
    if (/json/i.test(String(req.headers["content-type"] || ""))) { let j; try { j = safeJsonParse(text || "{}", { maxDepth: 4 }); } catch { throw new HttpError(400, "invalid JSON body"); } return j && typeof j === "object" ? j : {}; }
    return Object.fromEntries(new URLSearchParams(text));
  }
  /** Relay one token request to Google with the client secret added; only the grant fields the page may send pass on. */
  async function token(req, res) {
    if (!configured()) throw new HttpError(501, "Google sign-in isn't set up on this server (set TRELLIS_SYNC_GOOGLE_CLIENT_ID and TRELLIS_SYNC_GOOGLE_CLIENT_SECRET)");
    const f = await fields(req);
    const str = k => (typeof f[k] === "string" ? f[k].trim() : "");
    if (str("client_id") && str("client_id") !== config.googleClientId) throw new HttpError(400, "this server signs in with another Google OAuth client ID; use the one in its TRELLIS_SYNC_GOOGLE_CLIENT_ID");
    const out = new URLSearchParams({ client_id: config.googleClientId, client_secret: config.googleClientSecret });
    const g = str("grant_type");
    if (g === "authorization_code") {
      if (!str("code") || !str("code_verifier") || !str("redirect_uri")) throw new HttpError(400, "send code, code_verifier and redirect_uri");
      for (const k of ["grant_type", "code", "code_verifier", "redirect_uri"]) out.set(k, str(k).slice(0, 2048));
    } else if (g === "refresh_token") {
      if (!str("refresh_token")) throw new HttpError(400, "send refresh_token");
      out.set("grant_type", g); out.set("refresh_token", str("refresh_token").slice(0, 2048));
    } else throw new HttpError(400, "grant_type must be authorization_code or refresh_token");
    let r, text;
    try { r = await doFetch(config.googleTokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: out.toString() }); text = await r.text(); }
    catch { throw new HttpError(502, "Google's token endpoint couldn't be reached"); }
    let j = null; try { j = safeJsonParse(text || "{}", { maxDepth: 8 }); } catch { j = null; }
    if (!j || typeof j !== "object") throw new HttpError(502, "Google's token endpoint gave an unreadable answer");
    // an error text that quotes the request (a proxy, a misconfigured token URL) never carries the secret back (e-sec ESEC-05)
    const clean = (v, n) => String(v || "").split(config.googleClientSecret).join("[secret]").slice(0, n);
    if (!r.ok) return send(res, r.status >= 400 && r.status < 500 ? r.status : 502, { error: clean(j.error || "token_error", 100), error_description: clean(j.error_description, 300) }, { "Cache-Control": "no-store" });
    const keep = {}; for (const k of KEEP) if (j[k] != null) keep[k] = j[k];
    if (!keep.access_token) throw new HttpError(502, "Google's token endpoint returned no access token");
    return send(res, 200, keep, { "Cache-Control": "no-store", Pragma: "no-cache" });
  }
  /** /v1/oauth/… routes (the caller has checked the token is a full sync token). */
  async function route(req, res, { seg, M }) {
    if (seg[1] === "google" && seg[2] === "token" && seg.length === 3) { if (M !== "POST") throw new HttpError(405, "method not allowed"); return token(req, res); }
    if (seg[1] === "google" && seg.length === 2 && M === "GET") return send(res, 200, { configured: configured(), clientId: configured() ? config.googleClientId : null });
    throw new HttpError(404, "not found");
  }
  return { route, configured };
}

module.exports = { createOAuthGoogle };
