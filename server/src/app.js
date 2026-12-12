"use strict";
const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { Store, sha256, etagOf, markWrote } = require("./store");
const HAF = require("./ha-feed"); // replication change feed (package n-ha)
const { createService, isEncrypted } = require("./service");
const { createPublish } = require("./publish"); // docs wave: public read-only pages, views and intake forms (/p/<slug>)
const { securityTxt } = require("./security-txt"); // /.well-known/security.txt
const { createMcpHandler, grantOf: mcpGrantOf, SCOPES: MCP_SCOPES } = require("./mcp");
const { createBroker } = require("./broker");
const { buildIcs } = require("./ics");
const { handleAreasSections } = require("./areas-sections");
const { readInbound, emailToTask } = require("./email-in");
const { createLogger, redactPath } = require("./log");
const { createCalDav } = require("./caldav");
const { createIntegrations } = require("./integrations");
const { createWebApp } = require("./webapp");
const { createIcsFetcher } = require("./fetch-ics");
const { createSafeFetch } = require("./safe-fetch"); // SSRF-safe outgoing requests (audit round 8)
const { importTaskwarrior } = require("./tw-import"); // POST /v1/import: Taskwarrior JSON through the app's import plan
const { createWebdavProxy } = require("./webdav-proxy"); // /v1/webdav: the web page's WebDAV folder through this server
const { createNextcloud } = require("./int-nextcloud"); // wave Q: Nextcloud / CalDAV accounts, Talk and Matrix notices, suite presets
const { createLinkPreview } = require("./link-preview");
const { createUnsplash } = require("./unsplash");
const { createConverter } = require("./convert"); // optional LibreOffice conversion (POST /v1/convert), off by default
const { createPrSync } = require("./prsync"); // work items: pull / merge requests through the SSRF-safe fetcher
const { createW10Int } = require("./w10-int"); // wave 10: Web Push, webhooks, plug-in download
const { createOmniProject } = require("./int-omniproject"); // OmniProject hub: source extras, notifications, webhook
const { createOAuthGoogle } = require("./oauth-google"); // Google sign-in for the web page's two-way calendar sync (client secret kept here)
const { createWorkspace } = require("./int-ws"); // wave Q: Microsoft 365 / Google Workspace connections held by this server (off until configured)
const { createW10Data } = require("./w10-data"); // wave 10: SSE push channel + presence, large-attachment blob store
const Pages = require("./pages");
const { createImapWatch } = require("./imap-watch"); // round 10 (244): e-mail capture by watching an IMAP folder
const { createQuota } = require("./quota"); // wave 11 (SRV-01): one storage budget per namespace over all of attachments/
const { createModels } = require("./models"); // wave H: speech models for the app's offline transcription (/v1/models)
const T = require("./trellis");
const { readBody, readJson, send, sendError, sendFile, openFile, parseMultipart, parseQuery, pageWindow, truthy, HttpError, createSelfHostCheck, hostnameOf } = require("./http-util");
/** A path segment, percent-decoded; malformed encoding is a 400, not a URIError (500). */
const decodeSeg = x => { try { return decodeURIComponent(x); } catch { throw new HttpError(400, "invalid percent-encoding in the path"); } };
// wave 11 security pass (docs/SECURITY-MODEL.md): headers, limiter, prototype-safe JSON, audit trail
const { applyBaseHeaders, createLimiter, createAudit, auditSecrets, requestContext, requestGuard, safeJsonParse, forwardedIp, ipKey, safeEqual } = require("./security");
const { createSpaces } = require("./spaces");
const { createSignal } = require("./signal"); // direct sync's signalling relay (/v1/signal, step P6): off unless TRELLIS_SYNC_SIGNAL[_ONLY]=1
const { createDevices } = require("./devices"); // per-device credentials, removal, pairing, the setup key (package j-devices)
const { createAdmin } = require("./admin"); // server administration with a second factor, /admin (package l-auth)
const { createOidc } = require("./oidc"); // optional single sign-on for administrators (TRELLIS_SYNC_OIDC_*)
const { createConnect } = require("./connect"); // the generic, sanitised connect endpoint for outside providers (src/connect-providers.js)
const GQ = { ...require("./int-gov-oidc"), ...require("./int-gov-notify"), ...require("./int-api") }; // wave Q: government sign-in presets, GOV.UK Notify, the public API /api/v1
const { createUntiedTokens } = require("./untied-tokens");
const { createHa } = require("./ha"); // warm standby: roles, readiness, the replica API, promotion, fencing (package n-ha)
const OBS = require("./obs"); // request ids, request observer (package o-ops; metrics: src/node-metrics.js)
const { createEdge } = require("./edge"); // package p-edge: public status page, abuse controls, abuse reports (all off by default)
const { refusalError } = require("./edge-abuse"); // the standard refusal of an abuse verdict
const { createLive } = require("./live");
const { createBus } = require("./bus"); // the message bus: jobs, cluster broadcasts and events (TRELLIS_BUS; memory by default)
const { createWiring } = require("./bus/wire");
const { busSecrets } = require("./bus/config");
const Inbound = require("./inbound"); // the inbound gate: every request is checked against src/inbound-routes.js before any handler runs
const { createServerKey } = require("./server-key"); // the server's identity key (docs/SECURITY-MODEL.md 5h)
const { createTransportSec, resolveSigV1 } = require("./transport-sec"); // signed answers, device proofs, plain-http refusal (5h)
const { buildRoutes, MESSAGES } = require("./inbound-routes"); // shared spaces' live channel (/v1/live, step S6): presence, cursors, "changed" // shared spaces (TRELLIS_SYNC_SPACES=1): member tokens, the role gate (src/space-authz.js)

const VERSION = require("../package.json").version;
const ORPHAN_GRACE_MS = 5 * 60 * 1000;
/* Capture webhook audio (Mindwtr): accepted recording types, by extension. */
const AUDIO_TYPES = { ".m4a": "audio/mp4", ".mp4": "audio/mp4", ".aac": "audio/aac", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".webm": "audio/webm" };
const AUDIO_BY_MIME = { "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/m4a": ".m4a", "video/mp4": ".mp4", "audio/aac": ".aac", "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav", "audio/ogg": ".ogg", "audio/webm": ".webm", "video/webm": ".webm" };
function captureAudioExt(filename, contentType) {
  const ext = path.extname(String(filename || "")).toLowerCase();
  if (AUDIO_TYPES[ext]) return ext;
  return AUDIO_BY_MIME[String(contentType || "").toLowerCase().split(";")[0].trim()] || null;
}
const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml", ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".json": "application/json", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".mp4": "video/mp4", ".webm": "video/webm", ".aac": "audio/aac", ".ogg": "audio/ogg" };
const CLAUDE_ORIGINS = [/^https:\/\/claude\.ai$/, /^https:\/\/([a-z0-9-]+\.)*claude\.ai$/, /^https:\/\/([a-z0-9-]+\.)*claude\.com$/];

/* createLimiter: src/security.js (fixed window per key). */
/** Routes the per-IP API limit applies to; everything else is the web app's static files (exempt: several devices installing
    the PWA behind one NAT must not hit 429), counted only when no file answered. */
const API_PATH = /^\/(v1|api|dav|mcp|broker|calendar|push|hooks|admin|\.well-known)(\/|$)/;
/** Routes outside API_PATH that act for a library (published pages and forms, Slack and OmniProject capture, workspace
    OAuth pages): a standby or fenced server answers them 503 like the API; so is any request that is not a GET/HEAD/OPTIONS. */
