/* A local fake of Google's OAuth 2.0 endpoints and the Calendar API v3 events collection, for tests only (no real accounts,
 * no real credentials). Follows the published behaviour the client relies on:
 *   GET  /o/oauth2/v2/auth   → 302 to redirect_uri with ?code&state (PKCE S256 challenge required)
 *   POST /token              → authorization_code (checks code_verifier against the challenge, redirect_uri, client_id and,
 *                              with requireSecret, client_secret — as Google does for Web clients) and refresh_token grants
 *   /calendar/v3/calendars/<id>/events[/<eventId>]  GET (timeMin / timeMax / singleEvents / pageToken / maxResults), POST,
 *                              PATCH, DELETE with a Bearer access token (401 when unknown or expired)
 * Every answer carries permissive CORS headers so a page served from file:// can call it.
 * createFakeGoogle({clientId, clientSecret, requireSecret, pageSize}) → Promise<{base, state, close, expireTokens}>. */
"use strict";
const http = require("node:http");
const crypto = require("node:crypto");

const b64url = buf => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** Start the fake on 127.0.0.1 (a random port). state: {codes, access, refresh, events (Map), calls, n}. */
function createFakeGoogle(o = {}) {
  const clientId = o.clientId || "fake-client.apps.googleusercontent.com";
  const state = { codes: new Map(), access: new Map(), refresh: new Map(), events: new Map(), calls: [], n: 0, pageSize: o.pageSize || 250, now: () => Date.now() };
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS" };
  const send = (res, status, body, extra) => { res.writeHead(status, Object.assign({ "Content-Type": "application/json" }, cors, extra || {})); res.end(body === undefined ? "" : JSON.stringify(body)); };
  const startOf = e => { const s = e.start || {}; return s.date ? new Date(s.date + "T00:00:00") : new Date(s.dateTime); };
  const server = http.createServer((req, res) => {
    let raw = ""; req.on("data", c => { raw += c; }); req.on("end", () => {
      const u = new URL(req.url, "http://x"); state.calls.push({ method: req.method, path: u.pathname, search: u.search, auth: req.headers.authorization || "", body: raw });
      if (req.method === "OPTIONS") return send(res, 204);
      if (u.pathname === "/o/oauth2/v2/auth" && req.method === "GET") {
        const q = u.searchParams;
        if (q.get("client_id") !== clientId) return send(res, 401, { error: "invalid_client" });
        if (q.get("response_type") !== "code" || q.get("code_challenge_method") !== "S256" || !q.get("code_challenge")) return send(res, 400, { error: "invalid_request" });
        const code = "code-" + (++state.n);
        state.codes.set(code, { challenge: q.get("code_challenge"), redirect: q.get("redirect_uri"), scope: q.get("scope"), offline: q.get("access_type") === "offline" });
        const back = new URL(q.get("redirect_uri")); back.searchParams.set("code", code); back.searchParams.set("state", q.get("state") || "");
        res.writeHead(302, Object.assign({ Location: back.href }, cors)); return res.end();
      }
      if (u.pathname === "/token" && req.method === "POST") {
        const f = new URLSearchParams(raw);
        if (f.get("client_id") !== clientId) return send(res, 401, { error: "invalid_client", error_description: "The OAuth client was not found." });
        if (o.requireSecret && f.get("client_secret") !== o.clientSecret) return send(res, 400, { error: "invalid_request", error_description: "client_secret is missing." });
        const issue = rt => { const at = "at-" + (++state.n); state.access.set(at, state.now() + 3600e3); return { access_token: at, expires_in: 3599, token_type: "Bearer", scope: "https://www.googleapis.com/auth/calendar.events", ...(rt ? { refresh_token: rt } : {}) }; };
        if (f.get("grant_type") === "authorization_code") {
          const c = state.codes.get(f.get("code")); state.codes.delete(f.get("code"));
          if (!c || c.redirect !== f.get("redirect_uri")) return send(res, 400, { error: "invalid_grant", error_description: "Bad Request" });
          if (b64url(crypto.createHash("sha256").update(f.get("code_verifier") || "").digest()) !== c.challenge) return send(res, 400, { error: "invalid_grant", error_description: "Invalid code verifier." });
          const rt = c.offline ? "rt-" + (++state.n) : null; if (rt) state.refresh.set(rt, true);
          return send(res, 200, issue(rt));
        }
        if (f.get("grant_type") === "refresh_token") return state.refresh.has(f.get("refresh_token")) ? send(res, 200, issue(null)) : send(res, 400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
        return send(res, 400, { error: "unsupported_grant_type" });
      }
      const m = /^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(u.pathname);
      if (m) {
        const tok = (/^Bearer (.+)$/.exec(req.headers.authorization || "") || [])[1];
        if (!tok || !state.access.has(tok) || state.access.get(tok) < state.now()) return send(res, 401, { error: { code: 401, message: "Request had invalid authentication credentials.", status: "UNAUTHENTICATED" } });
        const cal = decodeURIComponent(m[1]), id = m[2] && decodeURIComponent(m[2]);
        const body = raw ? JSON.parse(raw) : {};
        if (!id && req.method === "GET") {
          const lo = new Date(u.searchParams.get("timeMin")), hi = new Date(u.searchParams.get("timeMax"));
          const all = [...state.events.values()].filter(e => e.cal === cal && e.status !== "cancelled" && startOf(e) >= lo && startOf(e) <= hi).sort((a, b) => startOf(a) - startOf(b));
          const at = +(u.searchParams.get("pageToken") || 0), size = Math.min(+(u.searchParams.get("maxResults") || 250), state.pageSize);
          const items = all.slice(at, at + size).map(({ cal: _c, ...e }) => e);
          return send(res, 200, Object.assign({ kind: "calendar#events", items }, at + size < all.length ? { nextPageToken: String(at + size) } : {}));
        }
        if (!id && req.method === "POST") {
          if (!body.start || !body.end) return send(res, 400, { error: { code: 400, message: "Missing end time." } });
          const e = Object.assign({ id: "ev" + (++state.n), status: "confirmed", htmlLink: "https://calendar.example/ev", cal }, body, { updated: new Date(state.now()).toISOString() });
          state.events.set(e.id, e); const { cal: _c, ...out } = e; return send(res, 200, out);
        }
        const e = id && state.events.get(id);
        if (!e || e.cal !== cal) return send(res, 404, { error: { code: 404, message: "Not Found" } });
        if (e.status === "cancelled") return send(res, 410, { error: { code: 410, message: "Resource has been deleted" } });
        if (req.method === "GET") { const { cal: _c, ...out } = e; return send(res, 200, out); }
        if (req.method === "PATCH") { Object.assign(e, body, { updated: new Date(state.now() + 1).toISOString() }); const { cal: _c, ...out } = e; return send(res, 200, out); }
        if (req.method === "DELETE") { e.status = "cancelled"; return send(res, 204); }
      }
      send(res, 404, { error: "not found" });
    });
  });
  return new Promise(ok => server.listen(0, "127.0.0.1", () => ok({
    base: `http://127.0.0.1:${server.address().port}`, state, clientId,
    /** Make every access token issued so far invalid (the next API call answers 401, so the client must refresh). */
    expireTokens: () => { for (const k of state.access.keys()) state.access.set(k, 0); },
    /** Change an event as a person would in Google Calendar (a later updated time). */
    edit: (id, patch) => Object.assign(state.events.get(id), patch, { updated: new Date(state.now() + 7200e3).toISOString() }),
    close: () => new Promise(c => server.close(c)),
  })));
}
module.exports = createFakeGoogle;
