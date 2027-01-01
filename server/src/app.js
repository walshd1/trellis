"use strict";
const http = require("node:http");
const { redactPath } = require("./log");
const { sendError, HttpError } = require("./http-util");
const { applyBaseHeaders, requestContext, ipKey } = require("./security");
const { createAuth } = require("./auth"); // sign-in, scopes and the audit actor (SRV-02 step 2)
const { createPipeline } = require("./request-pipeline"); // route: named stages in a fixed order (SRV-02 step 3)
const { buildContext } = require("./compose"); // every part of the server, built in a fixed order (SRV-02 step 1)
const { createAttachments } = require("./handlers/attachments"); // /v1/attachments (SRV-02 step 4)
const { createSync } = require("./handlers/sync"); // /v1/data, /delta, /live, /spaces (SRV-01)
const { createAccess } = require("./handlers/access"); // /v1/access (docs/ASSUMED-BREACH.md)
const { createServices } = require("./handlers/services"); // /v1/devices, /connectors, /models, /workspace, /oauth (SRV-01)
const { createCapture } = require("./handlers/capture"); // POST /v1/capture (SRV-01)
const { createIntegrations } = require("./handlers/integrations"); // /v1/webdav, /nextcloud, /integrations, /push, /hooks (SRV-01)
const { createTools } = require("./handlers/tools"); // /v1/link-preview, /unsplash, /convert, /publish, /fetch-ics (SRV-01)
const { createRecords } = require("./handlers/records"); // tasks, projects, pages, … (SRV-02 step 4)
const { createSecrets } = require("./handlers/secrets"); // API tokens, phrase sign-in, secret URLs (SRV-02 step 4)
const { createV1 } = require("./v1"); // /v1: its checks, then the routes (SRV-02 step 5)
const { createHandlerRegistry } = require("./route-handlers"); // /v1 handlers keyed by the gate entry they serve (SRV-01)
const { createStages } = require("./request-stages"); // route's stages, in the order of the checks (SRV-02 step 5)

const VERSION = require("../package.json").version;

