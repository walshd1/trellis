"use strict";
/**
 * The server's parts, built once and in a fixed order (clean code audit SRV-02 step 1): buildContext(config, opts, late)
 * makes the store, the message bus, the service, the audit trail, the integrations, spaces, devices, administration, the
 * inbound gate, the edge, accounts and billing, and returns them as one object (ctx) that src/app.js unpacks. The code
 * moved from createApp unchanged; the order of construction is the order of the statements below and must stay so (the
 * secret hooks, for one, run in the order they are registered here).
 *
 * late: what the parts reach that the app builds afterwards, read only when called: isDraining() (src/drain.js),
 * cluster() (src/cluster/node.js, or null), authenticateProven(req) and noteCredential(auth) (the app's sign-in).
 *
 * Loaded by: src/app.js. Tests: the whole HTTP suite (server/test/helpers.js startApp → createApp → buildContext),
 * server/test/compose.test.js.
 */
const { Store, sha256 } = require("./store");
const { createService } = require("./service");
const { createPublish } = require("./publish");
const { createMcpHandler } = require("./mcp");
const { createBroker } = require("./broker");
const { createLogger } = require("./log");
const { createCalDav } = require("./caldav");
const { createIntegrations } = require("./integrations");
const { createWebApp } = require("./webapp");
const { createIcsFetcher } = require("./fetch-ics");
const { unsplashFetch } = require("./fetch-profiles");
const { createWebdavProxy } = require("./webdav-proxy");
const { createNextcloud } = require("./int-nextcloud");
const { createLinkPreview } = require("./link-preview");
const { createUnsplash } = require("./unsplash");
const { createConverter } = require("./convert");
const { createPrSync } = require("./prsync");
const { createPushHooks } = require("./push-hooks");
const { createOmniProject } = require("./int-omniproject");
const { createOAuthGoogle } = require("./oauth-google");
const { createWorkspace } = require("./int-ws");
const { createEventStream } = require("./event-stream");
const { createImapWatch } = require("./imap-watch");
const { createQuota } = require("./quota");
const { createModels } = require("./models");
const { send, createSelfHostCheck, hostnameOf } = require("./http-util");
const { createLimiter, auditSecrets, requestContext, forwardedIp, forwardedProto } = require("./security");
const { createAudit } = require("./audit-log");
const { createSpaces } = require("./spaces");
const { createSignal } = require("./signal");
const { createDevices } = require("./devices");
const { createAdmin } = require("./admin");
const { createOidc } = require("./oidc");
const { createConnect } = require("./connect");
const GQ = { ...require("./int-gov-oidc"), ...require("./int-gov-notify"), ...require("./int-api") };
const { createUntiedTokens } = require("./untied-tokens");
const { limitOutgoing } = require("./safe-fetch");
const { sealerFor } = require("./sealed-secrets");
const { createDecoys } = require("./decoy"); // secrets that open nothing (docs/ASSUMED-BREACH.md stage 5)
const { createAccessWatch } = require("./access-watch"); // who reads a library, and how much (docs/ASSUMED-BREACH.md)
const { createHa } = require("./ha");
const OBS = require("./obs");
const { createEdge } = require("./edge");
const { refusalError } = require("./edge-abuse");
const { createLive } = require("./live");
const { createBus } = require("./bus");
const { createWiring } = require("./bus/wire");
const { busSecrets } = require("./bus/config");
const Inbound = require("./inbound");
const { createServerKey } = require("./server-key");
const { createTransportSec, resolveSigV1 } = require("./transport-sec");
const { buildRoutes, MESSAGES } = require("./inbound-routes");

/** Tag secrets (store extension point secretOptions) so a secret created by a request that signed in with the recovery phrase's token (API and
 * capture tokens, secret addresses, webhooks, shared-space member tokens …) carries viaRecovery = that library's ns, and
 * DELETE /v1/recovery (or replacing the sign-in) revokes it too (store.revokeViaRecovery): a device that signed in with
 * the words keeps nothing once the phrase sign-in is off. Likewise a secret created with a device credential carries
 * viaDevice = "<ns>:<device id>" and goes when that device is removed (src/devices.js; the phrase sign-in a device
 * registered included). Device entries themselves are never tagged. A shared-space member token made by a request that
 * presented a library's full token (POST /v1/spaces, or POST /v1/join with the optional Authorization) carries lib = that
 * library's ns, so a hosted organisation can take the person out of its spaces when they leave it (spaces
 * removeLibraryMembers). The request is read from requestContext (set in route). */