const CLIENT_PATH = /^\/(p|slack|omni|oauth)(\/|$)/;
const SAFE_METHOD = new Set(["GET", "HEAD", "OPTIONS"]);
/** If-None-Match (round 10, N7): null when absent, ["*"], or the listed tags without W/; a malformed header is a 400. */
function parseIfNoneMatch(h) {
  if (h === undefined || h === null || h === "") return null;
  const v = String(h).trim();
  if (v === "*") return ["*"];
  const parts = v.split(",").map(x => x.trim());
  if (!parts.length || parts.some(x => !/^(?:W\/)?"[\x21\x23-\x7e]*"$/.test(x))) throw new HttpError(400, "malformed If-None-Match header");
  return parts.map(x => x.replace(/^W\//, ""));
}
/** A record's strong ETag: the hash of its JSON. */
const recordTag = r => etagOf(JSON.stringify(r));
/** The attachment store path rel (under /v1/attachments/) as an attachment entry of the app names it: path, blob
    (blobs/<sha256>), id (capture/<file>) or url (…/v1/attachments/<rel>). */
function entryIsFile(a, rel) {
  if (!a || typeof a !== "object") return false;
  const p = x => typeof x === "string" && x.split(/[?#]/)[0].replace(/^(?:[a-z][a-z0-9+.-]*:\/\/[^/]*)?\/?(?:v1\/)?(?:attachments\/)?/i, "") === rel;
  return p(a.path) || (typeof a.blob === "string" && "blobs/" + a.blob === rel) || a.id === rel || (typeof a.url === "string" && /\/v1\/attachments\//.test(a.url) && p(a.url.slice(a.url.indexOf("/v1/attachments/"))));
}
/** The attachment ids under which record r holds the file at rel (its attachments list, a page's synced history), or null. */
function attachmentHeld(r, rel) {
  const ids = [];
  if (Array.isArray(r.attachments)) for (const a of r.attachments) if (entryIsFile(a, rel)) ids.push(typeof a.id === "string" ? a.id : "");
  if (Array.isArray(r.hist)) for (const h of r.hist) if (h && typeof h === "object" && typeof h.blob === "string" && "blobs/" + h.blob === rel) ids.push("");
  return ids.length ? ids.filter(Boolean) : null;
}
/** Does record r show one of the attachments ids inline (app/src/lib/fileobj.js uses: attachment:<id>, att:<id>,
    data-att="<id>" in its text or properties, a whiteboard element's att)? */
function showsAttachment(r, ids) {
  if (Array.isArray(r.edgeless) && r.edgeless.some(el => el && typeof el === "object" && ids.has(el.att))) return true;
  const text = JSON.stringify(r); const re = /(?:attachment:|att:|data-att=\\?")([A-Za-z0-9_-]{1,80})/g; let m;
  while ((m = re.exec(text))) if (ids.has(m[1])) return true;
  return false;
}
/** Whether an If-Match header (absent and "*" match anything; a weak tag counts as its strong form) names another version of cur. */
const staleIfMatch = (ifMatch, cur) => !!ifMatch && ifMatch !== "*" && ifMatch.replace(/^W\//, "") !== recordTag(cur);
/** Capability flags GET /v1/health lists for an authenticated caller (round 10, N7). */
const CAPABILITIES = { taskVersions: true, reopen: true, restore: true, people: true, sectionCreate: true, sectionRename: true, areaFindOrCreate: true, imapCapture: true, comments: true, recovery: true, devices: true }; // devices: /v1/devices (per-device credentials, j-devices) // recovery: PUT /v1/recovery (phrase sign-in, wave G)

/** Wrap store.createSecret so a secret created by a request that signed in with the recovery phrase's token (API and
 * capture tokens, secret addresses, webhooks, shared-space member tokens …) carries viaRecovery = that library's ns, and
 * DELETE /v1/recovery (or replacing the sign-in) revokes it too (store.revokeViaRecovery): a device that signed in with
 * the words keeps nothing once the phrase sign-in is off. Likewise a secret created with a device credential carries
 * viaDevice = "<ns>:<device id>" and goes when that device is removed (src/devices.js; the phrase sign-in a device
 * registered included). Device entries themselves are never tagged. A shared-space member token made by a request that
 * presented a library's full token (POST /v1/spaces, or POST /v1/join with the optional Authorization) carries lib = that
 * library's ns, so a hosted organisation can take the person out of its spaces when they leave it (spaces
 * removeLibraryMembers). The request is read from requestContext (set in route). */
function tagRecoverySecrets(store) {
  const c0 = store.createSecret.bind(store);
  store.createSecret = function (ns, kind, opts = {}) {
    const c = requestContext.getStore(); const via = c && c.viaRecovery; const dev = c && c.viaDevice;
    const tag = {};
    if (via && kind !== "recovery" && kind !== "device") tag.viaRecovery = via;
    if (dev && kind !== "device") tag.viaDevice = dev;
    if (kind === "member" && c && c.lib) tag.lib = c.lib; // the library a member token was made for (hosted organisations)
    return c0(ns, kind, Object.keys(tag).length ? Object.assign({}, opts, { extra: Object.assign({}, opts.extra || {}, tag) }) : opts);
  };
  return store;
}

function createApp(config, opts = {}) {
  // the log scrubs library tokens and, with billing on, the Stripe keys (never logged on purpose; this is the safety net)
  const { logger = createLogger(config.logLevel, undefined, { secrets: (config.allowInsecureDev ? [] : config.tokens).concat(config.billing ? [config.billing.stripeKey].concat(config.billing.webhookSecrets) : []).concat(busSecrets(config.bus)) }), clock = () => new Date() } = opts;
  const store = new Store(config.dataDir, { maxDataBytes: config.maxDataBytes, secretsJournalMin: config.secretsJournalMin, libraryCacheBytes: (config.libraryCacheMb || 0) * 1024 * 1024 });
  // the message bus (src/bus/index.js; docs/OPERATIONS.md "Message bus"): TRELLIS_BUS=memory (the default) keeps every job,
  // broadcast and event in this process with today's behaviour; amqp / kafka / hybrid add a durable outbox and brokers.
  // opts.bus / opts.busAdapters are test seams (an injected bus, or fake adapters).
  const bus = opts.bus || createBus(config.bus || { kind: "memory" }, { logger, dataDir: config.dataDir, nodeId: config.cluster ? config.cluster.nodeId : null, role: "server", adapters: opts.busAdapters || null });
  const busReady = opts.bus ? Promise.resolve() : bus.start().catch(e => logger.error("message bus did not start", { err: String(e && (e.code || e.message)).slice(0, 200) }));
  const busWiring = createWiring({ bus, config, logger });
  const ha = createHa({ config, logger, store, clock, clientIp: req => clientIp(req) }); // src/ha.js
  // per request: the server's own id (X-Request-Id; src/obs.js) and, when opts.httpObs comes from src/node-metrics.js, RED
  // metrics; opts.trustRequestId(req): a request from the cluster's own routing proxy (the node-token check), whose id is
  // kept. The id of a proxy in front is logged apart (upstream_rid) under TRELLIS_SYNC_UPSTREAM_IDS only.
  const httpObs = opts.httpObs || OBS.createHttpObserver({});
  const trustRid = opts.trustRequestId || (() => false);
  let draining = false; // src/drain.js: SIGTERM received; /ready answers 503 and every answer closes its connection
  const open = new Set(); // responses not finished yet (setDraining marks those whose headers are not out yet)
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
  // a standby logs its events but writes no audit line of its own; each chained line is also a trellis.event.audit event,
  // connect events a trellis.event.connect, and revocations a trellis.cluster.revoke broadcast (src/bus/wire.js)
  const audit = busWiring.audit(ha.wrapAudit(createAudit(config, logger)));
  auditSecrets(store, audit); // every token / secret address created or revoked lands in DATA_DIR/_audit.log
  tagRecoverySecrets(store); // secrets made through a phrase sign-in go when it is turned off or replaced
  busWiring.secretsCreated(store); // a cluster with a broker: proxies forget a cached "unknown" for a new secret's hash
  const service = busWiring.libraryChanged(createService(store, config, clock)); // every write: trellis.event.library-changed (ids only)
  const quota = createQuota({ store, config });
  const publish = createPublish({ store, service, config, clock, quota }); // visitor talk files count against the storage budget
  /** A published item's ref ("page:<id>", "board:<id>", "view:project:<id>", "form:<id>") → the record it copies. */
  const refRecord = ref => { const m = /^(?:(page|board):([A-Za-z0-9_-]{1,80})|view:project:([A-Za-z0-9_-]{1,80})|form:([A-Za-z0-9_-]{1,80}))$/.exec(String(ref || "")); return !m ? null : m[2] ? { coll: "pages", id: m[2] } : { coll: "projects", id: m[3] || m[4] }; };
  const w10d = createW10Data({ service, store, config, clock, logger, quota }); // wraps the service's write paths to send "changed" nudges
  const models = createModels({ config, send }); // GET /v1/models/… from TRELLIS_SYNC_MODELS_DIR
  const icsFetcher = opts.icsFetcher || createIcsFetcher(config, opts.icsLookup ? { lookup: opts.icsLookup } : {});
  // Outgoing requests to user-supplied addresses use the SSRF-safe fetcher (src/safe-fetch.js); opts.fetch is a test seam.
  const govNotify = GQ.createGovNotify({ store, service, config, clock, logger, fetchImpl: opts.notifyFetch || null, lookup: opts.icsLookup || null }); // off without TRELLIS_SYNC_NOTIFY_API_KEY
  const integrations = govNotify.attach(createIntegrations({ store, service, config, clock, logger, smtp: config.smtp || null, fetchImpl: opts.fetch || null, lookup: opts.icsLookup || null, notify: govNotify.enabled ? govNotify : null, bus }));
  // the trellis.job.email handler: the server's mailer (GOV.UK Notify when on, else SMTP); account mail goes to the
  // opts.accountMail test seam when one is given. With TRELLIS_BUS=memory it runs inside the publisher's call.
  const sendEmailNow = (to, subject, text, kind) => (govNotify.enabled && govNotify.emailOn() ? govNotify.sendEmail(to, subject, text, kind) : config.smtp && config.smtp.host ? require("./smtp").sendMail(Object.assign({}, config.smtp, { to, subject, text })) : Promise.reject(new Error("no mailer configured")));
  busWiring.email((to, subject, text, kind) => (opts.accountMail && /^account-/.test(kind) ? opts.accountMail(to, subject, text, kind) : sendEmailNow(to, subject, text, kind)));
  const mcp = createMcpHandler(service, { integrations, audit }); // every tools/call is audited (src/mcp.js auditCall)
  const imap = createImapWatch({ store, service, config, clock, logger, env: opts.imapEnv || process.env, lookup: opts.icsLookup || null, ca: opts.imapCa || null }); // TLS only, SSRF-checked host
  const linkPreview = createLinkPreview(config, icsFetcher); // wave 9: link cards (same SSRF-safe fetch as calendar feeds)
  const unsplash = createUnsplash(config, { fetchImpl: opts.fetch || createSafeFetch({ redirect: "follow", timeoutMs: 10000, maxBytes: 5 * 1024 * 1024, agent: "TrellisSync-unsplash", lookup: opts.icsLookup || undefined }).fetch }); // wave 9: operator-key proxy
  const converter = opts.converter || createConverter(config, { logger, spawn: opts.spawn });
  const caldav = createCalDav(service, config, clock);
  const webapp = createWebApp(config.webDir || null);
  const broker = createBroker(service, config, clock);
  const webdav = createWebdavProxy({ store, config, fetchImpl: opts.webdavFetch || null, lookup: opts.icsLookup || null });
  const nextcloud = createNextcloud({ store, service, config, clock, logger, audit, integrations, fetchImpl: opts.nextcloudFetch || null, lookup: opts.icsLookup || null }); // src/int-nextcloud.js
  const prsync = createPrSync({ fetchImpl: opts.fetch || null, lookup: opts.icsLookup || null, allowHosts: config.sourceAllowHosts });
  const w10i = createW10Int({ store, service, config, clock, logger, icsFetcher, fetchImpl: opts.fetch || null, lookup: opts.icsLookup || null, bus }); // webhooks and Web Push as bus jobs
  const omni = createOmniProject({ store, service, config, clock, logger, integrations, w10i, audit, fetchImpl: opts.fetch || null, lookup: opts.icsLookup || null });
  const oauthGoogle = createOAuthGoogle({ config });
  const ws = createWorkspace({ store, service, config, clock, logger, audit, integrations, notify: (n, ev, data) => w10d.notify(n, ev, data) }); // src/int-ws.js
  integrations.setTokenProvider(ws.tokenFor); // Microsoft task sources may use the workspace connection's token
  const nsList = config.tokenHashes || config.tokens.map(sha256); // plain tokens hashed + TRELLIS_SYNC_TOKEN_HASHES
  const nsSet = new Set(nsList); // a cluster node adds the libraries moved onto it (src/cluster/node.js)
  const spaces = config.spaces ? createSpaces({ store, config, clock, audit, nsSet, quota, service, logger }) : null; // off: no space code runs
  // the live channel of shared spaces (src/live.js): with spaces on unless TRELLIS_SYNC_LIVE=0; memory only, one process
  const checkMessage = (channel, value) => gate.checkMessage(channel, value); // bound late: the gate is built below
  const live = spaces && config.live ? createLive({ spaces, config, clock, logger, checkMessage }) : null;
  if (live) { spaces.setLive(live); w10d.watch(live.watcher); }
  if (spaces) spaces.setPush(w10i); // pushes to members (mentions; src/space-collab.js)
  const signal = config.signal ? createSignal({ config, clock, checkMessage }) : null;
  const authFails = createLimiter(config.rateWindowMs, config.authFailMax);
  let admin = null; // set below (it needs devices; devices asks it whether an administrator is enrolled)
  // tokens no device removal revokes (made with the setup key, or before device tagging): listed, revocable, and a
  // legacy one stops after TRELLIS_SYNC_LEGACY_TOKEN_DAYS when that is set (src/untied-tokens.js)
  const untied = createUntiedTokens({ store, config, clock, audit, canWrite: () => !config.cluster && ha.role() !== "standby" });
  untied.mark(); untied.guard();
  const devices = createDevices({ store, config, clock, audit, w10d, w10i, logger, nsSet, authFails, adminEnrolled: () => !!admin && admin.enrolled(), untied }); // src/devices.js
  const requests = createLimiter(config.rateWindowMs, config.rateMax);
  const perToken = createLimiter(config.rateWindowMs, config.tokenRateMax == null ? 1200 : config.tokenRateMax);
  const convertRate = createLimiter(config.convertRateWindowMs || 60000, config.convertRateMax == null ? 10 : config.convertRateMax); // per token, POST /v1/convert
  // round 10 (N1, server half): each link preview fetches a stranger's page; 60 a minute per token (TRELLIS_SYNC_PREVIEW_RATE_MAX, 0 = off)
  const PREVIEW_MAX = process.env.TRELLIS_SYNC_PREVIEW_RATE_MAX ? Number(process.env.TRELLIS_SYNC_PREVIEW_RATE_MAX) : opts.previewRateMax != null ? opts.previewRateMax : 60;
  const previewRate = createLimiter(60000, Number.isFinite(PREVIEW_MAX) ? PREVIEW_MAX : 60);
  const tokenKey = auth => auth.kind === "full" ? "ns:" + auth.ns : `${auth.kind}:${auth.id || auth.ns}`;
  const tooMany = (res, msg) => send(res, 429, { error: msg || "too many requests" }, { "Retry-After": String(Math.ceil(config.rateWindowMs / 1000)) });

  // behind trusted proxies: the entry the outermost trusted proxy appended (rightmost untrusted hop), never the leftmost, which
  // the client writes itself (security review v80); rate limits count IPv6 clients by their /64 (ipKey)
  // in a cluster (src/cluster/node.js) the routing proxy's X-Trellis-Client-IP is the client, but only on a request that
  // carried the node token (req.trellisClientIp); never a header a client sent itself
  const clientIp = req => req.trellisClientIp || forwardedIp(req.headers["x-forwarded-for"], req.socket.remoteAddress || "unknown", config.trustProxy ? config.trustProxyHops || 1 : 0);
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
    const fproto = fwd && req.headers["x-forwarded-proto"] ? String(req.headers["x-forwarded-proto"]).split(",")[0].trim().toLowerCase() : "";
    const proto = fproto === "https" || fproto === "http" ? fproto : req.socket.encrypted ? "https" : "http";
    const fhost = fwd && req.headers["x-forwarded-host"] ? String(req.headers["x-forwarded-host"]).split(",")[0].trim() : "";
    if (fhost && hostnameOf(fhost)) return `${proto}://${fhost}`; // set by a proxy the operator trusts
    const host = String(req.headers.host || "").trim(), name = hostnameOf(host);
    // behind a trusted proxy the Host it passes on is the site it served (Caddy, nginx `proxy_set_header Host $host`)
    if (name && (fwd || selfHost(name))) return `${proto}://${host}`;
    if (host && !warnedHost) { warnedHost = true; logger.warn("a request named a host this server does not know; links use localhost. Set TRELLIS_SYNC_PUBLIC_URL (or TRELLIS_SYNC_ALLOWED_HOSTS)", { host: host.slice(0, 100) }); }
    return `${proto}://localhost:${config.port}`;
  };
  // server administration (src/admin.js): admin accounts with TOTP, sessions, the audit log viewer; single sign-on when configured
  const oidc = (GQ.wantsGovOidc(config) ? GQ.createGovOidc : createOidc)({ config, clock, fetchImpl: opts.oidcFetch || null });
  const publicApi = GQ.createPublicApi({ store, service, config, clock, audit, authenticate: req => authenticateProven(req).then(a => { noteCredential(a); return a; }), perToken, w10i }); // /api/v1 (TRELLIS_SYNC_PUBLIC_API=1); a credential bound to a device key needs its proof there too (5h)
  const connect = createConnect({ store, service, config, clock, audit, providers: opts.connectProviders || [] }); // /v1/connect, /v1/connectors (off per library until its owner turns it on)
  // the inbound gate (src/inbound.js, docs/SECURITY-MODEL.md "Inbound gate"): one route register for every surface
  const gate = Inbound.createGate({ routes: buildRoutes(config, { apiRoutes: publicApi.ROUTES }), messages: MESSAGES, config, logger });
  admin = createAdmin({ config, store, devices, spaces, audit, logger, clock, authFails, nsSet, publicBase, clientIp, oidc, ha, serverKey });
  admin.startupCheck(); // a warning while the setup key still administers the server (no administrator with a second factor)
  // package p-edge (src/edge.js): status page, abuse controls (app.edge.abuse for the accounts code), abuse reports
  const edge = createEdge({ config, store, audit, logger, clock, admin, ha, publish, clientIp, publicBase, isDraining: () => draining, nodeMap: config.cluster ? () => (cluster ? cluster.map() : null) : null });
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
  w10i.setAbuseGate(ns => abuseGate("webhook", ns)); // new outgoing and incoming webhooks (/v1/hooks, /api/v1/webhooks)
  // hosted accounts (src/accounts.js; TRELLIS_SYNC_SAAS=1): sign-up, sessions, organisations, export and deletion; null when off
  // account mail is a trellis.job.email job too (kind "account-…"); the handler above sends it (or hands it to opts.accountMail)
  const accountMail = (to, subject, text, kind) => bus.job("trellis.job.email", { to: String(to), subject: String(subject), text: String(text), kind: String(kind || "").slice(0, 64) });
  const accounts = config.saas ? require("./accounts").createAccounts({ store, config, clock, audit, logger, nsSet, devices, spaces, quota, service, w10d, live, ha, publicBase, clientIp, authFails, abuse: edge.abuse, mail: config.smtp || govNotify.enabled || opts.accountMail ? accountMail : null }) : null;
  if (accounts) tsec.setSessionIdOf(accounts.sessionIdOf); // signed answers name the cookie session (X-Trellis-Session)
  if (accounts) { admin.setAccounts(accounts); if (!config.publicUrl) logger.warn("hosted accounts are on but TRELLIS_SYNC_PUBLIC_URL is unset: account e-mails can't carry links (docs/saas.md)"); }
  // package p-billing (src/billing.js; TRELLIS_SYNC_BILLING=stripe): plans, Stripe Checkout / portal / webhooks; null when off
  const billing = accounts && config.billing ? require("./billing").createBilling({ config, accounts, store, audit, logger, clock, admin, publicBase, retryDelayMs: opts.billingRetryMs }) : null;
  if (billing) { billing.start(); if (!config.billing.liveMode) logger.warn("billing runs with a Stripe test key: no real payments (docs/saas.md \"Billing\")"); }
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

  /** What an HTTP Basic header may carry as the credential (CalDAV clients): the password, then the user name; [] without one. */
  function basicCredentials(req) {
    const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(req.headers.authorization || "");
    if (!m) return [];
    const dec = Buffer.from(m[1], "base64").toString("utf8"); const i = dec.indexOf(":");
    const user = i < 0 ? dec : dec.slice(0, i), pass = i < 0 ? "" : dec.slice(i + 1);
    return [pass, user].filter(Boolean);
  }
  /** Full token from HTTP Basic: the password, or the user name when the password is empty. */
  function basicToken(req) {
    for (const tok of basicCredentials(req)) { const h = sha256(tok); if (nsSet.has(h) && !devices.retired(h)) return h; } // a set lookup of the hash (see authenticate)
    return null;
  }
  /** CalDAV with HTTP Basic: a device credential or the setup key as the password also works (looked up by hash). */
  async function basicSecret(req) {
    for (const tok of basicCredentials(req)) {
      const e = await store.lookupSecret(tok);
      if (e && e.kind === "setup" && nsSet.has(e.ns)) return e.ns;
      const a = e && (e.kind === "device" || e.kind === "device-removed") ? devices.auth(e, clientIpOf()) : null;
      if (a && a.ns && !(a.proofKey && tsec.policy !== "off")) return a.ns; // a credential bound to a device key needs its proof (5h): no Basic downgrade
    }
    return null;
  }
  const clientIpOf = () => { const c = requestContext.getStore(); return c ? c.ip : null; };
  /** The bearer token of a request ("" without one): what a device proof binds (src/transport-sec.js). */
  const bearerOf = req => { const m = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || ""); return m ? m[1] : ""; };
  /** Record on the request which credential signed it in (tagRecoverySecrets): every secret the request creates is then
   *  revoked with that device or phrase sign-in. Called by every route that authenticates a library credential and can
   *  create secrets (/v1, the public API /api/v1). */
  function noteCredential(auth) {
    const c = requestContext.getStore(); if (!c || !auth || auth.removed) return;
    if (auth.via === "recovery") c.viaRecovery = auth.ns;
    if (auth.via === "device") { c.viaDevice = auth.ns + ":" + auth.deviceId; c.deviceId = auth.deviceId; } // push subscriptions too
    if (auth.kind === "full") c.lib = auth.ns; // a space creator's member token
  }
  /** authenticate, then the device proof rule: a refused proof answers like a missing token (null), never as the credential. */
  async function authenticateProven(req) {
    const a = await authenticate(req);
    if (!a || a.removed) return a;
    try { tsec.checkProof(req, a, bearerOf(req)); return a; } catch (e) { return null; }
  }
  /** Bearer auth: full tokens (constant-time over every configured token) or capture-only tokens. */
  async function authenticate(req) {
    const m = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || "");
    if (!m) return null;
    // a configured token: its sha256 looked up in the set of configured namespaces (package o-scale: a node with many
    // libraries no longer compares against every one; timing can only tell about the hash, never the token itself)
    const presented = sha256(m[1]);
    if (nsSet.has(presented) && !devices.retired(presented)) return { ns: presented, kind: "full" }; // a retired configured token (a setup-key rotation) no longer signs in
    const e = await store.lookupSecret(m[1]);
    // per-device credentials (src/devices.js): a live device acts as the library's own token, a removed one gets device_removed
    if (e && (e.kind === "device" || e.kind === "device-removed")) return devices.auth(e, clientIpOf());
    if (e && e.kind === "setup" && nsSet.has(e.ns)) return { ns: e.ns, kind: "full", via: "setup" }; // the rotated setup key (admin)
    if (e && e.kind === "capture" && nsSet.has(e.ns)) return { ns: e.ns, kind: "capture", id: e.id };
    // wave 9: in-app API tokens with scopes (read / write / capture), optional project limits and an expiry
    if (e && e.kind === "api" && nsSet.has(e.ns)) {
      if (e.expiresAt && Date.parse(e.expiresAt) <= clock().getTime()) return null;
      publicApi.touch(e.ns, e.id); // last use, shown in Settings and the admin page (at most one write a minute)
      return { ns: e.ns, kind: "api", id: e.id, scopes: Array.isArray(e.scopes) ? e.scopes : [], projects: Array.isArray(e.projects) ? e.projects : [] };
    }
    // wave G (FULL-ANYTYPE 103): the sign-in token a recovery phrase derives acts as the library's own token while that token is configured
    if (e && e.kind === "recovery" && nsSet.has(e.ns)) return { ns: e.ns, kind: "full", via: "recovery" };
    if (e && e.kind === "member" && spaces) return spaces.authMember(e); // a shared space's member (src/spaces.js); never in nsSet
    return null;
  }
  /* ---- API token scopes (wave 9, Vikunja-style API tokens) ----
     read: GET/HEAD of tasks, projects, areas, sections, search, pages, attachments, the snapshot, link previews, Unsplash search
     (fetch-ics stays with full tokens).
     write: everything else on those (and PUT /v1/data, which also needs read). capture: POST /v1/capture (write includes it).
     Token management, secret URLs, capture tokens and integrations stay with the server-config (full) tokens.
     A token limited to projects sees and changes only those projects and their tasks (capture still lands in the Inbox). */
  const API_SCOPES = ["read", "write", "capture"].concat(GQ.SCOPES); // tasks:read … webhooks:manage: the public API's scopes (src/int-api.js)
  const LIMITED_OK = new Set(["tasks", "projects", "search", "capture"]);
  function checkScope(auth, M, seg) {
    if (auth.kind !== "api") return;
    const has = s => auth.scopes.includes(s);
    const top = seg[0] || "";
    const deny = msg => { throw new HttpError(403, msg || "this API token is not allowed to do that"); };
    if (auth.projects.length && !LIMITED_OK.has(top)) deny("this API token is limited to some projects: it can use /v1/tasks, /v1/projects, /v1/search and /v1/capture only");
    if (top === "capture" && M === "POST" && seg.length === 1) { if (!has("capture") && !has("write")) deny("this API token has no capture permission"); return; }
    // delta sync (POST /v1/delta) needs read like the snapshot; pushing entries needs write too (checked by the route)
    if (top === "delta") { if (!has("read")) deny("syncing the library needs the read permission"); return; }
    const readish = ["contexts", "import", "tasks", "projects", "areas", "sections", "people", "search", "pages", "attachments", "data", "link-preview", "unsplash", "convert", "publish", "models"]; // publish: listing needs read; publishing, updating, unpublishing need write
    if (!readish.includes(top)) deny("API tokens can't manage tokens, secret addresses or integrations; use the server's own token");
    const write = !(M === "GET" || M === "HEAD") && !(top === "unsplash" && seg[1] === "download") && top !== "convert"; // converting stores nothing: read is enough
    if (!has("read") && (!write || top === "data")) deny("this API token has no read permission");
    if (write && !has("write")) deny("this API token has no write permission");
  }
  /** The audit log's actor for an authenticated request: a device id, a token id or a namespace prefix, never a secret. */
  function actorOf(auth) {
    const n = String(auth.ns || "").slice(0, 12);
    if (auth.via === "device") return "device:" + auth.deviceId;
    if (auth.kind === "full") return (auth.via === "setup" ? "setup:" : auth.via === "recovery" ? "recovery:" : "token:") + n;
    if (auth.kind === "member") return "member:" + (auth.memberId || "?");
    return auth.kind + ":" + (auth.id || n);
  }
  /** Path-secret auth (calendar, MCP, broker). The owning token must still be configured. */
  async function secretNs(secret, kind) {
    const e = await store.lookupSecret(secret);
    return e && e.kind === kind && nsSet.has(e.ns) ? e.ns : null;
  }
  /** The namespace a secret address of this kind names. A client past the failed-sign-in limit gets 429; an unknown
   *  secret counts as one more failure for the client and gets 404. */
  async function pathSecretNs(secret, kind, ip) {
    if (authFails.over(ip)) throw new HttpError(429, "too many requests");
    const ns = await secretNs(secret, kind);
    if (!ns) { authFails.hit(ip); throw new HttpError(404, "not found"); }
    return ns;
  }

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

  /** A capture request's body → {fields, audio}: the form or JSON fields (plain text is {text}) and, from a multipart
   *  form, the recording to attach ({data, ext, name, type}) or null. */
  async function readCapture(req) {
    const ctype = String(req.headers["content-type"] || "").toLowerCase();
    const buf = await readBody(req, ctype.startsWith("multipart/") ? config.maxAttachment : config.maxJsonBody);
    let fields = {}, audio = null;
    if (ctype.startsWith("multipart/form-data")) {
      const parts = parseMultipart(buf, req.headers["content-type"], { maxParts: config.multipartMaxParts }); // 413 past the part cap
      // the text fields of a form are held to the JSON limit: only the recording may use the attachment limit
      let fieldBytes = 0;
      for (const x of parts) if (x.filename === null) fieldBytes += x.data.length;
      if (fieldBytes > config.maxJsonBody) throw new HttpError(413, "capture fields too large", { limitBytes: config.maxJsonBody });
      // Mindwtr: an `audio` part (m4a, mp4, aac, mp3, wav, ogg, webm) is attached to the created task; no transcription.
      const a = parts.find(x => x.name === "audio" || (x.filename !== null && /^(audio|video)\//.test(x.contentType || "")));
      if (a && a.data.length) {
        const ext = captureAudioExt(a.filename, a.contentType);
        if (!ext) throw new HttpError(415, "unsupported audio type: send m4a, mp4, aac, mp3, wav, ogg or webm");
        if (a.data.length > config.maxAttachment) throw new HttpError(413, "attachment too large", { limitBytes: config.maxAttachment });
        audio = { data: a.data, ext, name: String(a.filename || "voice-note" + ext).replace(/[^\w. -]/g, "_").slice(0, 120), type: AUDIO_TYPES[ext] };
      }
      for (const x of parts) if (x.filename === null) fields[x.name] = x.data.toString("utf8");
      const ib = req.inbound; if (ib && ib.entry && ib.entry.schema) fields = Inbound.validate(ib.entry.schema, Object.fromEntries(Object.entries(fields).filter(([k]) => k !== "audio"))); // the route's field schema (src/inbound-routes.js)
    } else if (ctype.startsWith("application/json")) {
      try { fields = buf.length ? safeJsonParse(buf.toString("utf8")) : {}; } catch { throw new HttpError(400, "invalid JSON body"); }
      if (!fields || typeof fields !== "object") fields = {};
    } else if (ctype.startsWith("text/plain") || !ctype) {
      fields = { text: buf.toString("utf8") };
      if (Inbound.CTRL_TEXT.test(fields.text)) throw new HttpError(400, "invalid request (control_char at text)", { code: "input_invalid", reason: "control_char", field: "text" });
    } else throw new HttpError(415, "send text/plain, application/json or multipart/form-data");
    return { fields, audio };
  }
  /** Store a capture's recording under the namespace's attachments/capture → the attachment its task references. */
  async function storeCaptureAudio(ns, audio) {
    // Store the recording first (orphan cleanup skips files younger than ORPHAN_GRACE_MS), then reference it.
    const file = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}${audio.ext}`;
    const dir = path.join(path.resolve(store.attachmentsDir(ns)), "capture");
    const held = await quota.reserve(ns, audio.data.length); // 507 past the namespace's storage budget
    try { await fsp.mkdir(dir, { recursive: true }); await fsp.writeFile(path.join(dir, file), audio.data); HAF.noteWrite(path.join(dir, file)); } catch (e) { await held.release(); throw e; }
    await held.commit(audio.data.length);
    return { id: "capture/" + file, name: audio.name, type: audio.type, size: audio.data.length, url: "/v1/attachments/capture/" + file, kind: "audio", source: "capture" };
  }

  /* ---------------- REST: /v1 ---------------- */
  async function v1(req, res, url, auth) {
    const p = url.pathname.replace(/\/+$/, "") || "/";
    const seg = p.split("/").slice(2); // after "v1"
    const q = parseQuery(url);
    const M = req.method;
    const ns = auth.ns;
    const now = () => clock();

    // direct sync's signalling relay (src/signal.js; off: 404): full tokens only (members meet the role gate's 403)
    if (seg[0] === "signal" && seg.length === 1 && auth.kind !== "member") { if (!signal) throw new HttpError(404, "not found"); await gate.prepare(req); return signal.route(req, res, { M, auth, q, readJson, send }); }
    if (auth.kind === "capture" && !(seg[0] === "capture" && seg.length === 1 && M === "POST")) throw new HttpError(403, "capture-only token: accepted on POST /v1/capture only");
    if (auth.kind === "member") await spaces.authorize(auth, M, seg); // default-deny role gate of shared spaces (src/space-authz.js)
    checkScope(auth, M, seg);
    // the inbound gate's second stage for /v1 (src/inbound.js prepare): after authentication, the role gate and the scope
    // check, before any handler: a route no entry describes is refused (404 / 405), a JSON body is read and checked here
    await gate.prepare(req);
    if (seg[0] === "connectors") return connect.manage(req, res, { seg, M, ns, auth, readJson }); // connections of the connect endpoint (library token only)
    if (seg[0] === "models") return models.route(req, res, { seg, M }); // speech models (src/models.js): members are refused by the gate, capture tokens above
    if (seg[0] === "devices" || seg[0] === "setup-key") return devices.route(req, res, { seg, M, ns, auth, q, readJson, send, ip: clientIp(req), proveKey: (spki, keyId) => tsec.verifyProof(req, spki, keyId, bearerOf(req)) }); // src/devices.js (API tokens: refused by checkScope)
    if (seg[0] === "workspace") { if (auth.kind !== "full") throw new HttpError(403, "a full sync token is needed"); return ws.route(req, res, { seg, M, ns, readJson, base: publicBase(req) }); } // src/int-ws.js
    if (seg[0] === "oauth") { if (auth.kind !== "full") throw new HttpError(403, "a full sync token is needed"); return oauthGoogle.route(req, res, { seg, M }); } // src/oauth-google.js
    const lim = auth.kind === "api" && auth.projects.length ? new Set(auth.projects) : null; // project-limited API token
    const limTask = t => { if (lim && !(t && lim.has(t.projectId))) throw new HttpError(404, "task not found"); return t; };
    const limProject = id => { if (lim && !lim.has(id)) throw new HttpError(404, "project not found"); };

    // ---- snapshot sync ----
    if (w10d.handles(seg, M)) return w10d.route(req, res, { seg, M, ns, q, readJson, send, via: auth.via === "device" ? "device:" + auth.deviceId : auth.via || null }); // wave 10: /v1/events, /v1/presence, blob PUT (src/w10-data.js)
    if (seg[0] === "data" && seg.length === 1) {
      if (M === "PUT" && auth.kind === "api" && !auth.scopes.includes("read")) throw new HttpError(403, "syncing the whole library needs the read and write permissions");
      if (M === "GET" || M === "HEAD") {
        const { snapshot, etag } = await service.getData(ns);
        const inm = req.headers["if-none-match"];
        if (inm && inm.split(",").map(s => s.trim().replace(/^W\//, "")).includes(etag)) return send(res, 304, null, { ETag: etag });
        return send(res, 200, snapshot, { ETag: etag, "Cache-Control": "no-store" });
      }
      if (M === "PUT") {
        if (auth.kind === "member" && typeof q.delta === "string") spaces.checkNode(auth, q.delta.split(":")[0]); // claims for own nodes only
        const body = await readJson(req, config.maxBody);
        if (auth.kind === "member") await spaces.checkSync(auth, "data", body); // step S8: an e2e space takes its members' own signed v4 snapshots only
        const r = await service.putData(ns, body, { hook: auth.kind === "api", ifMatch: req.headers["if-match"] || null, device: req.headers["x-trellis-device"] || null, deltaAck: typeof q.delta === "string" ? q.delta : null, deltaVector: typeof q.vector === "string" ? q.vector : null, deltaKey: typeof q.dk === "string" ? q.dk : null });
        const { etag, ...out } = r;
        return send(res, 200, out, { ETag: etag });
      }
      throw new HttpError(405, "method not allowed");
    }

    // ---- delta sync (src/delta.js; README "Delta sync"): the entries since a version vector, both ways ----
    if (seg[0] === "delta" && seg.length === 1) {
      if (M !== "POST") throw new HttpError(405, "method not allowed");
      const body = await readJson(req, config.deltaMaxBody || 8 * 1024 * 1024);
      const canWrite = auth.kind === "full" || (auth.kind === "api" && auth.scopes.includes("write")) || (auth.kind === "member" && spaces.canWrite(auth));
      if (auth.kind === "member") spaces.checkNode(auth, body && body.node); // a member speaks for its own nodes only
      if (auth.kind === "member") await spaces.checkSync(auth, "delta", body); // step S8: sealed v4 batches signed by the member's own kid in an e2e space
      return send(res, 200, await service.delta(ns, body, { canWrite, haves: auth.kind === "member", hook: auth.kind === "api", device: req.headers["x-trellis-device"] || null }), { "Cache-Control": "no-store" }); // R11-04: an API token's push runs the before-write hook
    }

    // ---- shared spaces' live channel (src/live.js; viewers and up by the gate; off: 404) ----
    if (seg[0] === "live" && seg.length === 1) {
      if (!live) throw new HttpError(404, "not found");
      return live.route(req, res, { M, auth, q, send });
    }
    // ---- shared spaces (src/spaces.js; off: 404 below) ----
    if (seg[0] === "spaces" && spaces) return spaces.route(req, res, { seg, M, auth, readJson, send, q });

    // ---- tasks ----
    if (seg[0] === "tasks") {
      const { limit, offset } = pageWindow(q);
      if (seg.length === 1 && M === "GET") {
        if (q.status && !T.STATUSES.includes(q.status)) throw new HttpError(400, "unknown status");
        const { snapshot } = await service.getPlain(ns);
        let list = T.listTasks(snapshot, { query: q.query || "", status: q.status || null, all: truthy(q.all), deleted: truthy(q.deleted), projectId: q.projectId === undefined ? undefined : q.projectId || null, workspace: q.workspace });
        if (lim) list = list.filter(t => lim.has(t.projectId));
        if (q.isFocusedToday !== undefined) list = list.filter(t => !!t.focused === truthy(q.isFocusedToday));
        // round 10 (N7): per-task versions (the single read's ETag) and a strong ETag for this exact answer; If-None-Match → 304
        const tasks = list.slice(offset, offset + limit);
        const body = { tasks, total: list.length, limit, offset, versions: Object.fromEntries(tasks.map(t => [t.id, T.taskVersion(t)])) };
        const tag = etagOf(url.search + "\n" + JSON.stringify(body)); // per query: a tag from one filter never validates another
        const inm = parseIfNoneMatch(req.headers["if-none-match"]);
        const cache = { ETag: tag, "Cache-Control": "private, no-cache" };
        if (inm && (inm.includes("*") || inm.includes(tag))) return send(res, 304, null, cache);
        return send(res, 200, body, cache);
      }
      if (seg.length === 1 && M === "POST") {
        const body = await readJson(req, config.maxJsonBody);
        let props = body.props && typeof body.props === "object" && !Array.isArray(body.props) ? body.props : {};
        // Mindwtr's Jira recipe (power-users/jira-capture.md) sends the issue link as props.description: read it as the notes
        if (typeof props.description === "string" && props.notes === undefined) props = Object.assign({}, props, { notes: props.description.slice(0, 20000) });
        if (typeof body.input !== "string" && (typeof body.title !== "string" || !body.title.trim())) throw new HttpError(400, "send `title` or quick-add `input`");
        if (typeof body.input === "string" && body.input.length > 2000) throw new HttpError(400, "input is too long");
        const r = await service.mutate(ns, (s, n) => {
          let fields, explicitStatus, parsed;
          if (typeof body.input === "string") ({ fields, explicitStatus, parsed } = T.fieldsFromQuickAdd(s, body.input, n));
          else fields = { title: body.title.trim() };
          const extra = T.cleanTaskFields(props, { allowTitle: false });
          if ("status" in extra) explicitStatus = true;
          if (lim) { const pid = extra.projectId !== undefined ? extra.projectId : fields.projectId; if (!pid) extra.projectId = auth.projects[0]; else if (!lim.has(pid)) throw new HttpError(403, "this API token can't add tasks to that project"); }
          const task = T.createTask(s, Object.assign(fields, extra), n, { explicitStatus: !!explicitStatus });
          return { task, parsed };
        });
        const warnings = r.parsed && r.parsed.warnings && r.parsed.warnings.length ? { "X-Trellis-Parse-Warnings": encodeURIComponent(r.parsed.warnings.join("; ")).slice(0, 1000) } : {};
        return send(res, 201, r.task, Object.assign({ ETag: recordTag(r.task) }, warnings));
      }
      const id = seg[1];
      if (seg.length === 2 && (M === "GET" || M === "HEAD")) {
        const { snapshot } = await service.getPlain(ns);
        const t = limTask(T.getTask(snapshot, id, { includeDeleted: truthy(q.deleted) }));
        return send(res, 200, t, { ETag: recordTag(t) });
      }
      if (seg.length === 2 && M === "PATCH") {
        const body = await readJson(req, config.maxJsonBody);
        const ifMatch = req.headers["if-match"];
        const r = await service.mutate(ns, (s, n) => {
          const cur = limTask(T.getTask(s, id));
          if (lim && body && body.projectId !== undefined && !lim.has(body.projectId)) throw new HttpError(403, "this API token can't move tasks to that project");
          if (staleIfMatch(ifMatch, cur)) throw new HttpError(412, "task changed since it was read (If-Match mismatch)");
          return T.patchTask(s, id, body, n);
        });
        return send(res, 200, r.task, Object.assign({ ETag: recordTag(r.task) }, r.next ? { "X-Trellis-Next-Task-Id": r.next.id } : {}));
      }
      if (seg.length === 2 && M === "DELETE" && truthy(q.purge)) { // Taskwarrior purge: a task already in Trash, for good
        const r = await service.mutate(ns, (s, n) => { if (lim) limTask(s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null); return T.purgeTask(s, id, n); });
        return send(res, 200, Object.assign({ ok: true }, r));
      }
      if (seg.length === 2 && M === "DELETE") {
        const t = await service.mutate(ns, (s, n) => { if (lim) limTask(T.getTask(s, id)); return T.deleteTask(s, id, n); });
        return send(res, 200, { ok: true, task: t });
      }
      // complete / archive take If-Match (round 10, N7): a stale version is refused with 412 before anything changes
      if (seg.length === 3 && M === "POST" && seg[2] === "complete") {
        const ifMatch = req.headers["if-match"];
        const r = await service.mutate(ns, (s, n) => { T.checkVersion(limTask(T.getTask(s, id)), ifMatch); return T.completeTask(s, id, n); });
        return send(res, 200, r, { ETag: T.taskVersion(r.task) });
      }
      if (seg.length === 3 && M === "POST" && seg[2] === "archive") {
        const ifMatch = req.headers["if-match"];
        const t = await service.mutate(ns, (s, n) => { T.checkVersion(limTask(T.getTask(s, id)), ifMatch); return T.archiveTask(s, id, n); });
        return send(res, 200, t, { ETag: T.taskVersion(t) });
      }
      // comments (Taskwarrior annotations: the command-line client's annotate and its undo); If-Match like complete
      if (seg.length === 3 && M === "POST" && seg[2] === "comments") {
        const body = await readJson(req, config.maxJsonBody);
        const ifMatch = req.headers["if-match"];
        const r = await service.mutate(ns, (s, n) => { T.checkVersion(limTask(T.getTask(s, id)), ifMatch); const out = T.addComment(s, id, body && body.text, n, body && body.restore != null ? body.restore : null); return out.already ? { __noWrite: true, value: out } : out; });
        return send(res, r.already ? 200 : 201, r, { ETag: T.taskVersion(r.task) });
      }
      if (seg.length === 4 && M === "DELETE" && seg[2] === "comments") {
        const ifMatch = req.headers["if-match"];
        const t = await service.mutate(ns, (s, n) => { T.checkVersion(limTask(T.getTask(s, id)), ifMatch); return T.removeComment(s, id, seg[3], n); });
        return send(res, 200, t, { ETag: T.taskVersion(t) });
      }
      // reopen a done / archived / cancelled task, restore one from Trash (round 10, N7); project-limited tokens: own projects only
      if (seg.length === 3 && M === "POST" && (seg[2] === "reopen" || seg[2] === "restore")) {
        const body = seg[2] === "reopen" ? await readJson(req, config.maxJsonBody) : null; // empty body: {}
        if (body !== null && (typeof body !== "object" || Array.isArray(body))) throw new HttpError(400, "send a JSON object");
        const ifMatch = req.headers["if-match"];
        const r = await service.mutate(ns, (s, n) => {
          const cur = s.tasks && Object.hasOwn(s.tasks, id) ? s.tasks[id] : null;
          if (!cur) throw new HttpError(404, "task not found");
          if (lim && !lim.has(cur.projectId)) throw new HttpError(403, "this API token can't change tasks outside its projects");
          T.checkVersion(cur, ifMatch);
          const out = seg[2] === "reopen" ? T.reopenTask(s, id, body && body.status, n) : T.restoreTask(s, id, n);
          return out.already ? { __noWrite: true, value: out } : out;
        });
        return send(res, 200, r.task, Object.assign({ ETag: T.taskVersion(r.task) }, r.already ? { "X-Trellis-Unchanged": "1" } : {}));
      }
      throw new HttpError(404, "not found");
    }

    // ---- Taskwarrior contexts (settings.twContexts; the command-line client's `context`, the app's contexts) ----
    if (seg[0] === "contexts" && seg.length <= 2) {
      if (seg.length === 1 && (M === "GET" || M === "HEAD")) {
        const { snapshot } = await service.getPlain(ns);
        return send(res, 200, { contexts: T.listContexts(snapshot) });
      }
      if (seg.length === 1 && M === "POST") { const body = await readJson(req, config.maxJsonBody); const c = await service.mutate(ns, (s, n) => T.defineContext(s, body, n)); return send(res, 201, c); }
      if (seg.length === 2 && M === "DELETE") { const c = await service.mutate(ns, (s, n) => T.removeContext(s, decodeSeg(seg[1]), n)); return send(res, 200, { ok: true, context: c }); }
      throw new HttpError(405, "method not allowed");
    }
    // ---- import (Taskwarrior JSON through the app's import plan; src/tw-import.js) ----
    if (seg[0] === "import" && seg.length === 1) {
      if (M !== "POST") throw new HttpError(405, "method not allowed");
      if (lim) throw new HttpError(403, "this API token is limited to some projects and can't import");
      const body = await readJson(req, config.maxBody);
      if (!body || body.format !== "taskwarrior" || typeof body.text !== "string") throw new HttpError(400, "send {format: \"taskwarrior\", text: \"<task export JSON>\"}");
      const r = await service.mutate(ns, (s, n) => importTaskwarrior(s, body.text, n));
      return send(res, 200, r);
    }
    // ---- WebDAV for the plain web page (src/webdav-proxy.js): the user's own WebDAV folder, through this server ----
    if (seg[0] === "webdav") {
      if (auth.kind !== "full") throw new HttpError(403, "the WebDAV relay is for the server's own tokens");
      return webdav.route(req, res, { seg, M, ns, readJson, send });
    }

    if (seg[0] === "nextcloud" || seg[0] === "chat-notify" || seg[0] === "suites") return nextcloud.route(req, res, { seg, M, ns, q, auth, readJson, send }); // wave Q (src/int-nextcloud.js)

    // ---- projects ----
    if ((seg[0] === "areas" || seg[0] === "sections") && await handleAreasSections({ M, seg, q, ns, req, res, service, readJson, send, config, truthy })) return;
    if (seg[0] === "projects") {
      const { limit, offset } = pageWindow(q);
      if (seg.length === 1 && M === "GET") {
        const { snapshot } = await service.getPlain(ns);
        let list = T.listProjects(snapshot, { deleted: truthy(q.deleted), query: q.query || "", workspace: q.workspace });
        if (lim) list = list.filter(p => lim.has(p.id));
        return send(res, 200, { projects: list.slice(offset, offset + limit), total: list.length, limit, offset });
      }
      if (seg.length === 1 && M === "POST") {
        if (lim) throw new HttpError(403, "this API token is limited to some projects and can't create projects");
        const body = await readJson(req, config.maxJsonBody);
        const p = await service.mutate(ns, (s, n) => T.createProject(s, body, n));
        return send(res, 201, p, { ETag: recordTag(p) });
      }
      const id = seg[1];
      if (seg.length >= 2) limProject(id);
      if (seg.length === 2 && (M === "GET" || M === "HEAD")) {
        const { snapshot } = await service.getPlain(ns);
        const pr = T.getProject(snapshot, id, { includeDeleted: truthy(q.deleted) });
        return send(res, 200, pr, { ETag: recordTag(pr) });
      }
      if (seg.length === 2 && M === "PATCH") {
        const body = await readJson(req, config.maxJsonBody);
        const ifMatch = req.headers["if-match"];
        const pr = await service.mutate(ns, (s, n) => {
          const cur = T.getProject(s, id);
          if (staleIfMatch(ifMatch, cur)) throw new HttpError(412, "project changed since it was read (If-Match mismatch)");
          return T.patchProject(s, id, body, n);
        });
        return send(res, 200, pr, { ETag: recordTag(pr) });
      }
      if (seg.length === 2 && M === "DELETE") {
        const pr = await service.mutate(ns, (s, n) => T.deleteProject(s, id, n));
        return send(res, 200, { ok: true, project: pr });
      }
      throw new HttpError(404, "not found");
    }

    // ---- people (round 10, N7): settings.people, read-only; not open to project-limited tokens (LIMITED_OK) ----
    if (seg[0] === "people" && seg.length === 1) {
      if (M !== "GET" && M !== "HEAD") throw new HttpError(405, "people are read-only over REST");
      const { snapshot } = await service.getPlain(ns);
      const people = T.listPeople(snapshot, { deleted: truthy(q.deleted) });
      return send(res, 200, { people, total: people.length });
    }

    if (seg[0] === "search" && seg.length === 1 && M === "GET") {
      const clamp = (v, d) => Math.min(1000, Math.max(1, parseInt(v, 10) || d));
      const base = clamp(q.limit, 50), off = Math.max(0, parseInt(q.offset, 10) || 0);
      if (lim) { // project-limited token: search only inside its projects
        const { snapshot } = await service.getPlain(ns); const query = q.query || q.q || "";
        const tasks = T.listTasks(snapshot, { query, all: true }).filter(t => lim.has(t.projectId)); const projects = T.listProjects(snapshot, { query }).filter(p => lim.has(p.id));
        const tl = clamp(q.taskLimit, base), to = Math.max(0, parseInt(q.taskOffset, 10) || off), pl = clamp(q.projectLimit, base), po = Math.max(0, parseInt(q.projectOffset, 10) || off);
        return send(res, 200, { query, tasks: tasks.slice(to, to + tl), projects: projects.slice(po, po + pl), taskTotal: tasks.length, projectTotal: projects.length, taskLimit: tl, taskOffset: to, projectLimit: pl, projectOffset: po });
      }
      return send(res, 200, await service.search(ns, {
        query: q.query || q.q || "", taskLimit: clamp(q.taskLimit, base), taskOffset: Math.max(0, parseInt(q.taskOffset, 10) || off),
        projectLimit: clamp(q.projectLimit, base), projectOffset: Math.max(0, parseInt(q.projectOffset, 10) || off),
      }));
    }

    // ---- capture ----
    if (seg[0] === "capture" && seg.length === 1 && M === "POST") {
      const { fields, audio } = await readCapture(req);
      const text = [fields.text, fields.transcription, fields.title].find(v => typeof v === "string" && v.trim());
      const attachment = audio ? await storeCaptureAudio(ns, audio) : null;
      const restricted = auth.kind === "capture" || (auth.kind === "api" && !auth.scopes.includes("write")); // SRV-02: no quick-add for capture-only tokens
      const r = await service.capture(ns, { text, attachment, captureId: fields.captureId ?? null, recordedAt: fields.recordedAt ?? null, restricted });
      // replay: the stored task only goes back to a caller that may read it (full token, or an API token with read on its
      // project); everyone else gets {replayed, id} (wave 11, red team SRV2-04: captureId is caller-chosen)
      if (r.replayed) {
        const t = r.task || {};
        const mayRead = auth.kind === "full" || (auth.kind === "api" && auth.scopes.includes("read") && (!lim || lim.has(t.projectId)));
        return send(res, 200, mayRead && !restricted ? Object.assign({ replayed: true }, t) : { replayed: true, id: t.id });
      }
      return send(res, 201, r.task);
    }

    // ---- document pages (wave 9; read-only REST view of snapshot.pages, src/pages.js) ----
    if (seg[0] === "pages") {
      if (M !== "GET" && M !== "HEAD") throw new HttpError(405, "pages are read-only over REST; edit them in the app");
      const { snapshot } = await service.getPlain(ns);
      if (seg.length === 1) {
        const { limit, offset } = pageWindow(q);
        const list = Pages.listPages(snapshot, { workspace: q.workspace, query: q.query || "", deleted: truthy(q.deleted), body: truthy(q.body) });
        return send(res, 200, { pages: list.slice(offset, offset + limit), total: list.length, limit, offset });
      }
      if (seg.length === 2) { const pg = Pages.getPage(snapshot, decodeSeg(seg[1]), { includeDeleted: truthy(q.deleted) }); return send(res, 200, pg, { ETag: recordTag(pg) }); }
      throw new HttpError(404, "not found");
    }

    // ---- in-app API tokens (wave 9): named, scoped (read / write / capture), optional project limits and expiry ----
    if (seg[0] === "api-tokens") {
      if (seg.length === 1 && M === "POST") {
        const body = await readJson(req, config.maxJsonBody);
        const label = typeof body.label === "string" ? body.label.trim().slice(0, 100) : "";
        if (!label) throw new HttpError(400, "send a `label` (a name for the token)");
        const scopes = [...new Set(Array.isArray(body.scopes) ? body.scopes : [])];
        if (!scopes.length || scopes.some(s => !API_SCOPES.includes(s))) throw new HttpError(400, "`scopes` must list one or more of read, write, capture (or the /api/v1 scopes: " + GQ.SCOPES.join(", ") + ")");
        const projects = [...new Set(Array.isArray(body.projects) ? body.projects : [])];
        if (projects.some(x => typeof x !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(x)) || projects.length > 100) throw new HttpError(400, "`projects` must be a list of project ids");
        let expiresAt = null;
        if (body.expiresAt != null && body.expiresAt !== "") { const t = Date.parse(body.expiresAt); if (!Number.isFinite(t)) throw new HttpError(400, "`expiresAt` must be a date"); expiresAt = new Date(t).toISOString(); }
        else if (body.expiresInDays != null) { const d = Number(body.expiresInDays); if (!(d > 0 && d <= 3650)) throw new HttpError(400, "`expiresInDays` must be 1-3650"); expiresAt = new Date(clock().getTime() + d * 864e5).toISOString(); }
        if (expiresAt && Date.parse(expiresAt) <= clock().getTime()) throw new HttpError(400, "the expiry date is in the past");
        const { secret, entry } = await store.createSecret(ns, "api", { label, prefix: "tapi_", max: 50, extra: { scopes, projects, expiresAt } });
        return send(res, 201, { id: entry.id, token: secret, label: entry.label, scopes, projects, expiresAt, createdAt: entry.createdAt });
      }
      if (seg.length === 1 && M === "GET") {
        const api = await store.listSecrets(ns, "api"); const cap = await store.listSecrets(ns, "capture");
        return send(res, 200, { tokens: api.map(t => Object.assign({ kind: "api" }, t)).concat(cap.map(t => Object.assign({ kind: "capture", scopes: ["capture"], projects: [], expiresAt: null }, t))) });
      }
      if (seg.length === 2 && M === "DELETE") {
        const n = (await store.revokeSecret(ns, "api", seg[1])) + (await store.revokeSecret(ns, "capture", seg[1]));
        if (!n) throw new HttpError(404, "token not found");
        return send(res, 200, { ok: true });
      }
      throw new HttpError(404, "not found");
    }

    // ---- recovery-phrase sign-in (wave G, FULL-ANYTYPE 103; docs/SECURITY-MODEL.md "Recovery phrase as the account"): the
    //      device registers the token its 12 words derive (HKDF, never the words or the sync key); a new device that types
    //      the words derives it again and signs in with it. One per library; the library's own token (or that sign-in) only.
    //      Revoke semantics: DELETE (the library's token, or a device signed in with the words revoking itself) removes the
    //      sign-in, every secret created through it (tagRecoverySecrets) and its open event streams at once; a device
    //      signed in with the words may NOT register or replace a sign-in token (403): only the library's own token can,
    //      so a revoked device can't re-register itself. Replacing the token (a changed phrase) drops the same things.
    if (seg[0] === "recovery" && seg.length === 1) {
      if (auth.kind !== "full") throw new HttpError(403, "only the library's own token manages phrase sign-in");
      /** Drop what the old sign-in left: secrets made through it and event streams it opened. Returns how many secrets. */
      const dropOld = async () => { w10d.endVia(ns, "recovery"); return store.revokeViaRecovery(ns); };
      // devices: the devices the words added (src/devices.js addedByWords), which turning phrase sign-in off removes too
      if (M === "GET") { const l = await store.listSecrets(ns, "recovery"); return send(res, 200, { set: l.length > 0, createdAt: l.length ? l[0].createdAt : null, via: auth.via || "token", devices: await devices.addedByWords(ns, auth) }, { "Cache-Control": "no-store" }); }
      if (M === "PUT") {
        if (auth.via === "recovery") throw new HttpError(403, "a device signed in with the recovery phrase can't register a sign-in token; use the library's own token", { code: "recovery_self" });
        const body = await readJson(req, 4096); const tok = body && body.token;
        if (typeof tok !== "string" || !/^trp_[A-Za-z0-9_-]{43}$/.test(tok)) throw new HttpError(400, "`token` must be the sign-in token a recovery phrase derives (trp_ + 43 characters)");
        if (nsSet.has(sha256(tok))) throw new HttpError(409, "that token is in use");
        const mine = (await store.lookupSecret(tok)); if (mine && mine.ns === ns && mine.kind === "recovery") return send(res, 200, { ok: true, createdAt: mine.createdAt }); // already registered
        const had = (await store.listSecrets(ns, "recovery")).length;
        const { entry } = await store.createSecret(ns, "recovery", { replace: true, secret: tok, label: "Recovery phrase sign-in" });
        const dropped = had ? await dropOld() : 0;
        return send(res, 201, { ok: true, createdAt: entry.createdAt, replaced: had > 0, dropped });
      }
      if (M === "DELETE") { const removed = await store.revokeSecret(ns, "recovery"); const dropped = await dropOld(); const gone = await devices.removeAddedByWords(ns, auth); return send(res, 200, { ok: true, removed, dropped, devices: gone }); }
      throw new HttpError(405, "method not allowed");
    }

    // ---- link previews for the app's link cards (wave 9; SSRF-safe like fetch-ics) ----
    if (seg[0] === "link-preview" && seg.length === 1) {
      if (M !== "GET") throw new HttpError(405, "method not allowed");
      if (previewRate.exceeded(tokenKey(auth))) return send(res, 429, { error: "too many link previews for this token; try again in a minute" }, { "Retry-After": "60" });
      try { return send(res, 200, await linkPreview.preview(q.url, "ns:" + ns), { "Cache-Control": "private, max-age=3600" }); }
      catch (e) { if (e instanceof HttpError) return send(res, e.status, { error: e.message }); throw e; }
    }

    // ---- Unsplash proxy with the operator's key (wave 9) ----
    if (seg[0] === "unsplash") {
      if (seg.length === 1 && M === "GET") return send(res, 200, { available: unsplash.available() });
      if (seg.length === 2 && seg[1] === "search" && M === "GET") return send(res, 200, await unsplash.search(q.query || q.q, q.page), { "Cache-Control": "private, max-age=600" });
      if (seg.length === 2 && seg[1] === "download" && M === "POST") { const body = await readJson(req, config.maxJsonBody); return send(res, 200, await unsplash.download(body.url)); }
      throw new HttpError(404, "not found");
    }

    // ---- document conversion with LibreOffice (src/convert.js; off unless TRELLIS_SYNC_LIBREOFFICE is set) ----
    if (seg[0] === "convert" && seg.length === 1) {
      if (M === "GET" || M === "HEAD") return send(res, 200, converter.info(), { "Cache-Control": "no-store" });
      if (M !== "POST") throw new HttpError(405, "method not allowed");
      if (!converter.enabled) { req.resume(); throw new HttpError(404, "document conversion is not enabled on this server"); }
      if (convertRate.exceeded(tokenKey(auth))) { req.resume(); return send(res, 429, { error: "too many conversions for this token; try again later" }, { "Retry-After": String(Math.ceil((config.convertRateWindowMs || 60000) / 1000)) }); }
      const buf = await readBody(req, config.convertMaxBytes || 20 * 1024 * 1024);
      try {
        const out = await converter.convert(buf, q.to);
        return send(res, 200, out.bytes, { "Content-Type": out.type, "Content-Length": String(out.bytes.length), "Content-Disposition": `attachment; filename="document.${out.ext}"`, "Cache-Control": "no-store" });
      } catch (e) { // busy / too slow / too large: the converter's own wording (sendError hides 5xx messages)
        if (e instanceof HttpError && [502, 503, 504].includes(e.status)) return send(res, e.status, { error: e.message }, e.retryAfter ? { "Retry-After": String(e.retryAfter) } : {});
        throw e;
      }
    }

    // ---- capture-only tokens ----
    if (seg[0] === "capture-tokens") {
      if (seg.length === 1 && M === "POST") {
        const body = await readJson(req, config.maxJsonBody);
        const { secret, entry } = await store.createSecret(ns, "capture", { label: body.label, prefix: "tcap_", max: 20 });
        return send(res, 201, { id: entry.id, token: secret, label: entry.label, createdAt: entry.createdAt });
      }
      if (seg.length === 1 && M === "GET") return send(res, 200, { tokens: await store.listSecrets(ns, "capture") });
      if (seg.length === 2 && M === "DELETE") {
        const n = await store.revokeSecret(ns, "capture", seg[1]);
        if (!n) throw new HttpError(404, "capture token not found");
        return send(res, 200, { ok: true });
      }
      throw new HttpError(404, "not found");
    }

    // ---- secret URLs: calendar feed, MCP connector, OmniProject broker ----
    const SECRET_URLS = {
      "calendar-feed": { kind: "calendar", prefix: "tcal_", url: (b, s) => `${b}/calendar/${s}.ics` },
      "mcp-url": { kind: "mcp", prefix: "tmcp_", url: (b, s) => `${b}/mcp/${s}` },
      "broker-url": { kind: "broker", prefix: "tbrk_", url: (b, s) => `${b}/broker/${s}` },
      "email-in": { kind: "email", prefix: "tmail_", url: (b, s) => `${b}/v1/email-in/${s}` },
    };
    if (Object.hasOwn(SECRET_URLS, seg[0]) && seg.length === 1) {
      const d = SECRET_URLS[seg[0]];
      if (M === "GET") { const l = await store.listSecrets(ns, d.kind); return send(res, 200, { [d.kind]: l.length ? { createdAt: l[0].createdAt, id: l[0].id } : null }); }
      if (M === "POST") {
        const { secret, entry } = await store.createSecret(ns, d.kind, { replace: true, prefix: d.prefix });
        const full = d.url(publicBase(req), secret);
        return send(res, 201, { [d.kind]: { url: full, path: new URL(full).pathname, createdAt: entry.createdAt } });
      }
      if (M === "DELETE") { const n = await store.revokeSecret(ns, d.kind); return send(res, 200, { ok: true, revoked: n }); }
      throw new HttpError(405, "method not allowed");
    }

    // ---- named MCP secrets (src/mcp.js; server/README.md "MCP connector"): sent as "Authorization: Bearer" to the fixed /mcp. Each has a
    //      name, scopes (read, capture, write; read only unless asked), an optional project limit and expiry, and only
    //      with pathForm: true also works in the older /mcp/<secret> address. Full tokens only (checkScope refuses API
    //      tokens, the role gate refuses members); creating and revoking one is audited (auditSecrets). ----
    if (seg[0] === "mcp-keys") {
      if (seg.length === 1 && M === "POST") {
        const body = await readJson(req, config.maxJsonBody);
        const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : typeof body.label === "string" ? body.label.trim().slice(0, 100) : "";
        if (!name) throw new HttpError(400, "send a `name` for the MCP secret");
        const scopes = body.scopes === undefined ? ["read"] : [...new Set(Array.isArray(body.scopes) ? body.scopes : [])];
        if (!scopes.length || scopes.some(x => !MCP_SCOPES.includes(x))) throw new HttpError(400, "`scopes` must list one or more of " + MCP_SCOPES.join(", "));
        const projects = [...new Set(Array.isArray(body.projects) ? body.projects : [])];
        if (projects.some(x => typeof x !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(x)) || projects.length > 100) throw new HttpError(400, "`projects` must be a list of project ids");
        let expiresAt = null;
        if (body.expiresAt != null && body.expiresAt !== "") { const t = Date.parse(body.expiresAt); if (!Number.isFinite(t)) throw new HttpError(400, "`expiresAt` must be a date"); expiresAt = new Date(t).toISOString(); }
        else if (body.expiresInDays != null) { const d = Number(body.expiresInDays); if (!(d > 0 && d <= 3650)) throw new HttpError(400, "`expiresInDays` must be 1-3650"); expiresAt = new Date(clock().getTime() + d * 864e5).toISOString(); }
        if (expiresAt && Date.parse(expiresAt) <= clock().getTime()) throw new HttpError(400, "the expiry date is in the past");
        const pathForm = body.pathForm === true;
        const { secret, entry } = await store.createSecret(ns, "mcpkey", { label: name, prefix: "tmcp_", max: 20, extra: { scopes, projects, expiresAt, pathForm } });
        const base = publicBase(req);
        return send(res, 201, Object.assign({ id: entry.id, name: entry.label, token: secret, scopes, projects, expiresAt, pathForm, createdAt: entry.createdAt, url: base + "/mcp" }, pathForm ? { pathUrl: `${base}/mcp/${secret}` } : {}), { "Cache-Control": "no-store" });
      }
      if (seg.length === 1 && M === "GET") {
        await store.loadSecrets();
        const keys = store.secretsOf(ns, "mcpkey").map(([, e]) => ({ id: e.id, name: e.label, scopes: e.scopes || ["read"], projects: e.projects || [], expiresAt: e.expiresAt || null, pathForm: e.pathForm === true, createdAt: e.createdAt })).sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
        const legacy = await store.listSecrets(ns, "mcp");
        return send(res, 200, { keys, connectorUrl: legacy.length ? { id: legacy[0].id, createdAt: legacy[0].createdAt, scopes: MCP_SCOPES } : null });
      }
      if (seg.length === 2 && M === "DELETE") {
        const n = await store.revokeSecret(ns, "mcpkey", seg[1]);
        if (!n) throw new HttpError(404, "MCP secret not found");
        return send(res, 200, { ok: true });
      }
      throw new HttpError(404, "not found");
    }

    // ---- publish to the web (src/publish.js): the device uploads a plain copy of one item ----
    if (seg[0] === "publish") {
      if (seg.length === 1 && M === "POST") await abuseGate("publish", ns); // a new published item (TRELLIS_SYNC_ABUSE)
      const own = M !== "GET" ? (await store.read(ns)).snapshot : null;
      const personal = auth.kind !== "member";
      // a server token publishing a shared space's item (R3 fix): the item is not in the caller's library but in a space here
      const spaceRecord = personal && spaces && own ? async ref => {
        const r = refRecord(ref); if (!r) return false;
        if (!isEncrypted(own)) { const mine = own[r.coll] && Object.prototype.hasOwnProperty.call(own[r.coll], r.id) ? own[r.coll][r.id] : null; if (mine) return typeof mine.workspaceId === "string" && /^sp[A-Za-z0-9_-]{22}$/.test(mine.workspaceId); }
        return spaces.holdsRecord(r.coll, r.id, ns); // best-effort: the caller's own spaces only (R10-02 / R10-03)
      } : null;
      return publish.route(req, res, { seg, M, ns, readJson, send, base: publicBase(req), encrypted: !!own && isEncrypted(own), personal, spaceRecord });
    }

    // ---- attachments ----
    if (seg[0] === "attachments") return attachments(req, res, ns, seg.slice(1), p);

    // ---- integrations: e-mail reminders / digest, server-side task sources ----
    if (seg[0] === "integrations" && seg[1] === "prs" && seg.length === 2) return prsync.route(req, res, { M, readJson, send, maxBody: config.maxJsonBody }); // work items: pull requests (src/prsync.js)
    if (seg[0] === "integrations" && seg[1] === "govuk-notify") return govNotify.route(req, res, { seg, M, ns, readJson, send }); // wave Q: src/int-gov-notify.js
    if (seg[0] === "integrations" && seg[1] === "imap") return imap.route(req, res, { seg, M, ns, readJson, send }); // round 10 (244): src/imap-watch.js
    if (seg[0] === "integrations") {
      // l-auth: configuration changes made through the API go to the audit log (the area and result, never the values)
      if (M !== "GET" && M !== "HEAD") res.on("finish", () => audit("config.change", { ns, area: "integrations" + (seg[1] ? "/" + String(seg[1]).slice(0, 40) : ""), method: M, result: res.statusCode < 400 ? "ok" : "fail", status: res.statusCode }));
      if (seg[1] === "omniproject") return omni.route(req, res, { seg, M, ns, readJson, send, base: publicBase(req) }); // src/int-omniproject.js
      return integrations.route(req, res, { seg, M, ns, readJson, send });
    }
    if (seg[0] === "push" || seg[0] === "hooks" || (seg[0] === "plugins" && seg[1] === "fetch")) return w10i.route(req, res, { seg, M, ns, readJson, base: publicBase(req) }); // wave 10 (src/w10-int.js)
    // Calendar feeds whose hosts block browser CORS (app js/calendar/ics-fetch.js): SSRF-safe fetch, src/fetch-ics.js.
    if (seg[0] === "fetch-ics" && seg.length === 1) {
      if (M !== "GET") throw new HttpError(405, "method not allowed");
      try { return send(res, 200, await icsFetcher.fetchIcs(q.url), { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" }); }
      catch (e) { if (e instanceof HttpError) return send(res, e.status, { error: e.message }); throw e; }
    }

    throw new HttpError(404, "not found");
  }

  /* ---------------- attachments ---------------- */
  const SEG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
  function attachmentPath(ns, segs) {
    if (!segs.length || segs.length > 8) throw new HttpError(400, "invalid attachment path");
    const clean = segs.map(s => { let d; try { d = decodeURIComponent(s); } catch { throw new HttpError(400, "invalid attachment path"); } return d; });
    if (clean.some(s => !SEG_RE.test(s) || s === "." || s === ".." || s.includes(".."))) throw new HttpError(400, "invalid attachment path");
    const root = path.resolve(store.attachmentsDir(ns));
    const full = path.resolve(root, ...clean);
    if (!full.startsWith(root + path.sep)) throw new HttpError(400, "invalid attachment path");
    return { root, full, rel: clean.join("/") };
  }
  async function walk(dir, base = dir) {
    let out = [];
    let entries = [];
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { if (e.code === "ENOENT") return out; throw e; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) out = out.concat(await walk(full, base));
      else if (e.isFile() && !e.name.endsWith(".tmp")) out.push({ full, rel: path.relative(base, full).split(path.sep).join("/") });
    }
    return out;
  }
  /** Restricted projects (src/space-share.js viewOf): a member with a view reads, replaces or deletes a file that a record
      hidden from it holds or names only through a record it may see that holds the file (the attachment entry: path, blob,
      id or url, or a page's synced history), or one that shows it inline by its attachment id (att:<id>, attachment:<id>,
      data-att, a whiteboard element); a chat file (chat/<name>) also through the space's chat messages that carry it. A
      visible record that only mentions the file's name or path is not enough (404 as for a missing file). A file no hidden
      record holds or names (one only visible records use, an upload not yet referenced) stays readable. */
  async function attachmentSeen(ns, rel) {
    const c = requestContext.getStore(); const v = c && c.view; if (!v) return;
    const { snapshot } = await store.read(ns); if (isEncrypted(snapshot)) return;
    const hid = v.hidden(snapshot); if (!hid.size) return;
    const names = [rel, path.basename(rel)];
    const recs = []; // ["coll/id", record, attachment ids of this file it holds | null]
    for (const coll of ["tasks", "projects", "pages"]) {
      const m = snapshot[coll]; if (!m || typeof m !== "object") continue;
      for (const id of Object.keys(m)) { const r = m[id]; if (r && typeof r === "object") recs.push([coll + "/" + id, r, attachmentHeld(r, rel)]); }
    }
    if (!recs.some(([k, r, held]) => hid.has(k) && (held || names.some(n => JSON.stringify(r).includes(n))))) return;
    if (recs.some(([k, , held]) => held && !hid.has(k))) return; // a record it may see holds the file
    const ids = new Set(); for (const [, , held] of recs) if (held) held.forEach(x => ids.add(x));
    if (ids.size && recs.some(([k, r]) => !hid.has(k) && showsAttachment(r, ids))) return; // shown inline by its attachment id
    if (rel.startsWith("chat/")) { // the chat's own uploads: a message that carries the file (not one that mentions its name)
      let chat = null; try { chat = safeJsonParse(await fsp.readFile(path.join(store.nsDir(ns), "chat.json"), "utf8")); } catch (e) { chat = null; }
      const ops = chat && Array.isArray(chat.ops) ? chat.ops : [];
      if (ops.some(o => o && Array.isArray(o.files) && o.files.some(f => f === rel || (f && typeof f === "object" && f.p === rel)))) return;
    }
    throw new HttpError(404, "attachment not found");
  }
  /** Project roles and page shares (src/space-share.js): replacing or deleting a file needs the editor role on every record
      that names it (as changing the record itself does, src/space-content.js scope rules); a file no record names needs
      the space's editor role or an editor grant. Nothing to check for a member without grants at editor and up. */
  async function attachmentWritable(ns, rel) {
    const c = requestContext.getStore(); const cc = c && c.content; if (!cc || !cc.scoped || cc.trusted) return;
    const { snapshot } = await store.read(ns); if (!snapshot || isEncrypted(snapshot)) return;
    const names = [rel, path.basename(rel)]; let named = false;
    for (const coll of ["tasks", "projects", "pages"]) {
      const m = snapshot[coll]; if (!m || typeof m !== "object") continue;
      for (const id of Object.keys(m)) {
        const r = m[id]; if (!r || typeof r !== "object") continue;
        const t = JSON.stringify(r); if (!names.some(n => t.includes(n))) continue;
        named = true;
        if (!cc.canEdit(coll, id, r)) throw new HttpError(403, "changing this attachment needs the editor role on the item it belongs to", { code: "scope_forbidden" });
      }
    }
    if (!named && !cc.canEditSome()) throw new HttpError(403, "adding attachments needs the editor role", { code: "scope_forbidden" });
  }
  async function attachments(req, res, ns, segs, p) {
    const M = req.method;
    if (segs.length === 1 && segs[0] === "orphans" && (M === "POST" || M === "DELETE")) {
      const { snapshot } = await service.getPlain(ns);
      let chat = ""; try { chat = await fsp.readFile(path.join(store.nsDir(ns), "chat.json"), "utf8"); } catch (e) { chat = ""; } // round 10: a shared space's chat attachments are referenced from its chat
      const ref = JSON.stringify(snapshot) + chat;
      const files = await walk(path.resolve(store.attachmentsDir(ns)));
      const orphans = [], deleted = []; let skippedRecent = 0;
      const t0 = Date.now();
      for (const f of files) {
        if (ref.includes(f.rel) || ref.includes(path.basename(f.rel)) || ref.includes(path.basename(f.rel, path.extname(f.rel)))) continue;
        const st = await fsp.stat(f.full);
        if (t0 - st.mtimeMs < ORPHAN_GRACE_MS) { skippedRecent++; continue; }
        orphans.push(f.rel);
        if (M === "DELETE") {
          // each unlink passes the move guard under the namespace lock (cluster mode), as the single DELETE below: a long
          // clean-up must not change a library a move has paused (its final copy taken) or that moved away meanwhile
          let gone = 0; // measured under the lock (see DELETE below)
          const unlink = async () => { try { gone = (await fsp.stat(f.full)).size; await fsp.unlink(f.full); } catch (e) { if (e.code !== "ENOENT") throw e; gone = 0; return; } HAF.noteDelete(f.full); };
          if (store.clusterGuard) await store._guarded(ns, "write", () => store.withLock("ns:" + ns, unlink)); else await store.withLock("ns:" + ns, unlink);
          markWrote(); deleted.push(f.rel); await quota.freed(ns, gone);
        }
      }
      return send(res, 200, M === "DELETE" ? { deleted, skippedRecent } : { orphans, skippedRecent, dryRun: true });
    }
    const { full, rel } = attachmentPath(ns, segs);
    try { await attachmentSeen(ns, rel); if (M === "PUT" || M === "DELETE") await attachmentWritable(ns, rel); } catch (e) { if (M === "PUT") req.resume(); throw e; } // read, replace or delete: not a file only hidden records name; replace or delete: editor on its records
    if (M === "GET" || M === "HEAD") {
      // one open file gives the size, the ETag, the signed hash and the body: a DELETE or replace meanwhile changes none of them
      const f = await openFile(full);
      if (!f) throw new HttpError(404, "attachment not found");
      const { fh, st } = f;
      try {
        const headers = { "Content-Type": MIME[path.extname(full).toLowerCase()] || "application/octet-stream", "Content-Length": String(st.size), ETag: `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`, "X-Content-Type-Options": "nosniff", "Content-Disposition": "attachment", "Cache-Control": "private, no-store" };
        if (M === "GET" && res.trellisFileHash) res.trellisBodyHash = await res.trellisFileHash(full, st, fh); // the signed answer's body hash (5h)
        res.writeHead(200, Object.assign(corsHeaders(req), headers));
      } catch (e) { await fh.close().catch(() => {}); throw e; }
      if (M === "HEAD") { await fh.close().catch(() => {}); return res.end(); }
      return sendFile(res, fh, st.size);
    }
    if (M === "PUT") {
      const declared = Number(req.headers["content-length"]);
      if (Number.isFinite(declared) && declared > config.maxAttachment) { req.resume(); throw new HttpError(413, "attachment too large", { limitBytes: config.maxAttachment }); }
      // storage budget (SRV-01): reserve the declared size (or the per-file limit when none is declared) before streaming
      let held; try { held = await quota.reserve(ns, Number.isFinite(declared) && declared >= 0 ? declared : config.maxAttachment); } catch (e) { req.resume(); throw e; }
      let oldSize = 0; // the size of the file this upload replaces: read under the namespace lock just before the rename below
      try {
        await fsp.mkdir(path.dirname(full), { recursive: true });
        const tmp = `${full}.${crypto.randomBytes(4).toString("hex")}.tmp`;
        await new Promise((resolve, reject) => {
          const out = fs.createWriteStream(tmp, { mode: 0o600 });
          let size = 0, failed = false;
          const fail = e => { if (failed) return; failed = true; req.unpipe(out); out.destroy(); req.resume(); fsp.unlink(tmp).catch(() => {}); reject(e); };
          req.on("data", c => { size += c.length; if (size > config.maxAttachment) fail(new HttpError(413, "attachment too large", { limitBytes: config.maxAttachment })); else if (size > held.bytes) fail(new HttpError(413, "the upload is larger than its Content-Length")); });
          req.on("error", fail); out.on("error", fail);
          out.on("finish", () => { if (!failed) resolve(size); });
          req.pipe(out);
        });
        // the request's guard (a member removed meanwhile; WS4 G9: a space turned end-to-end encrypted meanwhile) and the rename
        // run under the namespace lock, so a conversion's wipe (which holds it) comes wholly before or after them
        // the replaced size is read here, under the lock, so concurrent replacements of one file each subtract only the file
        // they really replaced (a size read before the body streamed was subtracted once per upload: the budget drifted down)
        const put = async () => { await requestGuard(ns); if (store.writeGuard) store.writeGuard(ns); oldSize = 0; try { const o = await fsp.stat(full); if (o.isFile()) oldSize = o.size; } catch (e) { /* new file */ } await fsp.rename(tmp, full); HAF.noteWrite(full); markWrote(); }; // the lease, at commit time
        // a cluster node: the rename passes the move guard and is ordered with a freeze of this namespace (src/store.js _guarded)
        if (store.clusterGuard) { try { await store._guarded(ns, "write", () => store.withLock("ns:" + ns, put)); } catch (e) { await fsp.unlink(tmp).catch(() => {}); throw e; } }
        else { try { await store.withLock("ns:" + ns, put); } catch (e) { await fsp.unlink(tmp).catch(() => {}); throw e; } }
      } catch (e) {
        await held.release(); req.resume();
        await requestGuard(ns); // the folder went with a conversion's wipe mid-upload: answer that (409), not a path error
        throw pathClash(e);
      }
      const st = await fsp.stat(full);
      await held.commit(st.size, oldSize);
      return send(res, 201, { ok: true, path: rel, size: st.size });
    }
    if (M === "DELETE") {
      let gone = 0;
      const unlink = async () => {
        try { gone = (await fsp.stat(full)).size; } catch (e) { /* missing: 404 below */ }
        try { await fsp.unlink(full); } catch (e) { if (e.code === "ENOENT" || e.code === "ENOTDIR") throw new HttpError(404, "attachment not found"); throw pathClash(e); }
        HAF.noteDelete(full);
      };
      // a cluster node: the unlink passes the move guard under the namespace lock, so a freeze waits for it (src/store.js
      // _guarded; a guard passed before the pause with the unlink after the final copy would lose the delete)
      // under the namespace lock as an upload's rename is, so the size freed is the size of the file this unlink removed
      if (store.clusterGuard) await store._guarded(ns, "write", () => store.withLock("ns:" + ns, unlink)); else await store.withLock("ns:" + ns, unlink);
      await quota.freed(ns, gone);
      return send(res, 200, { ok: true });
    }
    throw new HttpError(405, "method not allowed");
  }

  /** An attachment path that runs through a file or names a folder (fuzzing: "a1.txt/x" after "a1.txt" was a 500,
   *  ENOTDIR) → 409; any other error as it is. @param {any} e */
  function pathClash(e) { return e && ["ENOTDIR", "EISDIR", "EEXIST", "EPERM"].includes(e.code) ? new HttpError(409, "that attachment path clashes with another attachment") : e; }

  /* ---------------- request entry ---------------- */
  async function route(req, res) {
    // the base prepended, not passed as the base: a path starting "//" (or "/\\") would be read as a protocol-relative URL,
    // "Invalid URL", a 500 on every such request (fuzzing)
    const url = new URL("http://local" + (String(req.url).startsWith("/") ? req.url : "/" + req.url));
    const p = url.pathname;
    const ip = ipKey(clientIp(req)); // the rate-limit key (IPv6: its /64); the audit trail keeps the address itself
    res.setHeader("X-Trellis-Epoch", String(ha.epoch())); // devices remember the highest epoch they saw (package n-ha)
    // docs/SECURITY-MODEL.md 5h (src/transport-sec.js): answers to the API are signed with the server's identity key; an
    // authenticated request over plain http from a public address is refused (426) unless TRELLIS_SYNC_ALLOW_HTTP=1
    if (tsec.wantsSig(p)) { tsec.signAnswers(req, res); res.trellisFileHash = tsec.fileHash; }
    if ((req.headers.authorization || req.headers["x-pair-secret"] || p.startsWith("/v1/devices/pair-request") || (req.headers.cookie && /^\/(?:admin|account\/api)(?:\/|$)/.test(p))) && tsec.plainPublic(req, clientIp(req))) {
      applyBaseHeaders(req, res, config);
      return send(res, 426, { error: "this server accepts sign-ins only over https: use its https:// address (plain http works only from local and private networks)", code: "https_required" }, { Upgrade: "TLS/1.3, HTTP/1.1", "Cache-Control": "no-store" });
    }
    // server administration (src/admin.js): same-origin only, never CORS headers; counted in the per-IP API limit
    if (p === "/admin" || p.startsWith("/admin/")) {
      applyBaseHeaders(req, res, config);
      if (requests.exceeded(ip)) return tooMany(res);
      if (edge.enabled && await edge.adminRoute(req, res, url, { readJson, send })) return; // package p-edge: /admin/api/status, /admin/api/abuse
      if (billing && await billing.adminRoute(req, res, url, { readJson, send })) return; // package p-billing: /admin/api/billing
      if (await admin.route(req, res, url, { readJson, send })) return;
    }
    // hosted accounts (src/accounts.js): same-origin only like /admin, never CORS headers; counted in the per-IP API limit
    if (accounts && (p === "/account/api" || p.startsWith("/account/api/"))) {
      applyBaseHeaders(req, res, config);
      if (requests.exceeded(ip)) return tooMany(res);
      if (ha.gate(req, res, p, send, true)) return;
      if (await accounts.route(req, res, url, { readJson, send })) return;
    }
    // package p-billing (src/billing.js): Stripe's webhook (no session: the Stripe-Signature HMAC authenticates it)
    if (billing && (p === "/billing/stripe/webhook" || p === "/billing/stripe/webhook/")) {
      applyBaseHeaders(req, res, config);
      if (requests.exceeded(ip)) return tooMany(res);
      if (ha.gate(req, res, p, send, true)) return;
      if (accounts) await accounts.ready;
      return billing.webhook(req, res, send);
    }
    if (accounts) await accounts.ready; // account libraries join nsSet once the secret index is loaded
    // wave Q: the public API (src/int-api.js) keeps its own CORS allowlist and answers problem+json
    if (p === "/api" || p.startsWith("/api/")) { applyBaseHeaders(req, res, config); if (requests.exceeded(ip)) return tooMany(res); if (ha.gate(req, res, p, send, true)) return; return publicApi.route(req, res, url, { authFailed: () => authFails.hit(ip), throttled: () => authFails.over(ip) }); }
    const cors = corsHeaders(req);
    for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
    applyBaseHeaders(req, res, config); // nosniff, no-referrer, no framing, API CSP, HSTS over TLS (src/security.js)
    const api = API_PATH.test(p);

    if (req.method === "OPTIONS" && (p === "/dav" || p.startsWith("/dav/"))) return send(res, 200, "", { DAV: "1, 2, 3, calendar-access, extended-mkcol", Allow: "OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, REPORT, MKCALENDAR, MKCOL" });
    if (req.method === "OPTIONS") return send(res, 204, null);
    if (p === "/ready" && draining) return send(res, 503, { ready: false, role: ha.role(), reason: "draining" }, { "Cache-Control": "no-store", "Retry-After": "5" });
    if (p === "/ready") return ha.readyRoute(res, send); // readiness (package n-ha): 200 only on a ready primary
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
      return send(res, 200, out);
    }
    if (await ha.replicaRoute(req, res, url, send)) return; // /v1/replica/* (the primary's replica API; own limits and token)
    if (ha.gate(req, res, p, send, api || CLIENT_PATH.test(p) || !SAFE_METHOD.has(req.method))) return; // a standby or fenced server: 503 for client routes (API, published pages, capture hooks, OAuth pages) and for every write
    // TRELLIS_SYNC_SIGNAL_ONLY: nothing but the signalling relay (and the web app's files, if any)
    if (config.signalOnly && p.replace(/\/+$/, "") !== "/v1/signal" && (api || p.startsWith("/p/"))) { if (requests.exceeded(ip)) return tooMany(res); throw new HttpError(404, "not found"); }
    // a shared-space member's live messages (POST /v1/live) have their own per-member rate (src/live.js), counted after the
    // token is known: cursors at typing speed would otherwise use up the per-IP and per-token budgets of ordinary requests
    const liveMsg = !!live && p === "/v1/live" && req.method === "POST"; // R9-01: GET (opening a stream) keeps the ordinary limits
    if (api && !liveMsg && requests.exceeded(ip)) return tooMany(res);

    const authFailed = () => { authFails.hit(ip); };
    const throttled = () => authFails.over(ip);
    // package p-edge (src/edge.js): the status page, proof-of-work challenges, abuse reports on published pages
    if (edge.enabled && await edge.publicRoute(req, res, url, { ip, send, tooMany: () => (!api && requests.exceeded(ip) ? (tooMany(res), true) : false) })) return;

    if ((p.startsWith("/push/action/") || p.startsWith("/hooks/in/") || p.startsWith("/slack/in/")) && await w10i.publicRoute(req, res, p, { throttled, authFailed })) return; // wave 10: push actions, incoming webhooks, Slack capture

    if (p.startsWith("/omni/in/") && await omni.publicRoute(req, res, p, { send, readBody, secretNs, throttled, authFailed })) return; // OmniProject webhook (src/int-omniproject.js)
    if ((p.startsWith("/oauth/ws/") || p.startsWith("/hooks/ws/")) && await ws.publicRoute(req, res, p, url, { throttled, authFailed })) return; // wave Q: OAuth pages, Graph / Google push (src/int-ws.js)

    if (p.startsWith("/p/") && await publish.publicRoute(req, res, p, { ip, throttled, authFailed })) return; // docs wave: published pages and forms
    if (p.startsWith("/v1/connect/")) return connect.route(req, res, url, { throttled, authFailed }); // the connect endpoint: a connection token, not a library token

    // Inbound email webhook: the path secret is the credential (no bearer token; mail services can't send one).
    let em;
    if ((em = /^\/v1\/email-in\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
      const ns = await pathSecretNs(em[1], "email", ip);
      if (req.method !== "POST") return send(res, 405, { error: "POST only" }, { Allow: "POST" });
      const ctype = String(req.headers["content-type"] || "");
      const buf = await readBody(req, /^multipart\//i.test(ctype) ? config.maxAttachment : Math.max(config.maxJsonBody, 10 * 1024 * 1024));
      const r = await service.emailIn(ns, emailToTask(readInbound(ctype, buf, { maxParts: config.multipartMaxParts })));
      return send(res, r.replayed ? 200 : 201, { ok: true, id: r.task.id, replayed: !!r.replayed });
    }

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
      return spaces.join(req, res, { ip, throttled, authFailed, readJson, send });
    }
    // a new device's pairing request (src/devices.js): it holds no credential yet; the pairing secret and the approval guard it
    if (p.startsWith("/v1/devices/pair-request") && await devices.publicRoute(req, res, p, { ip: clientIp(req), throttled, authFailed, readJson, send })) return;

    if (p === "/v1" || p.startsWith("/v1/")) {
      if (throttled() && p.startsWith("/v1/devices/pair")) return devices.throttledAnswer(res, send); // one pairing 429 for everyone
      if (throttled()) return send(res, 429, { error: "too many failed authentication attempts; try again later" }, { "Retry-After": String(Math.ceil(config.rateWindowMs / 1000)) });
      const auth = await authenticate(req);
      if (!auth) { authFailed(); return send(res, 401, { error: "missing or invalid bearer token" }, { "WWW-Authenticate": 'Bearer realm="trellis-sync"' }); }
      // a removed device (src/devices.js): 401 naming its own id, and whether it should erase its local data (the library's
      // setting when it was removed); the app erases only on exactly this answer for its own id
      if (auth.removed) return send(res, 401, { error: "this device was removed from the library", code: "device_removed", device: auth.removed.device, wipe: auth.removed.wipe, reason: auth.removed.reason }, { "WWW-Authenticate": 'Bearer realm="trellis-sync"', "Cache-Control": "no-store" });
      // the device proof (src/transport-sec.js; TRELLIS_SYNC_REQUIRE_PROOF): a credential bound to a device key works only with
      // that key's proof; under "all" a library credential without a key may only register a device or enrol its key
      { const sg = p.replace(/\/+$/, "").split("/"); const boot = (sg[2] === "devices" && sg.length === 3 && req.method === "POST") || (sg[2] === "devices" && sg[4] === "proof-key" && sg.length === 5);
        try { tsec.checkProof(req, auth, bearerOf(req), { bootstrap: boot }); } catch (e) { authFailed(); throw e; } }
      { const c = requestContext.getStore(); if (c) c.actor = actorOf(auth); } // who the audit log names (src/audit-log.js)
      noteCredential(auth);
      if (liveMsg && auth.kind !== "member" && requests.exceeded(ip)) return tooMany(res);
      { const st = ha.minEpoch(req); if (st) return send(res, 409, st, { "Cache-Control": "no-store" }); } // a device saw a newer server (n-ha)
      if (!(liveMsg && auth.kind === "member") && perToken.exceeded(tokenKey(auth))) return tooMany(res, "too many requests for this token; try again later");
      if (cluster && auth.ns) await cluster.gate(auth.ns); // a move's write pause, or a library this node no longer serves
      return v1(req, res, url, auth);
    }

    // CalDAV (VTODO collections per project) for Apple Reminders, Thunderbird, DAVx5 / Tasks.org …
    if (p === "/.well-known/caldav" || p === "/.well-known/caldav/") return send(res, 301, "", { Location: "/dav/" });
    // where to report a vulnerability (RFC 9116, src/security-txt.js); TRELLIS_SYNC_SECURITY_CONTACT=off turns it off
    if (p === "/.well-known/security.txt" && (req.method === "GET" || req.method === "HEAD")) {
      if (config.securityContact === "off") throw new HttpError(404, "not found");
      return send(res, 200, securityTxt({ contact: config.securityContact || null, publicUrl: config.publicUrl, now: clock() }), { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" });
    }
    // the server's public identity key (src/server-key.js): clients pin it on first use and compare its fingerprint
    if (p === "/.well-known/trellis-server-key" || p === "/.well-known/trellis-server-key/") { const d = serverKey.document(); return d ? send(res, 200, d, { "Cache-Control": "no-store" }) : send(res, 503, { error: "this server has no identity key yet", code: "no_server_key" }, { "Retry-After": "5" }); } // a promoted standby waiting for the primary's key: try again
    if (p === "/dav" || p.startsWith("/dav/")) {
      if (throttled()) return send(res, 429, { error: "too many failed authentication attempts; try again later" });
      const bm = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || "");
      let ns = basicToken(req) || await basicSecret(req);
      // HTTP Basic carries no device proof: under TRELLIS_SYNC_REQUIRE_PROOF=all every full-library credential needs one, so
      // the policy refuses Basic as it refuses the same credential as a bearer token (src/transport-sec.js checkProof)
      if (ns && tsec.policy === "all") {
        authFailed();
        return send(res, 401, { error: "this server requires every library credential to be bound to a device key (TRELLIS_SYNC_REQUIRE_PROOF=all), so CalDAV with a password is turned off", code: "proof_required" }, { "WWW-Authenticate": 'Basic realm="Trellis CalDAV", charset="UTF-8"' });
      }
      if (!ns && bm) { const a = await authenticateProven(req); if (a && a.kind === "full") ns = a.ns; }
      if (!ns) {
        if (req.method === "OPTIONS") return send(res, 200, "", { DAV: "1, 2, 3, calendar-access" });
        authFailed(); return send(res, 401, { error: "sign in with your sync token as the password" }, { "WWW-Authenticate": 'Basic realm="Trellis CalDAV", charset="UTF-8"' });
      }
      if (perToken.exceeded("ns:" + ns)) return tooMany(res, "too many requests for this token; try again later");
      if (cluster) await cluster.gate(ns);
      return caldav.handle(req, res, ns, url);
    }

    let m;
    if ((m = /^\/calendar\/([A-Za-z0-9_-]{16,200})\.ics$/.exec(p)) && (req.method === "GET" || req.method === "HEAD")) {
      const ns = await pathSecretNs(m[1], "calendar", ip);
      const { snapshot } = await service.getPlain(ns);
      return send(res, 200, buildIcs(snapshot, { now: clock().getTime() }), { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300" });
    }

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
        return send(res, 401, { jsonrpc: "2.0", id: null, error: { code: -32001, message: expired ? "this MCP secret has expired" : "send an MCP secret: Authorization: Bearer <secret>" } }, { "WWW-Authenticate": `Bearer realm="trellis-mcp"${expired ? ', error="invalid_token"' : ""}` });
      }
      if (perToken.exceeded("mcp:" + (e.id || e.ns))) { req.resume(); return tooMany(res, "too many requests for this MCP secret; try again later"); } // per secret
      return mcpRoute(req, res, e.ns, mcpGrantOf(e, "bearer"));
    }
    if ((m = /^\/mcp\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
      if (authFails.over(ip)) throw new HttpError(429, "too many requests");
      const e = await store.lookupSecret(m[1]);
      // the path form: the connector URL's secret (every scope, as before), or a named secret made with pathForm: true
      const ok = !!e && nsSet.has(e.ns) && (e.kind === "mcp" || (e.kind === "mcpkey" && e.pathForm === true && !(e.expiresAt && Date.parse(e.expiresAt) <= clock().getTime())));
      if (!ok) { authFails.hit(ip); throw new HttpError(404, "not found"); }
      return mcpRoute(req, res, e.ns, mcpGrantOf(e, "path"));
    }
    if ((m = /^\/broker\/([A-Za-z0-9_-]{16,200})\/?$/.exec(p))) {
      if (throttled()) return send(res, 429, { success: false, message: "too many requests" });
      const ns = await secretNs(m[1], "broker");
      if (!ns) { authFailed(); return send(res, 404, { success: false, message: "not found" }); }
      if (req.method !== "POST") return send(res, 405, { success: false, message: "POST only" }, { Allow: "POST" });
      const buf = await readBody(req, Math.max(config.maxMcpBody || 0, config.maxJsonBody));
      const r = await broker.handle(ns, buf.toString("utf8"), req.headers);
      return send(res, r.status, r.wire, r.headers);
    }

    if (webapp && await webapp.serve(req, res, p)) return;
    if (!api && requests.exceeded(ip)) return tooMany(res); // unknown paths still count toward the per-IP limit
    throw new HttpError(404, "not found");
  }

  // a node in a cluster (package o-scale, src/cluster/node.js): the node token on proxied requests, the internal
  // /_cluster/ API, the move guard, the index feed the proxies follow; null outside a cluster
  const cluster = config.cluster ? require("./cluster/node").createClusterNode({ config, store, logger, clock, nsSet, devices, w10d, live, ha, audit, spaces, admin, bus, hooks: opts.clusterHooks || {} }) : null;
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
    requestContext.run({ ip: clientIp(req), ua: req.headers["user-agent"] || "", rid, urid }, () => route(req, res)).catch(err => {
      if (!err.status || err.status >= 500) logger.error("handler error", { path: redactPath(req.url), err: String(err && err.stack || err).slice(0, 2000) });
      if (res.headersSent) { res.destroy(); return; }
      sendError(res, err);
    });
  });
  server.requestTimeout = 120000;
  w10d.attach(server); // open event streams end on close
  if (live) { const c1 = server.close.bind(server); server.close = function (cb) { live.closeAll(); return c1(cb); }; } // and live streams
  if (signal) { const c2 = server.close.bind(server); server.close = function (cb) { signal.close(); return c2(cb); }; } // and waiting signalling reads
  { const c3 = server.close.bind(server); server.close = function (cb) { imap.stop(); return c3(cb); }; } // IMAP watchers end with the server
  if (cluster) { const c4 = server.close.bind(server); server.close = function (cb) { cluster.stop(); return c4(cb); }; }
  if (edge.enabled) { const c5 = server.close.bind(server); server.close = function (cb) { edge.stop(); return c5(cb); }; } // package p-edge: samples and bans saved
  if (accounts) { const c5 = server.close.bind(server); server.close = function (cb) { accounts.stop(); return c5(cb); }; }
  if (billing) { const c6 = server.close.bind(server); server.close = function (cb) { billing.stop(); return c6(cb); }; }
  if (!opts.bus) { const c7 = server.close.bind(server); server.close = function (cb) { bus.stop().catch(() => {}); return c7(cb); }; } // the bus drains (its outbox keeps the rest)
  return { server, serverKey, tsec, store, service, broker, bus, busReady, mcp, caldav, integrations, omni, ws, nextcloud, webapp, w10i, w10d, quota, converter, spaces, live, publish, signal, imap, devices, admin, oidc, ha, cluster, audit, edge, accounts, billing,
    // package o-ops: the limiters the metrics count (src/node-metrics.js), the request observer, draining (src/drain.js)
    limiters: { authFails, requests, perToken }, httpObs, setDraining: v => { draining = !!v; if (draining) for (const r of open) if (!r.headersSent) r.setHeader("Connection", "close"); }, draining: () => draining };
}

module.exports = { createApp, VERSION };
