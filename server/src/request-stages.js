"use strict";
/**
 * The request stages (clean code audit SRV-02 steps 3 and 5, moved unchanged out of createApp in src/app.js): createStages
 * (ctx) returns route's stages for src/request-pipeline.js, in the order of the checks. Each stage answers the request
 * (returns true) or passes it on: request signing and the plain-http refusal, the same-origin surfaces (admin, account
 * API, Stripe webhook), the public API, CORS and base headers, health and readiness, the standby gate, the per-IP limit,
 * public endpoints with their own credentials, /v1 (throttle, sign-in, device proof, epoch, per-token limit, then
 * src/v1.js), CalDAV, calendar feeds, MCP, the broker, the web app, 404. What the server builds after the stages (draining,
 * the cluster node) is read through ctx.late when a request runs.
 *
 * Loaded by: src/app.js. Tests: server/test/request-pipeline.test.js (the names and order), refusal-order.test.js,
 * security-headers.test.js, inbound-routes.test.js and the HTTP suite.
 */
const { sha256 } = require("./store");
const { securityTxt } = require("./security-txt"); // /.well-known/security.txt
const { grantOf: mcpGrantOf } = require("./mcp");
const { buildIcs } = require("./ics");
const { readInbound, emailToTask } = require("./email-in");
const { dropTrailingSlash, readBody, readJson, send, HttpError } = require("./http-util");
const { applyBaseHeaders, requestContext, safeJsonParse, safeEqual } = require("./security");
const VERSION = require("../package.json").version;
const CLAUDE_ORIGINS = [/^https:\/\/claude\.ai$/, /^https:\/\/([a-z0-9-]+\.)*claude\.ai$/, /^https:\/\/([a-z0-9-]+\.)*claude\.com$/];

/* createLimiter: src/security.js (fixed window per key). */
/** Routes the per-IP API limit applies to; everything else is the web app's static files (exempt: several devices installing
    the PWA behind one NAT must not hit 429), counted only when no file answered. */
const API_PATH = /^\/(v1|api|dav|mcp|broker|calendar|push|hooks|admin|\.well-known)(\/|$)/;
/** Routes outside API_PATH that act for a library (published pages and forms, Slack and OmniProject capture, workspace
    OAuth pages): a standby or fenced server answers them 503 like the API; so is any request that is not a GET/HEAD/OPTIONS. */
const CLIENT_PATH = /^\/(p|slack|omni|oauth)(\/|$)/;
const SAFE_METHOD = new Set(["GET", "HEAD", "OPTIONS"]);
/** Capability flags GET /v1/health lists for an authenticated caller (round 10, N7). */
const CAPABILITIES = { taskVersions: true, reopen: true, restore: true, people: true, sectionCreate: true, sectionRename: true, areaFindOrCreate: true, imapCapture: true, comments: true, recovery: true, devices: true }; // devices: /v1/devices (per-device credentials, j-devices) // recovery: PUT /v1/recovery (phrase sign-in, wave G)