function tagRecoverySecrets(store) {
  store.secretOptions((ns, kind, opts = {}) => {
    const c = requestContext.getStore(); const via = c && c.viaRecovery; const dev = c && c.viaDevice;
    const tag = {};
    if (via && kind !== "recovery" && kind !== "device") tag.viaRecovery = via;
    if (dev && kind !== "device") tag.viaDevice = dev;
    if (kind === "member" && c && c.lib) tag.lib = c.lib; // the library a member token was made for (hosted organisations)
    return Object.keys(tag).length ? Object.assign({}, opts, { extra: Object.assign({}, opts.extra || {}, tag) }) : opts;
  });
  return store;
}

/* The sections of buildContext, in the order they run. Each takes what the earlier ones made from ctx and returns its own
   parts; what it needs from a later one it reads from ctx only when called. */
/** The store, the message bus and the high-availability part, and what a request is logged and counted with. */
function buildCore({ config, opts }) {
  // behind trusted proxies: the entry the outermost trusted proxy appended (rightmost untrusted hop), never the leftmost, which
  // the client writes itself (security review v80); rate limits count IPv6 clients by their /64 (ipKey)
  // in a cluster (src/cluster/node.js) the routing proxy's X-Trellis-Client-IP is the client, but only on a request that
  // carried the node token (req.trellisClientIp); never a header a client sent itself
  const clientIp = req => req.trellisClientIp || forwardedIp(req.headers["x-forwarded-for"], req.socket.remoteAddress || "unknown", config.trustProxy ? config.trustProxyHops || 1 : 0);
  const { logger = createLogger(config.logLevel, undefined, { secrets: (config.allowInsecureDev ? [] : config.tokens).concat(config.billing ? [config.billing.stripeKey].concat(config.billing.webhookSecrets) : []).concat(busSecrets(config.bus)) }), clock = () => new Date() } = opts;
  const store = new Store(config.dataDir, { maxDataBytes: config.maxDataBytes, secretsJournalMin: config.secretsJournalMin, libraryCacheBytes: (config.libraryCacheMb || 0) * 1024 * 1024 });
  // the message bus (src/bus/index.js; docs/OPERATIONS.md "Message bus"): TRELLIS_BUS=memory (the default) keeps every job,
  // broadcast and event in this process with today's behaviour; amqp / kafka / hybrid add a durable outbox and brokers.
  // opts.bus / opts.busAdapters are test seams (an injected bus, or fake adapters).
  const bus = opts.bus || createBus(config.bus || { kind: "memory" }, { logger, dataDir: config.dataDir, nodeId: config.cluster ? config.cluster.nodeId : null, role: "server", adapters: opts.busAdapters || null });
  const busReady = opts.bus ? Promise.resolve() : bus.start().catch(e => logger.error("message bus did not start", { err: String(e && (e.code || e.message)).slice(0, 200) }));
  const busWiring = createWiring({ bus, config, logger });
  const ha = createHa({ config, logger, store, clock, clientIp }); // src/ha.js
  // per request: the server's own id (X-Request-Id; src/obs.js) and, when opts.httpObs comes from src/node-metrics.js, RED
  // metrics; opts.trustRequestId(req): a request from the cluster's own routing proxy (the node-token check), whose id is
  // kept. The id of a proxy in front is logged apart (upstream_rid) under TRELLIS_SYNC_UPSTREAM_IDS only.
  const httpObs = opts.httpObs || OBS.createHttpObserver({});
  const trustRid = opts.trustRequestId || (() => false);
  return { logger, clock, store, bus, busReady, busWiring, ha, httpObs, trustRid, clientIp };
}
/** The server's identity key and the security layer of requests and answers. */
function buildIdentity({ config, opts, ctx }) {
  const { logger, clock, ha } = ctx;
  // the server's identity key and the request / answer security layer (src/server-key.js, src/transport-sec.js); a standby
  // never makes a key of its own: it serves the primary's, replicated with the data directory
  // a cluster node makes no key either: every node signs with the one shared file (TRELLIS_SYNC_SERVER_KEY_FILE, required by
  // src/config.js), so a library moving to another node keeps its identity; a missing or unreadable file stops the start
  // signed answers v1 (TRELLIS_SYNC_SIG_V1): decided before the key is made, so a new data directory is told from an old one
  const sigV1 = resolveSigV1(config, () => !config.cluster && ha.role() !== "standby");
  const serverKey = opts.serverKey || createServerKey({ config, logger, clock, canCreate: () => !config.cluster && ha.role() !== "standby" });
  if (config.cluster && !opts.serverKey && !serverKey.load()) throw new Error(`no server identity key at ${config.serverKeyFile}: make it once with \`trellis-sync-server key init --file ${config.serverKeyFile}\` and give every node of the cluster that same file`);
  // a primary makes its key at start: a standby's first full copy then holds it (made later, it waits for the feed)
  if (!config.cluster && ha.role() !== "standby" && !opts.serverKey) { try { serverKey.get(); } catch (e) { logger.warn("the server identity key could not be made at start", { err: String(e && e.message).slice(0, 200) }); } }
  const tsec = createTransportSec({ config, logger, clock, serverKey, sigV1 });
  { const w = tsec.startupWarning(); if (w) logger.warn(w); }
  return { sigV1, serverKey, tsec };
}
/** The audit trail, and the library service with what reads and watches it. */
function buildLibrary({ config, ctx }) {
  const { logger, clock, store, busWiring, ha } = ctx;
  // a standby logs its events but writes no audit line of its own; each chained line is also a trellis.event.audit event,
  // connect events a trellis.event.connect, and revocations a trellis.cluster.revoke broadcast (src/bus/wire.js)
  const audit = busWiring.audit(ha.wrapAudit(createAudit(config, logger, { clock })));
  // secret hooks, in this order: tag the options, create, audit the entry, then the bus event (Store secretHooks)
  tagRecoverySecrets(store); // secrets made through a phrase sign-in go when it is turned off or replaced
  auditSecrets(store, audit); // every token / secret address created or revoked lands in DATA_DIR/_audit.log
  busWiring.secretsCreated(store); // a cluster with a broker: proxies forget a cached "unknown" for a new secret's hash
  const service = busWiring.libraryChanged(createService(store, config, clock)); // every write: trellis.event.library-changed (ids only)
  const quota = createQuota({ store, config });
  const publish = createPublish({ store, service, config, clock, quota }); // visitor talk files count against the storage budget
  /** A published item's ref ("page:<id>", "board:<id>", "view:project:<id>", "form:<id>") → the record it copies. */
  const refRecord = ref => { const m = /^(?:(page|board|tree):([A-Za-z0-9_-]{1,80})|view:project:([A-Za-z0-9_-]{1,80})|form:([A-Za-z0-9_-]{1,80}))$/.exec(String(ref || "")); return !m ? null : m[2] ? { coll: "pages", id: m[2] } : { coll: "projects", id: m[3] || m[4] }; };
  const eventStream = createEventStream({ service, store, config, clock, logger, quota }); // wraps the service's write paths to send "changed" nudges
  const models = createModels({ config, send }); // GET /v1/models/… from TRELLIS_SYNC_MODELS_DIR
  return { audit, service, quota, publish, refRecord, eventStream, models };
}
/** Calendar feeds, mail and the scheduled integrations. */
function buildIntegrations({ config, opts, ctx }) {
  const { logger, clock, store, bus, busWiring, service } = ctx;
  const icsFetcher = opts.icsFetcher || createIcsFetcher(config, opts.icsLookup ? { lookup: opts.icsLookup } : {});
  // Outgoing requests to user-supplied addresses use the SSRF-safe fetcher (src/safe-fetch.js); opts.fetch is a test seam.
  const govNotify = GQ.createGovNotify({ store, service, config, clock, logger, fetchImpl: opts.notifyFetch || null, lookup: opts.icsLookup || null }); // off without TRELLIS_SYNC_NOTIFY_API_KEY
  const integrations = govNotify.attach(createIntegrations({ store, service, config, clock, logger, smtp: config.smtp || null, fetchImpl: opts.fetch || null, lookup: opts.icsLookup || null, notify: govNotify.enabled ? govNotify : null, bus }));
  // the trellis.job.email handler: the server's mailer (GOV.UK Notify when on, else SMTP); account mail goes to the
  // opts.accountMail test seam when one is given. With TRELLIS_BUS=memory it runs inside the publisher's call.
  const sendEmailNow = (to, subject, text, kind) => (govNotify.enabled && govNotify.emailOn() ? govNotify.sendEmail(to, subject, text, kind) : config.smtp && config.smtp.host ? require("./smtp").sendMail(Object.assign({}, config.smtp, { to, subject, text })) : Promise.reject(new Error("no mailer configured")));
  busWiring.email((to, subject, text, kind) => (opts.accountMail && /^account-/.test(kind) ? opts.accountMail(to, subject, text, kind) : sendEmailNow(to, subject, text, kind)));
  return { icsFetcher, govNotify, integrations, sendEmailNow };
}
/** The connectors to other tools, and the small services a library's owner uses through this server. */
function buildConnectors({ config, opts, ctx }) {
  const { logger, clock, store, bus, audit, service, integrations, icsFetcher, eventStream } = ctx;
  const mcp = createMcpHandler(service, { integrations, audit }); // every tools/call is audited (src/mcp.js auditCall)
  const imap = createImapWatch({ store, service, config, clock, logger, env: opts.imapEnv || process.env, lookup: opts.icsLookup || null, ca: opts.imapCa || null }); // TLS only, SSRF-checked host
  const linkPreview = createLinkPreview(config, icsFetcher); // wave 9: link cards (same SSRF-safe fetch as calendar feeds)
  const unsplash = createUnsplash(config, { fetchImpl: opts.fetch || unsplashFetch(opts.icsLookup).fetch }); // wave 9: operator-key proxy
  const converter = opts.converter || createConverter(config, { logger, spawn: opts.spawn });
  const caldav = createCalDav(service, config, clock);
  const webapp = createWebApp(config.webDir || null);
  const broker = createBroker(service, config, clock);
  const webdav = createWebdavProxy({ store, config, fetchImpl: opts.webdavFetch || null, lookup: opts.icsLookup || null });
  const nextcloud = createNextcloud({ store, service, config, clock, logger, audit, integrations, fetchImpl: opts.nextcloudFetch || null, lookup: opts.icsLookup || null }); // src/int-nextcloud.js
  const prsync = createPrSync({ fetchImpl: opts.fetch || null, lookup: opts.icsLookup || null, allowHosts: config.sourceAllowHosts });
  const pushHooks = createPushHooks({ store, service, config, clock, logger, icsFetcher, fetchImpl: opts.fetch || null, lookup: opts.icsLookup || null, bus }); // webhooks and Web Push as bus jobs
  const omni = createOmniProject({ store, service, config, clock, logger, integrations, pushHooks, audit, fetchImpl: opts.fetch || null, lookup: opts.icsLookup || null });
  const oauthGoogle = createOAuthGoogle({ config });
  const ws = createWorkspace({ store, service, config, clock, logger, audit, integrations, notify: (n, ev, data) => eventStream.notify(n, ev, data) }); // src/int-ws.js
  integrations.setTokenProvider(ws.tokenFor); // Microsoft task sources may use the workspace connection's token
  return { mcp, imap, linkPreview, unsplash, converter, caldav, webapp, broker, webdav, nextcloud, prsync, pushHooks, omni, oauthGoogle, ws };
}
/** The libraries served, shared spaces, and the channels between their members and between devices. */
function buildSpaces({ config, ctx }) {
  const { logger, clock, store, audit, service, quota, eventStream, pushHooks } = ctx;
  const nsList = config.tokenHashes || config.tokens.map(sha256); // plain tokens hashed + TRELLIS_SYNC_TOKEN_HASHES
  const nsSet = new Set(nsList); // a cluster node adds the libraries moved onto it (src/cluster/node.js)
  const spaces = config.spaces ? createSpaces({ store, config, clock, audit, nsSet, quota, service, logger }) : null; // off: no space code runs
  // the live channel of shared spaces (src/live.js): with spaces on unless TRELLIS_SYNC_LIVE=0; memory only, one process
  const checkMessage = (channel, value) => ctx.gate.checkMessage(channel, value); // bound late: the gate is built below
  const live = spaces && config.live ? createLive({ spaces, config, clock, logger, checkMessage }) : null;
  if (live) { spaces.setLive(live); eventStream.watch(live.watcher); }
  if (spaces) spaces.setPush(pushHooks); // pushes to members (mentions; src/space-collab.js)
  const signal = config.signal ? createSignal({ config, clock, checkMessage }) : null;
  return { nsList, nsSet, spaces, checkMessage, live, signal };
}
/** Devices, and the limits on failed sign-ins and on requests. */
function buildSignIn({ config, opts, ctx }) {
  const { logger, clock, store, audit, ha, eventStream, pushHooks, nsSet } = ctx;
  // rate-limit windows run on the app's clock (opts.clock), like token lifetimes; only elapsed real time (request
  // durations, drains, probe throttles) reads Date.now() directly
  const nowMs = () => clock().getTime();
  const authFails = createLimiter(config.rateWindowMs, config.authFailMax, nowMs);
  // tokens no device removal revokes (made with the setup key, or before device tagging): listed, revocable, and a
  // legacy one stops after TRELLIS_SYNC_LEGACY_TOKEN_DAYS when that is set (src/untied-tokens.js)
  const untied = createUntiedTokens({ store, config, clock, audit, canWrite: () => !config.cluster && ha.role() !== "standby" });
  untied.mark(); untied.guard();
  // bound late: the administration is built below (it needs devices)
  const devices = createDevices({ store, config, clock, audit, eventStream, pushHooks, logger, nsSet, authFails, adminEnrolled: () => !!ctx.admin && ctx.admin.enrolled(), untied }); // src/devices.js
  const accessWatch = createAccessWatch({ store, config, clock, audit, logger, tell: (ns, ev) => devices.activity(ns, ev) });
  const decoys = createDecoys({ store, clock, accessWatch, libraries: () => [...nsSet] }); // its filter first: src/decoy.js
  decoys.watch(); accessWatch.watch();
  config.outPaused = accessWatch.paused; // after "Cut everything off": src/ns-jobs.js, src/push-hooks.js
  const requests = createLimiter(config.rateWindowMs, config.rateMax, nowMs);
  const perToken = createLimiter(config.rateWindowMs, config.tokenRateMax == null ? 1200 : config.tokenRateMax, nowMs);
  const convertRate = createLimiter(config.convertRateWindowMs || 60000, config.convertRateMax == null ? 10 : config.convertRateMax, nowMs); // per token, POST /v1/convert
  // round 10 (N1, server half): each link preview fetches a stranger's page; 60 a minute per token (TRELLIS_SYNC_PREVIEW_RATE_MAX, 0 = off)
  const PREVIEW_MAX = process.env.TRELLIS_SYNC_PREVIEW_RATE_MAX ? Number(process.env.TRELLIS_SYNC_PREVIEW_RATE_MAX) : opts.previewRateMax != null ? opts.previewRateMax : 60;
  const previewRate = createLimiter(60000, Number.isFinite(PREVIEW_MAX) ? PREVIEW_MAX : 60, nowMs);
  const tokenKey = auth => auth.kind === "full" ? "ns:" + auth.ns : `${auth.kind}:${auth.id || auth.ns}`;
  const tooMany = (res, msg) => send(res, 429, { error: msg || "too many requests" }, { "Retry-After": String(Math.ceil(config.rateWindowMs / 1000)) });
  return { authFails, untied, devices, accessWatch, decoys, requests, perToken, convertRate, PREVIEW_MAX, previewRate, tokenKey, tooMany };
}
/** How this server names itself in the links it builds. */
function buildAddresses({ config, ctx }) {
  const { logger } = ctx;
  /**
   * The base of absolute links this server builds (calendar, webhook, push and published-page addresses, the status feed,
   * the admin sign-in redirect): TRELLIS_SYNC_PUBLIC_URL when set. Else, behind a trusted proxy, its X-Forwarded-Host /
   * -Proto or the Host it passed on (when well formed); else the request's Host, but only a host this server is known by (src/http-util.js
   * createSelfHostCheck: loopback, the listen host, this machine's names and addresses, TRELLIS_SYNC_ALLOWED_HOSTS). Any
   * other Host is the client's own invention (Host header poisoning: a cached public status feed or a stored webhook
   * address pointing at another site), so the base is then http://localhost:<port> and a warning names the fix once.
   */
  const selfHost = createSelfHostCheck(config);
  let warnedHost = false;
  const publicBase = req => {
    if (config.publicUrl) return config.publicUrl;
    const fwd = config.trustProxy || !!req.trellisProxied;
    const fproto = forwardedProto(req, config);
    const proto = fproto === "https" || fproto === "http" ? fproto : req.socket.encrypted ? "https" : "http";
    const fhost = fwd && req.headers["x-forwarded-host"] ? String(req.headers["x-forwarded-host"]).split(",")[0].trim() : "";
    if (fhost && hostnameOf(fhost)) return `${proto}://${fhost}`; // set by a proxy the operator trusts
    const host = String(req.headers.host || "").trim(), name = hostnameOf(host);
    // behind a trusted proxy the Host it passes on is the site it served (Caddy, nginx `proxy_set_header Host $host`)
    if (name && (fwd || selfHost(name))) return `${proto}://${host}`;
    if (host && !warnedHost) { warnedHost = true; logger.warn("a request named a host this server does not know; links use localhost. Set TRELLIS_SYNC_PUBLIC_URL (or TRELLIS_SYNC_ALLOWED_HOSTS)", { host: host.slice(0, 100) }); }
    return `${proto}://localhost:${config.port}`;
  };
  return { selfHost, publicBase };
}
/** Administration, the public API and the connect endpoint, and the inbound gate over every route. */
function buildAdministration({ config, opts, late, ctx }) {
  const { logger, clock, store, audit, service, ha, serverKey, devices, spaces, nsSet, authFails, perToken, pushHooks, clientIp, publicBase } = ctx;
  // server administration (src/admin.js): admin accounts with TOTP, sessions, the audit log viewer; single sign-on when configured
  const oidc = (GQ.wantsGovOidc(config) ? GQ.createGovOidc : createOidc)({ config, clock, fetchImpl: opts.oidcFetch || null });
  const publicApi = GQ.createPublicApi({ store, service, config, clock, audit, authenticate: req => late.authenticateProven(req).then(a => { late.noteCredential(a); return a; }), perToken, pushHooks }); // /api/v1 (TRELLIS_SYNC_PUBLIC_API=1); a credential bound to a device key needs its proof there too (5h)
  const connect = createConnect({ store, service, config, clock, audit, providers: opts.connectProviders || [] }); // /v1/connect, /v1/connectors (off per library until its owner turns it on)
  // the inbound gate (src/inbound.js, docs/SECURITY-MODEL.md "Inbound gate"): one route register for every surface
  const gate = Inbound.createGate({ routes: buildRoutes(config, { apiRoutes: publicApi.ROUTES }), messages: MESSAGES, config, logger });
  const admin = createAdmin({ config, store, devices, spaces, audit, logger, clock, authFails, nsSet, publicBase, clientIp, oidc, ha, serverKey });
  return { oidc, publicApi, connect, gate, admin };
}
/** The public edge: status page, abuse controls, abuse reports. */
function buildEdge({ config, late, ctx }) {
  const { logger, clock, store, audit, ha, publish, pushHooks, admin, clientIp, publicBase } = ctx;
  admin.startupCheck(); // a warning while the setup key still administers the server (no administrator with a second factor)
  // package p-edge (src/edge.js): status page, abuse controls (app.edge.abuse for the accounts code), abuse reports
  const edge = createEdge({ config, store, audit, logger, clock, admin, ha, publish, clientIp, publicBase, isDraining: () => late.isDraining(), nodeMap: config.cluster ? () => { const c = late.cluster(); return c ? c.map() : null; } : null });
  edge.start();
  /**
   * The hosted-service abuse check (src/edge-abuse.js; TRELLIS_SYNC_ABUSE=1, else it allows) for publishing an item and
   * creating a webhook: the check sign-ups pass (limits per address, network and library, bans), without a proof of work
   * (API clients and the app's publish dialog can't solve one); in a cluster the control node decides (abuse.decide).
   * Rejects with the standard refusal (src/edge-abuse.js refusalError: 403 banned, else 429; Retry-After).
   */
  async function abuseGate(kind, ns) {
    const c = requestContext.getStore();
    const v = await edge.abuse.decide(kind, { ip: (c && c.ip) || "unknown", ns, noPow: true }); // cluster-wide when a control node decides
    if (v.action !== "allow") throw refusalError(v);
  }
  pushHooks.setAbuseGate(ns => abuseGate("webhook", ns)); // new outgoing and incoming webhooks (/v1/hooks, /api/v1/webhooks)
  return { edge, abuseGate };
}
/** Hosted accounts and billing (null when off). */
function buildHosting({ config, opts, ctx }) {
  const { logger, clock, store, bus, audit, service, quota, ha, tsec, govNotify, eventStream, live, nsSet, devices, spaces, authFails, admin, edge, clientIp, publicBase } = ctx;
  // hosted accounts (src/accounts.js; TRELLIS_SYNC_SAAS=1): sign-up, sessions, organisations, export and deletion; null when off
  // account mail is a trellis.job.email job too (kind "account-…"); the handler above sends it (or hands it to opts.accountMail)
  const accountMail = (to, subject, text, kind) => bus.job("trellis.job.email", { to: String(to), subject: String(subject), text: String(text), kind: String(kind || "").slice(0, 64) });
  const accounts = config.saas ? require("./accounts").createAccounts({ store, config, clock, audit, logger, nsSet, devices, spaces, quota, service, eventStream, live, ha, publicBase, clientIp, authFails, abuse: edge.abuse, mail: config.smtp || govNotify.enabled || opts.accountMail ? accountMail : null }) : null;
  if (accounts) tsec.setSessionIdOf(accounts.sessionIdOf); // signed answers name the cookie session (X-Trellis-Session)
  if (accounts) { admin.setAccounts(accounts); if (!config.publicUrl) logger.warn("hosted accounts are on but TRELLIS_SYNC_PUBLIC_URL is unset: account e-mails can't carry links (docs/saas.md)"); }
  // package p-billing (src/billing.js; TRELLIS_SYNC_BILLING=stripe): plans, Stripe Checkout / portal / webhooks; null when off
  const billing = accounts && config.billing ? require("./billing").createBilling({ config, accounts, store, audit, logger, clock, admin, publicBase, retryDelayMs: opts.billingRetryMs }) : null;
  if (billing) { billing.start(); if (!config.billing.liveMode) logger.warn("billing runs with a Stripe test key: no real payments (docs/saas.md \"Billing\")"); }
  return { accountMail, accounts, billing };
}

const SECTIONS = [buildCore, buildIdentity, buildLibrary, buildIntegrations, buildConnectors, buildSpaces, buildSignIn, buildAddresses, buildAdministration, buildEdge, buildHosting];
/** Build every part of the server (see the header). */
function buildContext(config, opts = {}, late = {}) {
  if (config.sealKeyFile) sealerFor(config.dataDir).keepKeyIn(config.sealKeyFile);
  limitOutgoing(config.outgoingHosts); // before anything can send (src/safe-fetch.js)
  const ctx = {};
  for (const build of SECTIONS) Object.assign(ctx, build({ config, opts, late, ctx }));
  return ctx;
}

module.exports = { buildContext, tagRecoverySecrets };
