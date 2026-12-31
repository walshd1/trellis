"use strict";
/* A local fake of Microsoft's identity platform and Microsoft Graph, for test/workspace-connections.test.js and test/admin-oidc-providers.test.js.
   Written from Microsoft's public docs (v2.0 token endpoint, Graph v1.0 /me, calendarView delta, events, To Do lists,
   subscriptions with the validation handshake, shares / driveItem). Loopback only; no real credentials.

   Login:   POST /<tenant>/oauth2/v2.0/token (authorization_code with PKCE + client secret; refresh_token, rotated)
            GET  /<tenant>/v2.0/.well-known/openid-configuration (multi-tenant: issuer template …/{tenantid}/v2.0), /keys
   Graph:   /v1.0/me, /v1.0/me/calendarView/delta (page size 2, deltatoken; "expired" → 410), /v1.0/me/events[/id],
            /v1.0/me/todo/lists, /v1.0/subscriptions[/id] (POST first calls notificationUrl?validationToken=… and needs the
            token echoed as text/plain), /v1.0/shares/<u!…>/driveItem, /v1.0/drives/<d>/items/<i>.
   Test hooks: g.events (Map), g.subs (Map), g.calls, g.expireTokens(), g.notify(subId, extra), g.editEvent(id, patch),
            g.removeEvent(id), g.tid. */
const crypto = require("node:crypto");
const { serve, codeStore, signJwt, JWKS, b64u, rid } = require("./qb-common");