function createStages(ctx) {
  const { originAllowed, config, mcp, tsec, clientIp, requests, tooMany, edge, billing, admin, accounts, ha, publicApi, authFails, corsHeaders, late, clock, authenticate, nsSet, live, pushHooks, omni, secretNs, ws, publish, connect, pathSecretNs, service, spaces, authenticateProven, noteCredential, devices, bearerOf, actorOf, perToken, tokenKey, v1, serverKey, basicToken, basicSecret, caldav, store, broker, webapp } = ctx;
  /** An MCP request after its secret was accepted (either form): the Origin, the method, the body, then src/mcp.js with
   *  the secret's grant (its scopes and project limit). The order of these checks is the one the path form always had. */
  async function mcpRoute(req, res, ns, grant) {
    const origin = req.headers.origin;
    if (origin && !originAllowed(origin) && !CLAUDE_ORIGINS.some(re => re.test(origin))) throw new HttpError(403, "origin not allowed");
    if (req.method === "GET") return send(res, 405, { error: "this MCP server does not offer an SSE stream; use POST" }, { Allow: "POST, DELETE" });
    if (req.method === "DELETE") return send(res, 204, null);
    if (req.method !== "POST") throw new HttpError(405, "method not allowed");
    let body;
    const buf = await readBody(req, config.maxMcpBody || config.maxJsonBody);
    try { body = safeJsonParse(buf.toString("utf8")); } catch { return send(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
    const r = await mcp.handle(ns, body, req.headers, grant);
    return send(res, r.status, r.body === undefined ? null : r.body, r.headers || {});
  }
  /* The request pipeline (src/request-pipeline.js; clean code audit SRV-02 step 3): route runs these stages in this order
     until one answers (returns true) or throws. The order is the order of the checks: signing and the plain-http refusal,
     the same-origin surfaces, the public API, CORS and base headers, health and readiness, the standby gate, the per-IP
     limit, public endpoints with their own credentials, /v1 (throttle, sign-in, proof, epoch, per-token limit; then v1:
     capture-only, role gate, scope, inbound gate), CalDAV, calendar feeds, MCP, the broker, the web app, 404. The code of
     each stage moved unchanged from the old route; test/refusal-order.test.js and test/request-pipeline.test.js check it. */
  const done = async x => { await x; return true; };
  const stage = (name, run) => ({ name, run });
  return [
    stage("signing", async rc => {
      const { req, res, p } = rc;
      // docs/SECURITY-MODEL.md 5h (src/transport-sec.js): answers to the API are signed with the server's identity key; an
      // authenticated request over plain http from a public address is refused (426) unless TRELLIS_SYNC_ALLOW_HTTP=1
      if (tsec.wantsSig(p)) { tsec.signAnswers(req, res); res.trellisFileHash = tsec.fileHash; }
      if ((req.headers.authorization || req.headers["x-pair-secret"] || p.startsWith("/v1/devices/pair-request") || (req.headers.cookie && /^\/(?:admin|account\/api)(?:\/|$)/.test(p))) && tsec.plainPublic(req, clientIp(req))) {
        applyBaseHeaders(req, res, config);
        return done(send(res, 426, { error: "this server accepts sign-ins only over https: use its https:// address (plain http works only from local and private networks)", code: "https_required" }, { Upgrade: "TLS/1.3, HTTP/1.1", "Cache-Control": "no-store" }));
      }
    }),
    stage("admin", async rc => {
      const { req, res, url, p, ip } = rc;
      // server administration (src/admin.js): same-origin only, never CORS headers; counted in the per-IP API limit
      if (p === "/admin" || p.startsWith("/admin/")) {
        applyBaseHeaders(req, res, config);
        if (requests.exceeded(ip)) return done(tooMany(res));
        if (edge.enabled && await edge.adminRoute(req, res, url, { readJson, send })) return true; // package p-edge: /admin/api/status, /admin/api/abuse
        if (billing && await billing.adminRoute(req, res, url, { readJson, send })) return true; // package p-billing: /admin/api/billing
        if (await admin.route(req, res, url, { readJson, send })) return true;
      }
    }),
    stage("accountApi", async rc => {
      const { req, res, url, p, ip } = rc;
      // hosted accounts (src/accounts.js): same-origin only like /admin, never CORS headers; counted in the per-IP API limit
      if (accounts && (p === "/account/api" || p.startsWith("/account/api/"))) {
        applyBaseHeaders(req, res, config);
        if (requests.exceeded(ip)) return done(tooMany(res));
        if (ha.gate(req, res, p, send, true)) return true;
        if (await accounts.route(req, res, url, { readJson, send })) return true;
      }
    }),
    stage("stripeWebhook", async rc => {
      const { req, res, p, ip } = rc;
      // package p-billing (src/billing.js): Stripe's webhook (no session: the Stripe-Signature HMAC authenticates it)
      if (billing && (p === "/billing/stripe/webhook" || p === "/billing/stripe/webhook/")) {
        applyBaseHeaders(req, res, config);
        if (requests.exceeded(ip)) return done(tooMany(res));
        if (ha.gate(req, res, p, send, true)) return true;
        if (accounts) await accounts.ready;
        return done(billing.webhook(req, res, send));
      }
    }),
    stage("accountsReady", async rc => {
      if (accounts) await accounts.ready; // account libraries join nsSet once the secret index is loaded
    }),
    stage("publicApi", async rc => {
      const { req, res, url, p, ip } = rc;
      // wave Q: the public API (src/int-api.js) keeps its own CORS allowlist and answers problem+json
      if (p === "/api" || p.startsWith("/api/")) { applyBaseHeaders(req, res, config); if (requests.exceeded(ip)) return done(tooMany(res)); if (ha.gate(req, res, p, send, true)) return true; return done(publicApi.route(req, res, url, { authFailed: () => authFails.hit(ip), throttled: () => authFails.over(ip) })); }
    }),
    stage("headers", async rc => {
      const { req, res, p } = rc;
      const cors = corsHeaders(req);
      for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
      applyBaseHeaders(req, res, config); // nosniff, no-referrer, no framing, API CSP, HSTS over TLS (src/security.js)
      rc.api = API_PATH.test(p);
    }),
    stage("options", async rc => {
      const { req, res, p } = rc;
      if (req.method === "OPTIONS" && (p === "/dav" || p.startsWith("/dav/"))) return done(send(res, 200, "", { DAV: "1, 2, 3, calendar-access, extended-mkcol", Allow: "OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, REPORT, MKCALENDAR, MKCOL" }));
      if (req.method === "OPTIONS") return done(send(res, 204, null));
    }),
    stage("ready", async rc => {
      const { res, p } = rc;
      if (p === "/ready" && late.isDraining()) return done(send(res, 503, { ready: false, role: ha.role(), reason: "draining" }, { "Cache-Control": "no-store", "Retry-After": "5" }));
      if (p === "/ready") return done(ha.readyRoute(res, send)); // readiness (package n-ha): 200 only on a ready primary
    }),
    stage("health", async rc => {
      const { req, res, p, ip } = rc;
      if (p === "/health" || p === "/v1/health") {
        // role, epoch and readiness for devices, load balancers and the peer's fencing check (package n-ha)
        const out = Object.assign({ ok: true, service: "trellis-sync", version: VERSION, time: clock().toISOString() }, await ha.healthFields());
        if (accounts) out.saas = accounts.health(); // hosted mode: the app offers sign-up and sign-in (js/sync/account.js)
        // an authenticated caller also learns what this server supports (round 10, N7); a bad token just gets the public answer
        if (p === "/v1/health" && req.headers.authorization && !authFails.over(ip)) {
          const rt = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || "");
          if (rt && config.replicaToken && safeEqual(rt[1], config.replicaToken)) out.ha = ha.view(); // monitoring with the replica token: lag
          else if (ha.role() === "primary") {
            const a = await authenticate(req).catch(() => null);
            if (a && a.ns) out.capabilities = CAPABILITIES;
            else authFails.hit(ip); // a wrong token counts like on every other route (it would otherwise be a free guessing oracle)
          } else if (!(rt && nsSet.has(sha256(rt[1])))) authFails.hit(ip); // a standby checks the replica and configured tokens only
        }
        if (p === "/v1/health" && !out.ha && admin && await admin.fullSession(req)) out.ha = ha.view(); // a signed-in administrator: lag
        return done(send(res, 200, out));
      }
    }),
    stage("replica", async rc => {
      const { req, res, url } = rc;
      if (await ha.replicaRoute(req, res, url, send)) return true; // /v1/replica/* (the primary's replica API; own limits and token)
    }),
    stage("haGate", async rc => {
      const { req, res, p, api } = rc;
      if (ha.gate(req, res, p, send, api || CLIENT_PATH.test(p) || !SAFE_METHOD.has(req.method))) return true; // a standby or fenced server: 503 for client routes (API, published pages, capture hooks, OAuth pages) and for every write
    }),
    stage("signalOnly", async rc => {
      const { res, p, ip, api } = rc;
      // TRELLIS_SYNC_SIGNAL_ONLY: nothing but the signalling relay (and the web app's files, if any)
      if (config.signalOnly && dropTrailingSlash(p) !== "/v1/signal" && (api || p.startsWith("/p/"))) { if (requests.exceeded(ip)) return done(tooMany(res)); throw new HttpError(404, "not found"); }
    }),
    stage("perIpLimit", async rc => {
      const { req, res, p, ip, api } = rc;
      // a shared-space member's live messages (POST /v1/live) have their own per-member rate (src/live.js), counted after the
      // token is known: cursors at typing speed would otherwise use up the per-IP and per-token budgets of ordinary requests
      const liveMsg = rc.liveMsg = !!live && p === "/v1/live" && req.method === "POST"; // R9-01: GET (opening a stream) keeps the ordinary limits
      if (api && !liveMsg && requests.exceeded(ip)) return done(tooMany(res));
    }),
    stage("edge", async rc => {
      const { req, res, url, ip, api } = rc;
      // package p-edge (src/edge.js): the status page, proof-of-work challenges, abuse reports on published pages
      if (edge.enabled && await edge.publicRoute(req, res, url, { ip, send, tooMany: () => (!api && requests.exceeded(ip) ? (tooMany(res), true) : false) })) return true;
    }),
    stage("pushHooks", async rc => {
      const { req, res, p, throttled, authFailed } = rc;
      if ((p.startsWith("/push/action/") || p.startsWith("/hooks/in/") || p.startsWith("/slack/in/")) && await pushHooks.publicRoute(req, res, p, { throttled, authFailed })) return true; // wave 10: push actions, incoming webhooks, Slack capture
    }),
    stage("omni", async rc => {
      const { req, res, p, throttled, authFailed } = rc;
      if (p.startsWith("/omni/in/") && await omni.publicRoute(req, res, p, { send, readBody, secretNs, throttled, authFailed })) return true; // OmniProject webhook (src/int-omniproject.js)
    }),
    stage("workspace", async rc => {
      const { req, res, url, p, throttled, authFailed } = rc;
      if ((p.startsWith("/oauth/ws/") || p.startsWith("/hooks/ws/")) && await ws.publicRoute(req, res, p, url, { throttled, authFailed })) return true; // wave Q: OAuth pages, Graph / Google push (src/int-ws.js)
    }),
    stage("published", async rc => {
      const { req, res, p, ip, throttled, authFailed } = rc;
      if (p.startsWith("/p/") && await publish.publicRoute(req, res, p, { ip, throttled, authFailed })) return true; // docs wave: published pages and forms
    }),
    stage("connect", async rc => {
      const { req, res, url, p, throttled, authFailed } = rc;
      if (p.startsWith("/v1/connect/")) return done(connect.route(req, res, url, { throttled, authFailed })); // the connect endpoint: a connection token, not a library token
    }),
    stage("emailIn", async rc => {
      const { req, res, p, ip } = rc;
      // Inbound email webhook: the path secret is the credential (no bearer token; mail services can't send one).
      let em;
      if ((em = /^\/v1\/email-in\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
        const ns = await pathSecretNs(em[1], "email", ip);
        if (req.method !== "POST") return done(send(res, 405, { error: "POST only" }, { Allow: "POST" }));
        const ctype = String(req.headers["content-type"] || "");
        const buf = await readBody(req, /^multipart\//i.test(ctype) ? config.maxAttachment : Math.max(config.maxJsonBody, 10 * 1024 * 1024));
        const r = await service.emailIn(ns, emailToTask(readInbound(ctype, buf, { maxParts: config.multipartMaxParts })));
        return done(send(res, r.replayed ? 200 : 201, { ok: true, id: r.task.id, replayed: !!r.replayed }));
      }
    }),
    stage("join", async rc => {
      const { req, res, p, ip, throttled, authFailed } = rc;
      // shared spaces: joining with an invite secret (public, rate-limited; off: an ordinary unauthenticated /v1 request)
      if (spaces && (p === "/v1/join" || p === "/v1/join/")) {
        // an optional Authorization with the joiner's own library token on this server ties the new member token to that
        // library (tag lib / viaDevice): a hosted organisation removes it with the person. Not needed, never a failed attempt.
        if (req.headers.authorization && !throttled()) {
          const a = await authenticateProven(req).catch(() => null); const c = requestContext.getStore();
          if (a && a.kind === "full" && a.ns && c) noteCredential(a);
        }
        // hosted accounts: a live account session (the cookie on this origin, or a listed app origin's bearer) ties it to the
        // account's library the same way, for someone joining with only the invite link (src/accounts.js sessionOfRequest)
        { const c = requestContext.getStore(); if (accounts && c && !c.lib && !throttled()) { const s = await accounts.sessionOfRequest(req); if (s) c.lib = s.ns; } }
        return done(spaces.join(req, res, { ip, throttled, authFailed, readJson, send }));
      }
    }),
    stage("pairRequest", async rc => {
      const { req, res, p, throttled, authFailed } = rc;
      // a new device's pairing request (src/devices.js): it holds no credential yet; the pairing secret and the approval guard it
      if (p.startsWith("/v1/devices/pair-request") && await devices.publicRoute(req, res, p, { ip: clientIp(req), throttled, authFailed, readJson, send })) return true;
    }),
    stage("v1", async rc => {
      const { req, res, url, p, ip, liveMsg, throttled, authFailed } = rc;
      if (p === "/v1" || p.startsWith("/v1/")) {
        if (throttled() && p.startsWith("/v1/devices/pair")) return done(devices.throttledAnswer(res, send)); // one pairing 429 for everyone
        if (throttled()) return done(send(res, 429, { error: "too many failed authentication attempts; try again later" }, { "Retry-After": String(Math.ceil(config.rateWindowMs / 1000)) }));
        const auth = await authenticate(req);
        if (!auth) { authFailed(); return done(send(res, 401, { error: "missing or invalid bearer token" }, { "WWW-Authenticate": 'Bearer realm="trellis-sync"' })); }
        // a removed device (src/devices.js): 401 naming its own id, and whether it should erase its local data (the library's
        // setting when it was removed); the app erases only on exactly this answer for its own id
        if (auth.removed) return done(send(res, 401, { error: "this device was removed from the library", code: "device_removed", device: auth.removed.device, wipe: auth.removed.wipe, reason: auth.removed.reason }, { "WWW-Authenticate": 'Bearer realm="trellis-sync"', "Cache-Control": "no-store" }));
        // the device proof (src/transport-sec.js; TRELLIS_SYNC_REQUIRE_PROOF): a credential bound to a device key works only with
        // that key's proof; under "all" a library credential without a key may only register a device or enrol its key
        { const sg = dropTrailingSlash(p).split("/"); const boot = (sg[2] === "devices" && sg.length === 3 && req.method === "POST") || (sg[2] === "devices" && sg[4] === "proof-key" && sg.length === 5);
          try { tsec.checkProof(req, auth, bearerOf(req), { bootstrap: boot }); } catch (e) { authFailed(); throw e; } }
        { const c = requestContext.getStore(); if (c) c.actor = actorOf(auth); } // who the audit log names (src/audit-log.js)
        noteCredential(auth);
        if (liveMsg && auth.kind !== "member" && requests.exceeded(ip)) return done(tooMany(res));
        { const st = ha.minEpoch(req); if (st) return done(send(res, 409, st, { "Cache-Control": "no-store" })); } // a device saw a newer server (n-ha)
        if (!(liveMsg && auth.kind === "member") && perToken.exceeded(tokenKey(auth))) return done(tooMany(res, "too many requests for this token; try again later"));
        { const cluster = late.cluster(); if (cluster && auth.ns) await cluster.gate(auth.ns); } // a move's write pause, or a library this node no longer serves
        return done(v1(req, res, url, auth));
      }
    }),
    stage("wellKnown", async rc => {
      const { req, res, p } = rc;
      // CalDAV (VTODO collections per project) for Apple Reminders, Thunderbird, DAVx5 / Tasks.org …
      if (p === "/.well-known/caldav" || p === "/.well-known/caldav/") return done(send(res, 301, "", { Location: "/dav/" }));
      // where to report a vulnerability (RFC 9116, src/security-txt.js); TRELLIS_SYNC_SECURITY_CONTACT=off turns it off
      if (p === "/.well-known/security.txt" && (req.method === "GET" || req.method === "HEAD")) {
        if (config.securityContact === "off") throw new HttpError(404, "not found");
        return done(send(res, 200, securityTxt({ contact: config.securityContact || null, publicUrl: config.publicUrl, now: clock() }), { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" }));
      }
      // the server's public identity key (src/server-key.js): clients pin it on first use and compare its fingerprint
      if (p === "/.well-known/trellis-server-key" || p === "/.well-known/trellis-server-key/") { const d = serverKey.document(); return done(d ? send(res, 200, d, { "Cache-Control": "no-store" }) : send(res, 503, { error: "this server has no identity key yet", code: "no_server_key" }, { "Retry-After": "5" })); } // a promoted standby waiting for the primary's key: try again
    }),
    stage("dav", async rc => {
      const { req, res, url, p, throttled, authFailed } = rc;
      if (p === "/dav" || p.startsWith("/dav/")) {
        if (throttled()) return done(send(res, 429, { error: "too many failed authentication attempts; try again later" }));
        const bm = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || "");
        let ns = basicToken(req) || await basicSecret(req);
        // HTTP Basic carries no device proof: under TRELLIS_SYNC_REQUIRE_PROOF=all every full-library credential needs one, so
        // the policy refuses Basic as it refuses the same credential as a bearer token (src/transport-sec.js checkProof)
        if (ns && tsec.policy === "all") {
          authFailed();
          return done(send(res, 401, { error: "this server requires every library credential to be bound to a device key (TRELLIS_SYNC_REQUIRE_PROOF=all), so CalDAV with a password is turned off", code: "proof_required" }, { "WWW-Authenticate": 'Basic realm="Trellis CalDAV", charset="UTF-8"' }));
        }
        if (!ns && bm) { const a = await authenticateProven(req); if (a && a.kind === "full") ns = a.ns; }
        if (!ns) {
          if (req.method === "OPTIONS") return done(send(res, 200, "", { DAV: "1, 2, 3, calendar-access" }));
          authFailed(); return done(send(res, 401, { error: "sign in with your sync token as the password" }, { "WWW-Authenticate": 'Basic realm="Trellis CalDAV", charset="UTF-8"' }));
        }
        if (perToken.exceeded("ns:" + ns)) return done(tooMany(res, "too many requests for this token; try again later"));
        { const cluster = late.cluster(); if (cluster) await cluster.gate(ns); }
        return done(caldav.handle(req, res, ns, url));
      }
    }),
    stage("calendar", async rc => {
      const { req, res, p, ip } = rc;
      let m;
      if ((m = /^\/calendar\/([A-Za-z0-9_-]{16,200})\.ics$/.exec(p)) && (req.method === "GET" || req.method === "HEAD")) {
        const ns = await pathSecretNs(m[1], "calendar", ip);
        const { snapshot } = await service.getPlain(ns);
        return done(send(res, 200, buildIcs(snapshot, { now: clock().getTime() }), { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300" }));
      }
    }),
    stage("mcp", async rc => {
      const { req, res, p, ip, authFailed } = rc;
      let m;
      // MCP (src/mcp.js): a named secret in the Authorization header on the fixed /mcp, or the older secret in the path.
      // Both run the same checks in the same order: the failed-sign-in throttle and the secret, the Origin, the method, the
      // body; the tools then refuse an encrypted library (src/service.js getPlain).
      if (p === "/mcp" || p === "/mcp/") {
        if (authFails.over(ip)) throw new HttpError(429, "too many requests");
        const presented = bearerOf(req);
        const e = presented ? await store.lookupSecret(presented) : null;
        const known = !!e && (e.kind === "mcpkey" || e.kind === "mcp") && nsSet.has(e.ns);
        const expired = known && e.expiresAt && Date.parse(e.expiresAt) <= clock().getTime();
        if (!known || expired) {
          authFailed(); req.resume();
          return done(send(res, 401, { jsonrpc: "2.0", id: null, error: { code: -32001, message: expired ? "this MCP secret has expired" : "send an MCP secret: Authorization: Bearer <secret>" } }, { "WWW-Authenticate": `Bearer realm="trellis-mcp"${expired ? ', error="invalid_token"' : ""}` }));
        }
        if (perToken.exceeded("mcp:" + (e.id || e.ns))) { req.resume(); return done(tooMany(res, "too many requests for this MCP secret; try again later")); } // per secret
        return done(mcpRoute(req, res, e.ns, mcpGrantOf(e, "bearer")));
      }
      if ((m = /^\/mcp\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
        if (authFails.over(ip)) throw new HttpError(429, "too many requests");
        const e = await store.lookupSecret(m[1]);
        // the path form: the connector URL's secret (every scope, as before), or a named secret made with pathForm: true
        const ok = !!e && nsSet.has(e.ns) && (e.kind === "mcp" || (e.kind === "mcpkey" && e.pathForm === true && !(e.expiresAt && Date.parse(e.expiresAt) <= clock().getTime())));
        if (!ok) { authFails.hit(ip); throw new HttpError(404, "not found"); }
        return done(mcpRoute(req, res, e.ns, mcpGrantOf(e, "path")));
      }
    }),
    stage("broker", async rc => {
      const { req, res, p, throttled, authFailed } = rc;
      let m;
      if ((m = /^\/broker\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
        if (throttled()) return done(send(res, 429, { success: false, message: "too many requests" }));
        const ns = await secretNs(m[1], "broker");
        if (!ns) { authFailed(); return done(send(res, 404, { success: false, message: "not found" })); }
        if (req.method !== "POST") return done(send(res, 405, { success: false, message: "POST only" }, { Allow: "POST" }));
        const buf = await readBody(req, Math.max(config.maxMcpBody || 0, config.maxJsonBody));
        const r = await broker.handle(ns, buf.toString("utf8"), req.headers);
        return done(send(res, r.status, r.wire, r.headers));
      }
    }),
    stage("webapp", async rc => {
      const { req, res, p } = rc;
      if (webapp && await webapp.serve(req, res, p)) return true;
    }),
    stage("notFound", async rc => {
      const { res, ip, api } = rc;
      if (!api && requests.exceeded(ip)) return done(tooMany(res)); // unknown paths still count toward the per-IP limit
      throw new HttpError(404, "not found");
    }),
  ];
}

module.exports = { createStages };