function createApp(config, opts = {}) {
  // the log scrubs library tokens and, with billing on, the Stripe keys (never logged on purpose; this is the safety net)
  let draining = false; // src/drain.js: SIGTERM received; /ready answers 503 and every answer closes its connection
  const open = new Set(); // responses not finished yet (setDraining marks those whose headers are not out yet)
  // every part of the server, built in a fixed order (src/compose.js); late: what they reach that is built below
  const late = { isDraining: () => draining, cluster: () => cluster, authenticateProven: req => authenticateProven(req), noteCredential: a => noteCredential(a) };
  const parts = buildContext(config, opts, late);
  const { logger, clock, store, bus, busReady, ha, httpObs, trustRid, serverKey, tsec, audit, service, quota, publish, eventStream, integrations, mcp, imap, converter, caldav, webapp, broker, nextcloud, pushHooks, omni, ws, nsSet, spaces, live, signal, authFails, admin, devices, requests, perToken, clientIp, publicBase, oidc, publicApi, gate, edge, accounts, billing } = parts;
  const originAllowed = o => !!o && (config.corsOrigins.includes("*") || config.corsOrigins.includes(o));

  function corsHeaders(req) {
    const o = req.headers.origin;
    if (!originAllowed(o)) return {};
    return {
      "Access-Control-Allow-Origin": o, Vary: "Origin",
      "Access-Control-Allow-Methods": "GET, HEAD, PUT, POST, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, If-Match, If-None-Match, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID, X-Trellis-Device, X-Trellis-Min-Epoch, X-Trellis-Proof, X-Trellis-Challenge, X-Trellis-Sig-Version, X-Trellis-Session",
      "Access-Control-Expose-Headers": "ETag, Mcp-Session-Id, Retry-After, X-Trellis-Epoch, X-Trellis-Sig",
      "Access-Control-Max-Age": "600",
    };
  }

  // sign-in: credentials, the device proof rule, API token scopes, the audit actor, path secrets (src/auth.js)
  const auth = createAuth({ accessWatch: parts.accessWatch, store, nsSet, devices, tsec, clock, publicApi, spaces, authFails });
  const { noteCredential, authenticateProven, API_SCOPES } = auth;
  // the /v1 handler families (src/handlers/; SRV-02 step 4)
  const families = {
    attachments: createAttachments({ config, store, service, quota, corsHeaders, eventStream }),
    records: createRecords({ config, service }),
    sync: createSync({ config, service, spaces, live }),
    services: createServices({ connect: parts.connect, models: parts.models, devices, ws, oauthGoogle: parts.oauthGoogle, clientIp, tsec, bearerOf: auth.bearerOf, publicBase }),
    access: createAccess({ accessWatch: parts.accessWatch, decoys: parts.decoys, devices, config }),
    capture: createCapture({ config, store, service, quota }),
    integrations: createIntegrations({ config, webdav: parts.webdav, nextcloud, prsync: parts.prsync, govNotify: parts.govNotify, imap, omni, integrations, pushHooks, audit, publicBase }),
    tools: createTools({ config, store, spaces, previewRate: parts.previewRate, tokenKey: parts.tokenKey, linkPreview: parts.linkPreview, unsplash: parts.unsplash, converter, convertRate: parts.convertRate, abuseGate: parts.abuseGate, refRecord: parts.refRecord, publish, icsFetcher: parts.icsFetcher, publicBase }),
    secrets: createSecrets({ config, store, devices, eventStream, nsSet, clock, publicBase, API_SCOPES }),
  };
  // the /v1 handler registry (src/route-handlers.js; SRV-01): each handler under the id of the gate entry it serves; a
  // handler for an id that is not an authenticated /v1 entry, or a second one for an id, stops the server here at start
  const routes = createHandlerRegistry(gate.table);
  for (const family of [eventStream, families.attachments, families.records, families.secrets, families.sync, families.services, families.access, families.capture, families.integrations, families.tools]) {
    for (const [id, fn] of Object.entries(family.handlers)) routes.add(id, fn);
    for (const [prefix, fn] of Object.entries(family.trees || {})) for (const id of routes.under(prefix)) routes.add(id, fn);
  }
  // every authenticated /v1 entry has its handler, but the signalling relay, which v1 answers before the role gate and
  // the scope check (src/v1.js): a new entry without one stops the server here, instead of answering 404 at run time
  routes.assertServed(["GET /v1/signal", "POST /v1/signal"]);
  families.routes = routes;
  // what /v1 (src/v1.js) and the request stages (src/request-stages.js) reach: the parts, sign-in, the families, CORS
  const ctx = Object.assign({ config, late, originAllowed, corsHeaders }, parts, auth, families);
  ctx.v1 = createV1(ctx).v1;
  const pipeline = createPipeline(createStages(ctx));
  async function route(req, res) {
    // the base prepended, not passed as the base: a path starting "//" (or "/\\") would be read as a protocol-relative URL,
    // "Invalid URL", a 500 on every such request (fuzzing)
    const url = new URL("http://local" + (String(req.url).startsWith("/") ? req.url : "/" + req.url));
    const p = url.pathname;
    const ip = ipKey(clientIp(req)); // the rate-limit key (IPv6: its /64); the audit trail keeps the address itself
    res.setHeader("X-Trellis-Epoch", String(ha.epoch())); // devices remember the highest epoch they saw (package n-ha)
    const rc = { req, res, url, p, ip, api: false, liveMsg: false, authFailed: () => { authFails.hit(ip); }, throttled: () => authFails.over(ip) };
    await pipeline.run(rc);
  }

  // a node in a cluster (package o-scale, src/cluster/node.js): the node token on proxied requests, the internal
  // /_cluster/ API, the move guard, the index feed the proxies follow; null outside a cluster
  const cluster = config.cluster ? require("./cluster/node").createClusterNode({ config, store, logger, clock, nsSet, devices, eventStream, live, ha, audit, spaces, admin, bus, hooks: opts.clusterHooks || {} }) : null;
  // hosted accounts and abuse controls across the cluster (src/cluster/peer.js): sessions, organisations, challenges, limits
  if (cluster) { if (accounts) accounts.attachPeer(cluster.peer); if (edge.abuse.enabled) edge.abuse.attachPeer(cluster.peer); }
  const server = http.createServer((req, res) => {
    const t0 = Date.now();
    res.req = req;
    req.trustRid = !!trustRid(req);
    req.trustUpstream = !!config.upstreamIds;
    const rid = httpObs.observe(req, res); const urid = req.upstreamRid || undefined;
    if (draining) res.setHeader("Connection", "close");
    open.add(res); res.on("close", () => open.delete(res));
    // the inbound gate's first stage (src/inbound.js head): request line, headers, the route, its query and body declaration;
    // nothing below (the cluster's internal API included) runs for a request it refuses
    try { gate.head(req, new URL("http://local" + (String(req.url).startsWith("/") ? req.url : "/" + req.url))); }
    catch (err) { if (!err.status) { err = new HttpError(400, "invalid request URL", { code: "input_invalid", reason: "pattern" }); } res.on("finish", () => { if (config.logRequests) logger.info("request", { method: req.method, path: redactPath(req.url), status: res.statusCode, rid, upstream_rid: urid }); }); for (const [k, v] of Object.entries(corsHeaders(req))) res.setHeader(k, v); applyBaseHeaders(req, res, config);
      if (err.headers && err.headers.Allow) res.setHeader("Allow", err.headers.Allow);
      if (/^\/api(?:\/|$)/.test(String(req.url))) return publicApi.fail(res, req, err); // the public API answers in problem+json
      return sendError(res, err); }
    if (cluster && cluster.preRoute(req, res)) return; // a bad node token (answered), or the internal API (src/cluster/node.js)
    res.on("finish", () => {
      const ms = Date.now() - t0;
      if (config.logRequests || res.statusCode >= 500 || ms > 2000) logger[res.statusCode >= 500 ? "error" : "info"]("request", { method: req.method, path: redactPath(req.url), status: res.statusCode, ms, rid, upstream_rid: urid });
    });
    const context = { ip: clientIp(req), ua: req.headers["user-agent"] || "", rid, urid };
    { const sock = req.socket, before = sock.bytesWritten; res.on("close", () => { parts.accessWatch.done(context, sock.bytesWritten - before, res.statusCode); }); } // the reading ledger
    requestContext.run(context, () => route(req, res)).catch(err => {
      if (!err.status || err.status >= 500) logger.error("handler error", { path: redactPath(req.url), err: String(err && err.stack || err).slice(0, 2000) });
      if (res.headersSent) { res.destroy(); return; }
      sendError(res, err);
    });
  });
  server.requestTimeout = 120000;
  // Shutdown work: one list, run by server.close before the server stops listening, last registered first (the order
  // the nested close wrappers ran in before). Open streams would keep server.close() waiting forever, so they end here.
  const closers = [];
  const onClose = fn => { closers.push(fn); };
  onClose(() => eventStream.closeAll()); // open event streams
  if (live) onClose(() => live.closeAll()); // and live streams
  if (signal) onClose(() => signal.close()); // and waiting signalling reads
  onClose(() => parts.accessWatch.stop()); // the reading ledger's last counts
  onClose(() => imap.stop()); // IMAP watchers end with the server
  if (cluster) onClose(() => cluster.stop());
  if (edge.enabled) onClose(() => edge.stop()); // package p-edge: samples and bans saved
  if (accounts) onClose(() => accounts.stop());
  if (billing) onClose(() => billing.stop());
  if (!opts.bus) onClose(() => { bus.stop().catch(() => {}); }); // the bus drains (its outbox keeps the rest)
  const closeServer = server.close.bind(server);
  server.close = function (cb) {
    const left = closers.slice().reverse().map(fn => fn()); // what a closer still writes is waited for: nothing touches the data directory after cb
    return closeServer(err => { Promise.allSettled(left).then(() => { if (cb) cb(err); }); });
  };
  return { accessWatch: parts.accessWatch, decoys: parts.decoys, stages: pipeline.names, routes, server, serverKey, tsec, store, service, broker, bus, busReady, mcp, caldav, integrations, omni, ws, nextcloud, webapp, pushHooks, eventStream, quota, converter, spaces, live, publish, signal, imap, devices, admin, oidc, ha, cluster, audit, edge, accounts, billing,
    // package o-ops: the limiters the metrics count (src/node-metrics.js), the request observer, draining (src/drain.js)
    limiters: { authFails, requests, perToken }, httpObs, setDraining: v => { draining = !!v; if (draining) for (const r of open) if (!r.headersSent) r.setHeader("Connection", "close"); }, draining: () => draining };
}

module.exports = { createApp, VERSION };