async function createFakeGraph({ clientId = "ms-client", clientSecret = "ms-secret", tid = "11111111-2222-3333-4444-555555555555", lists = ["L1", "L2"] } = {}) {
  const g = { events: new Map(), subs: new Map(), calls: [], tokens: new Set(), refresh: new Set(), ver: 0, tid, lists, validations: [], codes: codeStore(), oidcSpec: null, scopeOverride: null };
  const issue = scope => { const at = "msat-" + rid(), rt = "msrt-" + rid(); g.tokens.add(at); g.refresh.add(rt); return { access_token: at, refresh_token: rt, token_type: "Bearer", expires_in: 3600, scope: g.scopeOverride || scope }; };
  const bump = ev => { ev._v = ++g.ver; return ev; };
  const pub = ev => { const o = Object.assign({}, ev); delete o._v; o.start = Object.assign({}, ev.start, { dateTime: ev.start.dateTime + ".0000000" }); o.end = Object.assign({}, ev.end, { dateTime: ev.end.dateTime + ".0000000" }); return o; };
  const f = await serve(async (req, res, { u, body, json, text }) => {
    const p = u.pathname; g.calls.push(req.method + " " + p + u.search);
    // ---- identity platform ----
    let m;
    if ((m = /^\/([^/]+)\/v2\.0\/\.well-known\/openid-configuration$/.exec(p))) {
      const multi = ["common", "organizations"].includes(m[1]);
      return json(200, { issuer: multi ? `${f.base}/{tenantid}/v2.0` : `${f.base}/${m[1]}/v2.0`, authorization_endpoint: `${f.base}/${m[1]}/oauth2/v2.0/authorize`, token_endpoint: `${f.base}/${m[1]}/oauth2/v2.0/token`, jwks_uri: `${f.base}/keys` });
    }
    if (p === "/keys") return json(200, JWKS);
    if ((m = /^\/([^/]+)\/oauth2\/v2\.0\/token$/.exec(p)) && req.method === "POST") {
      const fm = new URLSearchParams(body);
      if (fm.get("grant_type") === "refresh_token") {
        if (!g.refresh.has(fm.get("refresh_token")) || fm.get("client_secret") !== clientSecret) return json(400, { error: "invalid_grant" });
        g.refresh.delete(fm.get("refresh_token")); return json(200, issue(fm.get("scope")));
      }
      const c = g.codes.take(fm, { clientId, clientSecret: g.oidcSpec ? null : clientSecret });
      if (typeof c === "string") return json(400, { error: c });
      const now = Math.floor(Date.now() / 1000);
      const spec = c.spec || {};
      const ctid = spec.tid || tid;
      const idClaims = Object.assign({ iss: `${f.base}/${ctid}/v2.0`, aud: clientId, sub: "pairwise-sub-1", oid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", tid: ctid, iat: now, exp: now + 300, nonce: c.nonce || undefined, preferred_username: "pat@contoso.example" }, spec.claims || {});
      return json(200, Object.assign(issue(c.scope), { id_token: signJwt(idClaims) }));
    }
    // ---- Graph ----
    if (!p.startsWith("/v1.0/")) return json(404, { error: { code: "NotFound" } });
    const tok = (/^Bearer (\S+)$/.exec(req.headers.authorization || "") || [])[1];
    if (!g.tokens.has(tok)) return json(401, { error: { code: "InvalidAuthenticationToken" } });
    const gp = p.slice(5);
    const j = () => JSON.parse(body || "{}");
    if (gp === "/me") return json(200, { id: "user-guid-1", displayName: "Pat Example", mail: "pat@contoso.example", userPrincipalName: "pat@contoso.example" });
    if (gp === "/me/calendarView/delta") {
      const tokn = u.searchParams.get("$deltatoken"); const skip = Number(u.searchParams.get("$skip") || 0);
      if (tokn === "expired") return json(410, { error: { code: "SyncStateNotFound" } });
      const since = tokn ? Number(tokn) : -1;
      const all = [...g.events.values()].filter(e => (since < 0 ? !e["@removed"] : e._v > since)).sort((a, b) => a._v - b._v);
      const pg = all.slice(skip, skip + 2).map(e => (e["@removed"] ? { id: e.id, "@removed": { reason: "deleted" } } : pub(e)));
      const out = { value: pg };
      if (skip + 2 < all.length) out["@odata.nextLink"] = `${f.base}/v1.0/me/calendarView/delta?$deltatoken=${tokn || ""}&$skip=${skip + 2}`;
      else out["@odata.deltaLink"] = `${f.base}/v1.0/me/calendarView/delta?$deltatoken=${g.ver}`;
      if (!tokn && skip === 0) g.lastDeltaPrefer = req.headers.prefer || "";
      return json(200, out);
    }
    if (gp === "/me/events" && req.method === "POST") { const b = j(); const ev = bump(Object.assign({ id: "ev-" + rid() }, b)); g.events.set(ev.id, ev); return json(201, pub(ev)); }
    if ((m = /^\/me\/events\/([^/]+)$/.exec(gp))) {
      const ev = g.events.get(decodeURIComponent(m[1]));
      if (!ev || ev["@removed"]) return json(404, { error: { code: "ErrorItemNotFound" } });
      if (req.method === "PATCH") { Object.assign(ev, j()); bump(ev); return json(200, pub(ev)); }
      if (req.method === "DELETE") { g.events.set(ev.id, bump({ id: ev.id, "@removed": true })); res.writeHead(204); return res.end(); }
      return json(200, pub(ev));
    }
    if (gp === "/me/todo/lists") return json(200, { value: g.lists.map(id => ({ id, displayName: "List " + id })) });
    if ((m = /^\/me\/todo\/lists\/([^/]+)\/tasks$/.exec(gp))) return json(200, { value: m[1] === g.lists[0] ? [{ id: "todo-1", title: "Call the venue", status: "notStarted", importance: "normal", lastModifiedDateTime: "2026-12-01T09:00:00Z", createdDateTime: "2026-12-01T09:00:00Z" }] : [] });
    if (gp === "/subscriptions" && req.method === "POST") {
      const b = j(); const vt = "vt-" + rid() + " <&>";
      // the validation handshake (Graph docs: POST notificationUrl?validationToken=…, answer 200 text/plain with the token)
      const r = await fetch(b.notificationUrl + "?validationToken=" + encodeURIComponent(vt), { method: "POST", headers: { "Content-Type": "text/plain" } });
      const echoed = await r.text(); g.validations.push({ status: r.status, ok: echoed === vt, type: r.headers.get("content-type") });
      if (r.status !== 200 || echoed !== vt) return json(400, { error: { code: "ValidationError", message: "Subscription validation request failed" } });
      const s = Object.assign({ id: "sub-" + rid() }, b); g.subs.set(s.id, s); return json(201, s);
    }
    if ((m = /^\/subscriptions\/([^/]+)$/.exec(gp))) {
      const s = g.subs.get(decodeURIComponent(m[1])); if (!s) return json(404, { error: { code: "ResourceNotFound" } });
      if (req.method === "PATCH") { Object.assign(s, j()); return json(200, s); }
      if (req.method === "DELETE") { g.subs.delete(s.id); res.writeHead(204); return res.end(); }
    }
    if ((m = /^\/shares\/(u![A-Za-z0-9_-]+)\/driveItem$/.exec(gp))) {
      const url = Buffer.from(m[1].slice(2), "base64url").toString("utf8");
      if (!URL.canParse(url) || new URL(url).hostname !== "contoso.sharepoint.com") return json(404, { error: { code: "itemNotFound" } });
      return json(200, { id: "item-1", name: "Budget.xlsx", webUrl: url.split("?")[0], size: 1234, file: { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }, parentReference: { driveId: "b!drive1" }, lastModifiedDateTime: "2026-11-01T10:00:00Z" });
    }
    if ((m = /^\/drives\/([^/]+)\/items\/([^/]+)$/.exec(gp))) return json(200, { id: decodeURIComponent(m[2]), name: "Plan.docx", webUrl: "https://contoso-my.sharepoint.com/personal/pat/Documents/Plan.docx", size: 99, file: { mimeType: "application/msword" }, parentReference: { driveId: decodeURIComponent(m[1]) } });
    return json(404, { error: { code: "NotFound" } });
  });
  Object.assign(g, {
    base: f.base, close: f.close,
    expireTokens() { g.tokens.clear(); },
    /** POST a change notification for a subscription to its notificationUrl → the response status. */
    async notify(subId, extra = {}) {
      const s = g.subs.get(subId);
      const r = await fetch(s.notificationUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value: [Object.assign({ subscriptionId: s.id, clientState: s.clientState, changeType: "updated", resource: s.resource + "/t1", tenantId: tid }, extra)] }) });
      return r.status;
    },
    editEvent(id, patch) { const ev = g.events.get(id); Object.assign(ev, patch); bump(ev); },
    removeEvent(id) { g.events.set(id, bump({ id, "@removed": true })); },
  });
  return g;
}

module.exports = { createFakeGraph, b64u, crypto };
