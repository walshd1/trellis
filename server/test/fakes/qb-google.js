"use strict";
/* A local fake of Google's OAuth / OpenID Connect and the Drive, Gmail and Calendar APIs, for test/workspace-connections.test.js and
   test/admin-oidc-providers.test.js. Written from Google's public docs. Loopback only; no real credentials.

   OAuth:   POST /token (authorization_code with PKCE + client secret; refresh_token), POST /revoke,
            GET /.well-known/openid-configuration, /certs (JWKS), GET /oauth2/v3/userinfo
   Drive:   GET /drive/v3/files/<id> (drive.file: only ids in g.files, else 404), POST /drive/v3/files/<id>/watch,
            POST /drive/v3/channels/stop
   Gmail:   GET /gmail/v1/users/me/labels, /messages?labelIds=…, /messages/<id>?format=metadata
   Calendar: POST /calendar/v3/calendars/<id>/events/watch, POST /calendar/v3/channels/stop
   Test hooks: g.files, g.mail, g.channels (Map id → {address, token, resourceId}), g.push(channelId, state, n, over),
            g.revoked, g.userinfo, g.calls. */
const { serve, codeStore, signJwt, JWKS, rid } = require("./qb-common");

async function createFakeGoogle({ clientId = "g-client", clientSecret = "g-secret" } = {}) {
  const g = { codes: codeStore(), tokens: new Set(), refresh: new Set(), revoked: [], calls: [], channels: new Map(), stopped: [], scopeOverride: null,
    userinfo: { sub: "g-sub-1", email: "sam@example.edu", email_verified: true, name: "Sam Example", hd: "example.edu" },
    files: new Map([["1AbCdEfGhIjKlMnOp", { id: "1AbCdEfGhIjKlMnOp", name: "Roadmap", mimeType: "application/vnd.google-apps.document", webViewLink: "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit" }]]),
    mail: [{ id: "m1", threadId: "t1", subject: "Please review the contract", from: "Lee <lee@example.edu>", labels: ["STARRED"] }, { id: "m2", threadId: "t2", subject: "Lunch?", from: "Kim <kim@example.edu>", labels: ["INBOX"] }, { id: "m3", threadId: "t1", subject: "Re: Please review the contract", from: "Lee <lee@example.edu>", labels: ["STARRED"] }] };
  const issue = scope => { const at = "gat-" + rid(), rt = "grt-" + rid(); g.tokens.add(at); g.refresh.add(rt); return { access_token: at, refresh_token: rt, token_type: "Bearer", expires_in: 3599, scope: g.scopeOverride || scope }; };
  const f = await serve(async (req, res, { u, body, json }) => {
    const p = u.pathname; g.calls.push(req.method + " " + p + u.search);
    let m;
    if (p === "/.well-known/openid-configuration") return json(200, { issuer: f.base, authorization_endpoint: f.base + "/auth", token_endpoint: f.base + "/token", jwks_uri: f.base + "/certs", userinfo_endpoint: f.base + "/oauth2/v3/userinfo" });
    if (p === "/certs") return json(200, JWKS);
    if (p === "/revoke" && req.method === "POST") { g.revoked.push(new URLSearchParams(body).get("token")); return json(200, {}); }
    if (p === "/token" && req.method === "POST") {
      const fm = new URLSearchParams(body);
      if (fm.get("grant_type") === "refresh_token") { if (!g.refresh.has(fm.get("refresh_token"))) return json(400, { error: "invalid_grant" }); const t = issue(null); delete t.refresh_token; g.refresh.add(fm.get("refresh_token")); return json(200, t); }
      const c = g.codes.take(fm, { clientId, clientSecret: null });
      if (typeof c === "string") return json(400, { error: c });
      if (!c.oidc && fm.get("client_secret") !== clientSecret) return json(401, { error: "invalid_client" });
      const now = Math.floor(Date.now() / 1000);
      const spec = c.spec || {};
      return json(200, Object.assign(issue(c.scope), { id_token: signJwt(Object.assign({ iss: f.base, aud: clientId, sub: g.userinfo.sub, email: g.userinfo.email, email_verified: true, hd: g.userinfo.hd, iat: now, exp: now + 300, nonce: c.nonce || undefined }, spec.claims || {})) }));
    }
    const tok = (/^Bearer (\S+)$/.exec(req.headers.authorization || "") || [])[1];
    if (!g.tokens.has(tok)) return json(401, { error: { code: 401, status: "UNAUTHENTICATED" } });
    const j = () => JSON.parse(body || "{}");
    if (p === "/oauth2/v3/userinfo") return json(200, g.userinfo);
    if ((m = /^\/drive\/v3\/files\/([^/]+)$/.exec(p))) { const x = g.files.get(decodeURIComponent(m[1])); return x ? json(200, x) : json(404, { error: { code: 404, message: "File not found" } }); }
    if ((m = /^\/drive\/v3\/files\/([^/]+)\/watch$/.exec(p)) && req.method === "POST") { const b = j(); const resourceId = "res-" + rid(); g.channels.set(b.id, { kind: "drive", target: decodeURIComponent(m[1]), address: b.address, token: b.token, resourceId, n: 0 }); return json(200, { kind: "api#channel", id: b.id, resourceId, expiration: b.expiration }); }
    if ((m = /^\/calendar\/v3\/calendars\/([^/]+)\/events\/watch$/.exec(p)) && req.method === "POST") { const b = j(); const resourceId = "res-" + rid(); g.channels.set(b.id, { kind: "calendar", target: decodeURIComponent(m[1]), address: b.address, token: b.token, resourceId, n: 0 }); return json(200, { kind: "api#channel", id: b.id, resourceId, expiration: b.expiration }); }
    if ((p === "/calendar/v3/channels/stop" || p === "/drive/v3/channels/stop") && req.method === "POST") { const b = j(); g.stopped.push(b.id); g.channels.delete(b.id); res.writeHead(204); return res.end(); }
    if (p === "/gmail/v1/users/me/labels") return json(200, { labels: [{ id: "STARRED", name: "STARRED", type: "system" }, { id: "Label_7", name: "Trellis", type: "user" }] });
    if (p === "/gmail/v1/users/me/messages") { const l = u.searchParams.get("labelIds"); const ms = g.mail.filter(x => x.labels.includes(l)); return json(200, { messages: ms.map(x => ({ id: x.id, threadId: x.threadId })), resultSizeEstimate: ms.length }); }
    if ((m = /^\/gmail\/v1\/users\/me\/messages\/([^/]+)$/.exec(p))) {
      const x = g.mail.find(y => y.id === m[1]); if (!x) return json(404, {});
      if (u.searchParams.get("format") !== "metadata") return json(403, { error: { message: "Metadata scope does not allow format FULL" } });
      return json(200, { id: x.id, threadId: x.threadId, labelIds: x.labels, payload: { headers: [{ name: "Subject", value: x.subject }, { name: "From", value: x.from }, { name: "Date", value: "Thu, 3 Dec 2026 09:00:00 +0000" }] } });
    }
    return json(404, { error: { code: 404 } });
  });
  Object.assign(g, {
    base: f.base, close: f.close,
    expireTokens() { g.tokens.clear(); },
    /** Send a push for a channel (as Google does: headers only) → status. over: header overrides. */
    async push(id, state = "exists", over = {}) {
      const c = g.channels.get(id); c.n++;
      const h = Object.assign({ "X-Goog-Channel-ID": id, "X-Goog-Channel-Token": c.token, "X-Goog-Resource-ID": c.resourceId, "X-Goog-Resource-State": state, "X-Goog-Message-Number": String(c.n), "X-Goog-Resource-URI": "https://example.invalid/r" }, over);
      const r = await fetch(c.address, { method: "POST", headers: h }); await r.text(); return r.status;
    },
  });
  return g;
}

module.exports = { createFakeGoogle };
