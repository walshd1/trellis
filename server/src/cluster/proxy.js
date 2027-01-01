"use strict";
/**
 * The routing proxy (package o-scale; docs/SCALING-PLAN.md §1, §4; docs/OPERATIONS.md "Cluster"; docs/SECURITY-MODEL.md
 * "Cluster"). `trellis-sync-server proxy`. Devices keep their server address: it now points here. Node built-ins only.
 *
 * Routing: every request is tied to a namespace (or a node) without the node's help:
 * - Authorization: Bearer <secret> (/v1/…, CalDAV, WebDAV), HTTP Basic (/dav: the password, else the user name), and the
 *   secrets in paths (/v1/email-in/<s>, /hooks/in/<s>, /slack/in/<s>, /calendar/<s>.ics, /mcp/<s>, /broker/<s>): h =
 *   sha256(secret). A configured library token hashes straight to its namespace (the map lists it); else the secret index
 *   (below) gives the namespace; else the nodes are asked (the ring's home for h first, then the others) and the answer is
 *   cached (a negative answer for 5 s). A namespace the map does not list yet: the map is refreshed once, then a library a
 *   node said it is configured with is placed by the control node (candidates: the nodes that said so), else the ring.
 * - /p/<slug> (published pages and forms): sha256(slug) in the index (the nodes publish slug hashes, never slugs).
 * - /push/action/<token>: the namespace inside the (signed) token; the node checks the signature.
 * - /v1/join: the space id in the JSON body (buffered, ≤ 64 KB) → sha256("space:" + id).
 * - /account/api/… (hosted accounts, src/accounts.js): the organisation id in the path ("tor_" + id), a link token in the
 *   JSON body, the account session cookie, a passkey's user handle, else the e-mail address's lookup key; an unknown
 *   address (a sign-up) goes to the ring's node for that key.
 * - POST /billing/stripe/webhook (package p-billing, src/billing.js): the Stripe customer id in the JSON body
 *   (data.object.customer, or data.object.id of a customer object) → "tbc_" + id in the index, the node holding the payer's
 *   billing state; an unknown customer goes to any node (which acknowledges and ignores it). The node checks the signature.
 * - Device pairing: POST /v1/devices/pair-request goes to a node chosen by the ring over sha256(client address); the proxy
 *   records request id → node and sha256(code) → node from its answer (10 minutes). GET/POST …/pair-request/<id> follow
 *   the id. When an existing device claims a code (POST /v1/devices/pair/claim) on a library held by another node, the
 *   proxy moves the open request there first (POST /_cluster/pair/export on the old node, /_cluster/pair/import on the
 *   library's node) and re-points the id. After a proxy restart unknown ids are asked of every node (/_cluster/pair/has).
 * - /health and /ready: answered here (ready = a map is loaded and at least one node is ready). /admin and /admin/…: the
 *   control node (TRELLIS_PROXY_CONTROL_URL, or the one inside this process), with the node token. /_cluster/…,
 *   /cluster/… and /v1/replica/…: 404 (internal only). Anything else (the web app's files): any ready node.
 *
 * The secret index: per node, the first 32 hex digits of sha256(secret) → namespace, never a secret. Each node's index is
 * fetched whole at start (GET /_cluster/index, NDJSON, rebuilt on every proxy start) and then followed with a long poll
 * (GET /_cluster/index/changes?since&instance&wait=25; a new instance or a gap fetches it whole again). Both need the node
 * token; entries come only from nodes. Kept per node, so a node dropping an entry never removes another node's. With
 * TRELLIS_PROXY_INDEX=lookup the proxy follows no index and only caches what its lookups answer (less memory; every first
 * use of a secret costs a lookup).
 * Residual (docs/SECURITY-MODEL.md §7): the proxy knows which secret hash belongs to which library, so someone holding
 * a proxy's memory can link a seen secret to its library (not use it: the hash is not the secret).
 *
 * Health: each node's /ready and its standby's (src/cluster/health.js); requests go to the ready member (the higher
 * X-Trellis-Epoch when both answer), 503 + Retry-After when neither is. Devices' X-Trellis-Min-Epoch is dropped (epochs are
 * per node; the proxy does the choosing) and X-Trellis-Epoch is not passed back.
 *
 * Forwarding: HTTP/1.1 with keep-alive agents per node; bodies and answers are streamed (uploads, event streams, long
 * polls). Hop-by-hop headers (Connection and what it names, Keep-Alive, TE, Trailer, Transfer-Encoding, Upgrade,
 * Proxy-*) are dropped both ways, as are client-sent X-Trellis-Node-Token / -Client-IP / -Admin-*. Set: X-Forwarded-For
 * (appended), -Proto, -Host, X-Trellis-Client-IP (the client: the socket address, or with TRELLIS_PROXY_TRUSTED_HOPS=N the
 * Nth entry from the right of X-Forwarded-For), X-Request-Id (always the proxy's own; echoed; a client's is never kept),
 * X-Trellis-Upstream-Id and traceparent / tracestate (only with TRELLIS_PROXY_UPSTREAM_IDS=1: the proxy in front sets them),
 * X-Trellis-Node-Token. Limits: TRELLIS_PROXY_MAX_BODY (default 64 MB; 413), header and request time-outs, upstream
 * connect / answer time-out TRELLIS_PROXY_UPSTREAM_TIMEOUT_MS (default 60 s; event streams are exempt once open).
 * A node's 421 (the library moved, or a stale map) with X-Trellis-Replayable: 1 is replayed once on the node the refreshed
 * map names, when the body was buffered (≤ 1 MB); otherwise 503 + Retry-After: 1 and the client retries.
 *
 * Per-address limits (docs/SCALING-PLAN.md §3): failed sign-ins (a node's 401 / 403 / 404 on a secret route) per client
 * address: TRELLIS_PROXY_AUTH_FAIL_MAX (default 50) per TRELLIS_PROXY_LIMIT_WINDOW_MS (15 minutes), then 429 before any
 * node is asked; tokens no node knows: TRELLIS_PROXY_UNKNOWN_MAX (default 30) per window, then 429 (each miss costs a
 * lookup on every node). Nodes keep their own per-library limits.
 *
 * Event streams are counted (proxy_sse_connections); a map change that moves a library ends its streams with a retry hint.
 * Shutdown (SIGTERM): /ready answers 503, no new connections, requests in flight finish within TRELLIS_SHUTDOWN_GRACE_MS,
 * event streams end with "retry: 2000", the rest is cut at the deadline.
 *
 * API: proxyConfig(env) → cfg; createProxy({cfg, logger}) → {server, start(), stop(), stats(), index, mapc, health}.
 * stats() (docs/OPERATIONS.md "Cluster"; proxy_requests_total is {node: {code_class: n}}): proxy_requests_total{node,code_class},
 * proxy_upstream_errors_total{node}, proxy_lookup_misses_total, proxy_index_entries, proxy_map_version,
 * proxy_moves_in_progress, proxy_move_lag_seconds{namespace_hash_prefix}, proxy_sse_connections,
 * proxy_ratelimited_total{reason}, proxy_node_ready{node}. Tests: test/cluster.test.js, test/cluster-unit.test.js.
 */
const http = require("node:http");
const https = require("node:https");
const crypto = require("node:crypto");
const nodeNet = require("node:net");
const { createMapClient } = require("./map-client");
const { createHealth } = require("./health");
const { cleanUrl } = require("./map");
const net = require("./net");
const { createLimiter, forwardedIp, ipKey, safeJsonParse } = require("../security");
const { cookieValue } = require("../http-util");
const AU = require("../account-util"); // hosted accounts: the e-mail lookup key the nodes index (src/accounts.js)
const { UPSTREAM_RE } = require("../obs"); // the strict shape of an upstream proxy's request id
const { optionalLog } = require("../log");

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const NS_RE = /^[a-f0-9]{64}$/;
const HOP = new Set(["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "proxy-connection", "te", "trailer", "trailers", "transfer-encoding", "upgrade"]);
const CLIENT_DROP = ["x-trellis-node-token", "x-trellis-client-ip", "x-trellis-admin-actor", "x-trellis-admin-name", "x-trellis-min-epoch", "x-trellis-upstream-id"];
const TRACE = ["traceparent", "tracestate"]; // passed to the node only under TRELLIS_PROXY_UPSTREAM_IDS (the proxy in front sets them)
const SECRET_PATH = [
  /^\/v1\/email-in\/([A-Za-z0-9_-]{16,200})\/?$/, /^\/hooks\/in\/([A-Za-z0-9_-]{16,200})\/?$/, /^\/slack\/in\/([A-Za-z0-9_-]{16,200})\/?$/,
  /^\/calendar\/([A-Za-z0-9_-]{16,200})\.ics$/, /^\/mcp\/([A-Za-z0-9_-]{16,200})\/?$/, /^\/broker\/([A-Za-z0-9_-]{16,200})\/?$/,
];
const REPLAY_MAX = 1024 * 1024;

/** The proxy's settings from the environment (throws on a fatal misconfiguration). */
function proxyConfig(env = process.env) {
  const token = String(env.TRELLIS_PROXY_NODE_TOKEN || "");
  if (token.length < 32 || token.length > 512 || /\s/.test(token)) throw new Error("TRELLIS_PROXY_NODE_TOKEN must be 32 to 512 characters without spaces");
  const n = (v, d, min = 0) => { const x = Number(v); return v !== undefined && v !== "" && Number.isFinite(x) && x >= min ? Math.floor(x) : d; };
  const withControl = env.TRELLIS_PROXY_WITH_CONTROL === "1";
  const mapSource = env.TRELLIS_PROXY_MAP || (withControl ? "control" : "");
  if (!mapSource) throw new Error("TRELLIS_PROXY_MAP must be the node map file's path, or control");
  let controlUrls = String(env.TRELLIS_PROXY_CONTROL_URL || "").split(",").map(s => s.trim()).filter(Boolean).map(u => cleanUrl(u, "TRELLIS_PROXY_CONTROL_URL"));
  if (withControl && !controlUrls.length) controlUrls = [`http://127.0.0.1:${n(env.TRELLIS_CONTROL_PORT, 8788)}`];
  if (mapSource === "control" && !controlUrls.length) throw new Error("TRELLIS_PROXY_MAP=control needs TRELLIS_PROXY_CONTROL_URL");
  return {
    port: n(env.PORT, 8787), host: env.TRELLIS_PROXY_HOST || "0.0.0.0",
    mapSource, controlUrls, nodeToken: token, withControl,
    trustedHops: n(env.TRELLIS_PROXY_TRUSTED_HOPS, 0),
    // "1" (with trusted hops): the proxy in front sets X-Request-Id and the trace context itself; its id goes to the node as
    // X-Trellis-Upstream-Id (logged as upstream_rid) and its traceparent / tracestate pass on. Off: both are dropped.
    upstreamIds: env.TRELLIS_PROXY_UPSTREAM_IDS === "1" && n(env.TRELLIS_PROXY_TRUSTED_HOPS, 0) > 0,
    maxBody: n(env.TRELLIS_PROXY_MAX_BODY, 64 * 1024 * 1024),
    upstreamTimeoutMs: n(env.TRELLIS_PROXY_UPSTREAM_TIMEOUT_MS, 60000, 1000),
    graceMs: n(env.TRELLIS_SHUTDOWN_GRACE_MS, 20000),
    authFailMax: n(env.TRELLIS_PROXY_AUTH_FAIL_MAX, 50),
    unknownMax: n(env.TRELLIS_PROXY_UNKNOWN_MAX, 30),
    limitWindowMs: n(env.TRELLIS_PROXY_LIMIT_WINDOW_MS, 15 * 60 * 1000, 1000),
    healthMs: n(env.TRELLIS_PROXY_HEALTH_MS, 2000, 100),
    mapPollMs: n(env.TRELLIS_PROXY_MAP_POLL_MS, 2000, 100),
    maxSockets: n(env.TRELLIS_PROXY_MAX_SOCKETS, 1024, 1),
    indexMode: env.TRELLIS_PROXY_INDEX === "lookup" ? "lookup" : "follow",
    allowHttp: env.TRELLIS_CLUSTER_ALLOW_HTTP === "1",
  };
}

/** A small bounded cache with expiry (negative lookups, pairing ids). */
function ttlCache(max, ttlMs) {
  const m = new Map();
  return {
    get(k) { const e = m.get(k); if (!e) return undefined; if (e.t < Date.now()) { m.delete(k); return undefined; } return e.v; },
    set(k, v, ms = ttlMs) { m.delete(k); m.set(k, { v, t: Date.now() + ms }); if (m.size > max) m.delete(m.keys().next().value); },
    delete: k => m.delete(k),
    get size() { return m.size; },
  };
}

/** The secret index (see the header): per node h32 → ns, followed from each node. */
function createIndex({ nodes, base, token, logger, intern, follow: following = true }) {
  const per = new Map(); // node id → {map: Map<h32, ns>, instance, seq, loop}
  let stopped = false;
  const log = optionalLog(logger);
  /** Follow one node until it leaves the map or the proxy stops. */
  async function follow(id) {
    const st = per.get(id);
    while (!stopped && per.get(id) === st) {
      const b = base(id);
      if (!b) { await sleep(500); continue; }
      try {
        if (!st.instance) {
          const fresh = new Map(); let head = null;
          const code = await net.readNdjson(b + "/_cluster/index", { token, timeoutMs: 600000 }, line => {
            if (!head) { head = line; return; }
            if (Array.isArray(line) && typeof line[0] === "string" && NS_RE.test(String(line[1]))) fresh.set(line[0], intern(line[1]));
          });
          if (code !== 200 || !head) throw new Error("index answered " + code);
          st.map = fresh; st.instance = head.instance; st.seq = head.seq; st.at = Date.now();
          log("info", "secret index loaded", { node: id, entries: fresh.size });
        }
        const r = await net.request(`${b}/_cluster/index/changes?since=${st.seq}&instance=${encodeURIComponent(st.instance)}&wait=25`, { token, timeoutMs: 40000 });
        if (r.status !== 200 || !r.json) throw new Error("index changes answered " + r.status);
        if (r.json.resync) { st.instance = null; continue; }
        for (const [h, ns] of r.json.changes || []) { if (ns && NS_RE.test(ns)) st.map.set(h, intern(ns)); else st.map.delete(h); }
        st.seq = r.json.seq; st.at = Date.now();
      } catch (e) {
        st.errors++; if (!stopped) await sleep(1000);
      }
    }
  }
  const sleep = ms => new Promise(r => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });
  return {
    /** Start following the nodes of the map (and stop following removed ones). */
    sync() {
      const ids = new Set(nodes().map(n => n.id));
      for (const id of [...per.keys()]) if (!ids.has(id)) per.delete(id);
      for (const id of ids) if (!per.has(id)) { const st = { map: new Map(), instance: null, seq: 0, errors: 0, at: 0 }; per.set(id, st); if (following) follow(id); }
    },
    /** The namespace of h32 (any node's entry), or null. */
    lookup(h32) { for (const st of per.values()) { const ns = st.map.get(h32); if (ns) return ns; } return null; },
    /** The node whose index holds h32, or null. */
    nodeOf(h32) { for (const [id, st] of per) if (st.map.has(h32)) return id; return null; },
    /** Add an answer from a node's lookup (until that node's own feed says otherwise). */
    learn(id, h32, ns) { const st = per.get(id); if (st) st.map.set(h32, intern(ns)); },
    /** Forget every entry pointing at ns that came from a lookup, not a node's feed (a revocation on the bus; lookup mode
     *  only: a followed feed removes its own entries). → the number dropped; the next use asks the node again. */
    forgetNs(ns) { if (following) return 0; let n = 0; for (const st of per.values()) for (const [h, v] of st.map) if (v === ns) { st.map.delete(h); n++; } return n; },
    size() { let n = 0; for (const st of per.values()) n += st.map.size; return n; },
    loaded: id => !!(per.get(id) || {}).instance,
    view: () => Object.fromEntries([...per].map(([id, s]) => [id, { entries: s.map.size, loaded: !!s.instance, seq: s.seq, errors: s.errors }])),
    stop() { stopped = true; },
  };
}

function createProxy({ cfg, logger = null, bus = null }) {
  const log = optionalLog(logger);
  const pool = new Map(); // namespace strings shared between the index and the caches
  const intern = s => { let v = pool.get(s); if (!v) { pool.set(s, s); v = s; } return v; };
  const counters = { requests: new Map(), upstreamErrors: new Map(), misses: 0, limited: { auth_fail: 0, unknown_token: 0, body_too_large: 0 } };
  const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  /** "node,code_class" counters → {node: {code_class: n}} (stats()). */
  const nested = m => { const o = {}; for (const [k, v] of m) { const [a, b] = k.split(","); (o[a] = o[a] || {})[b] = v; } return o; };
  const sse = new Map(); // ns → Set(res)
  let sseCount = 0;
  const mapc = createMapClient({ source: cfg.mapSource, controlUrls: cfg.controlUrls, token: cfg.nodeToken, pollMs: cfg.mapPollMs, logger, onChange: ops => onMapChange(ops) });
  const health = createHealth({ nodes: () => mapc.map.nodes(), intervalMs: cfg.healthMs, logger });
  const index = createIndex({ nodes: () => mapc.map.nodes(), base: id => health.base(id), token: cfg.nodeToken, logger, intern, follow: cfg.indexMode === "follow" });
  const negative = ttlCache(100000, 5000);
  const pairIds = ttlCache(200000, 11 * 60 * 1000), pairCodes = ttlCache(200000, 11 * 60 * 1000);
  const authFails = createLimiter(cfg.limitWindowMs, cfg.authFailMax);
  const unknown = createLimiter(cfg.limitWindowMs, cfg.unknownMax);
  let stopping = false;
  const inflight = new Set();

  /* The message bus (src/bus/index.js; optional): broadcasts make this proxy act before its long polls would tell it. The
     map's and the index's long polls stay the source of truth; every handler only refreshes or forgets. */
  const busSubs = [];
  const counters2 = { busHints: 0, busForgotten: 0 };
  if (bus) {
    const sub = (topic, handler) => bus.subscribe(topic, { group: "trellis-proxy", handler }).then(h => busSubs.push(h), e => log("warn", "bus subscription failed", { topic, err: String(e && e.code || e) }));
    sub("trellis.cluster.map-changed", m => { if (mapc.hint(m.payload.version)) counters2.busHints++; });
    sub("trellis.cluster.revoke", m => { if (m.payload.ns) counters2.busForgotten += index.forgetNs(m.payload.ns); });
    sub("trellis.cluster.cache-invalidate", m => { if (m.payload.scope === "lookup" && m.payload.h) { if (negative.delete(m.payload.h)) counters2.busForgotten++; } else if (m.payload.scope === "map") mapc.refresh(); });
  }
  /** A map change: follow new nodes; end the event streams of libraries whose node changed. */
  function onMapChange(ops) {
    index.sync(); health.check().catch(() => {});
    if (!ops) return;
    for (const op of ops) if (op.op === "ns.set") endStreams(op.ns, "moved");
  }
  function endStreams(ns, why) {
    const set = sse.get(ns); if (!set) return 0;
    for (const res of [...set]) { try { res.write("\nretry: 2000\n\n"); res.end(); } catch (e) { /* gone */ } }
    log("info", "event streams ended", { ns: ns.slice(0, 8), n: set.size, why });
    return set.size;
  }

  /* ---------- resolving ---------- */
  const lookupSlots = { busy: 0, max: 64 };
  /**
   * Ask the nodes about a hash (the ring's home first) → {ns, node} | {library: [nodes with it], here} | {unavailable} |
   * null. null (unknown everywhere) only when every node that is not down answered: a node not yet ready or failing makes
   * it {unavailable: true} (a 503 to retry, never a cached "unknown" that would sign the device out).
   */
  async function askNodes(h) {
    const live = mapc.map.nodes().filter(n => n.state !== "down");
    const list = live.filter(n => health.base(n.id));
    let missing = live.length - list.length;
    const home = mapc.map.placeHome(h);
    list.sort((a, b) => (a.id === home ? -1 : b.id === home ? 1 : 0));
    const lib = []; let here = null;
    const ask = async n => {
      try {
        const r = await net.request(health.base(n.id) + "/_cluster/lookup?h=" + h, { token: cfg.nodeToken, timeoutMs: 3000 });
        if (r.status !== 200 || !r.json) { missing++; return null; }
        if (r.json.kind === "secret" && NS_RE.test(String(r.json.ns))) { index.learn(n.id, h.slice(0, 32), r.json.ns); return { ns: r.json.ns, node: n.id, here: r.json.here !== false }; }
        if (r.json.kind === "library") { lib.push(n.id); if (r.json.here) here = n.id; }
      } catch (e) { bump(counters.upstreamErrors, n.id); missing++; }
      return null;
    };
    if (list.length) { const first = await ask(list[0]); if (first) return first; }
    const rest = await Promise.all(list.slice(1).map(ask));
    const hit = rest.find(Boolean); if (hit) return hit;
    return lib.length ? { library: lib, here } : missing ? { unavailable: true } : null;
  }
  /** The node for a namespace: the map, a refreshed map, then a placement (see the header). */
  async function nodeOfNs(ns, candidates = null) {
    let id = mapc.map.lookup(ns); if (id) return id;
    await mapc.refresh();
    id = mapc.map.lookup(ns); if (id) return id;
    if (candidates && candidates.length === 1) return candidates[0]; // configured on one node only: it holds it
    if (candidates && candidates.length > 1 && cfg.mapSource === "control") {
      try { const base = cfg.controlUrls[0]; const r = await net.request(base + "/cluster/place", { token: cfg.nodeToken, body: { ns, candidates }, timeoutMs: 5000 }); if (r.status === 200 && r.json && r.json.node) return r.json.node; } catch (e) { /* the ring */ }
    }
    return candidates && candidates.length ? candidates.sort()[0] : mapc.map.placeHome(ns);
  }
  /** Resolve a presented secret → {ns, node} | {unknown: true}. ip: the client key (unknown-token limit). */
  async function resolveSecret(secret) {
    const h = sha(secret);
    if (mapc.map.lookup(h)) return { ns: h, node: mapc.map.lookup(h) };
    // a library not in the map yet (configured on a node, its first data still being written) goes to the node that
    // knows the secret, never to the ring's guess (smoke OCL-01: a device credential minted a moment before)
    const ns0 = index.lookup(h.slice(0, 32));
    if (ns0) { const at = index.nodeOf(h.slice(0, 32)); return { ns: ns0, node: await nodeOfNs(ns0, at ? [at] : null) }; }
    if (negative.get(h)) return { unknown: true };
    counters.misses++;
    if (lookupSlots.busy >= lookupSlots.max) return { busy: true };
    lookupSlots.busy++;
    try {
      const a = await askNodes(h);
      if (!a) { negative.set(h, true); return { unknown: true }; }
      if (a.unavailable) return { busy: true };
      if (a.ns) return { ns: a.ns, node: await nodeOfNs(a.ns, a.here ? [a.node] : null) };
      return { ns: h, node: a.here || await nodeOfNs(h, a.library) };
    } finally { lookupSlots.busy--; }
  }
  /** The bearer or Basic secrets a request presents (Basic: the password, then the user name). */
  function presentedSecrets(req) {
    const a = String(req.headers.authorization || "");
    let m = /^Bearer\s+(\S{8,1024})\s*$/i.exec(a); if (m) return [m[1]];
    m = /^Basic\s+([A-Za-z0-9+/=]{4,2048})\s*$/i.exec(a);
    if (m) { const s = Buffer.from(m[1], "base64").toString("utf8"); const i = s.indexOf(":"); const user = i >= 0 ? s.slice(0, i) : s, pw = i >= 0 ? s.slice(i + 1) : ""; return [pw, user].filter(x => x && x.length >= 8 && x.length <= 1024); }
    return [];
  }
  /** Any ready node (the web app's files, unknown secrets, the first pairing step), spread by key. */
  function anyNode(key) {
    const ready = mapc.map.nodes().filter(n => n.state !== "down" && health.ready(n.id)).map(n => n.id).sort();
    if (!ready.length) return null;
    return ready[parseInt(sha(String(key)).slice(0, 8), 16) % ready.length];
  }

  /* ---------- the request path ---------- */
  const send = (res, status, obj, headers = {}) => { if (res.headersSent) { res.destroy(); return; } const b = Buffer.from(JSON.stringify(obj)); res.writeHead(status, Object.assign({ "Content-Type": "application/json; charset=utf-8", "Content-Length": String(b.length), "Cache-Control": "no-store" }, headers)); res.end(b); };
  const clientIpOf = req => { const ip = forwardedIp(req.headers["x-forwarded-for"], req.socket.remoteAddress || "unknown", cfg.trustedHops); return nodeNet.isIP(String(ip).trim()) ? String(ip).trim() : (req.socket.remoteAddress || "unknown"); };
  /** Read a body into memory up to max → Buffer, or null when it is longer (what was read is kept in req.trellisHead). */
  function bufferBody(req, max) {
    return new Promise((resolve, reject) => {
      const chunks = []; let size = 0, done = false;
      const onData = c => { size += c.length; chunks.push(c); if (size > max) { done = true; req.pause(); req.off("data", onData); req.off("end", onEnd); req.trellisHead = Buffer.concat(chunks); resolve(null); } };
      const onEnd = () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } };
      req.on("data", onData); req.on("end", onEnd); req.on("error", e => { if (!done) { done = true; reject(e); } });
    });
  }
  /** The upstream request headers (see the header). */
  function upstreamHeaders(req, ctx) {
    const out = {};
    const conn = String(req.headers.connection || "").toLowerCase().split(",").map(s => s.trim()).filter(Boolean);
    for (const [k, v] of Object.entries(req.headers)) { if (HOP.has(k) || conn.includes(k) || CLIENT_DROP.includes(k) || k === "x-forwarded-for" || k === "x-forwarded-proto" || k === "x-forwarded-host" || k === "x-request-id" || k === "x-real-ip" || k === "forwarded" || (!cfg.upstreamIds && TRACE.includes(k))) continue; out[k] = v; }
    const peer = req.socket.remoteAddress || "";
    const prior = cfg.trustedHops ? String(req.headers["x-forwarded-for"] || "").split(",").map(s => s.trim()).filter(Boolean) : [];
    out["x-forwarded-for"] = prior.concat(peer).join(", ");
    out["x-forwarded-proto"] = cfg.trustedHops && req.headers["x-forwarded-proto"] ? String(req.headers["x-forwarded-proto"]).split(",")[0].trim() : req.socket.encrypted ? "https" : "http";
    out["x-forwarded-host"] = cfg.trustedHops && req.headers["x-forwarded-host"] ? String(req.headers["x-forwarded-host"]).split(",")[0].trim() : String(req.headers.host || "");
    out["x-trellis-client-ip"] = ctx.ip;
    out["x-request-id"] = ctx.rid;
    if (ctx.urid) out["x-trellis-upstream-id"] = ctx.urid;
    out[net.NODE_HEADER] = cfg.nodeToken;
    return out;
  }
  /** Whether a request stays open (event streams, the live channel, signalling long polls): it gets the uncapped agent. */
  function longLived(req) {
    if (req.method !== "GET") return false;
    const p = String(req.url || "").split("?")[0];
    return p === "/v1/events" || p === "/v1/live" || p === "/v1/signal" || /text\/event-stream/i.test(String(req.headers.accept || ""));
  }
  /** Answer headers from a node, cleaned (hop-by-hop, the epoch, the replay flag). */
  function downstreamHeaders(h, rid) {
    const out = {}; const conn = String(h.connection || "").toLowerCase().split(",").map(s => s.trim());
    for (const [k, v] of Object.entries(h)) { if (HOP.has(k) || conn.includes(k) || k === "x-trellis-epoch" || k === "x-trellis-replayable") continue; out[k] = v; }
    out["x-request-id"] = rid;
    return out;
  }

  /**
   * Send the request to node `id` (base address). body: a Buffer (buffered) or null (stream req). → resolves when the answer
   * is finished; on a replayable 421 with a buffered body calls ctx.replay() instead.
   */
  function forward(req, res, ctx, id, base, body) {
    return new Promise(resolve => {
      const u = new URL(base + (req.url.startsWith("/") ? req.url : "/" + req.url));
      const headers = upstreamHeaders(req, ctx);
      if (body) { headers["content-length"] = String(body.length); delete headers["transfer-encoding"]; }
      const mod = u.protocol === "https:" ? https : http;
      let settled = false; const done = () => { if (!settled) { settled = true; resolve(); } };
      const up = mod.request(u, { method: req.method, headers, agent: net.agentFor(u.origin, longLived(req) ? { stream: true } : { maxSockets: cfg.maxSockets }), ca: u.protocol === "https:" ? net.clusterCa() : undefined }, ures => {
        clearTimeout(timer);
        const code = ures.statusCode;
        if (code === 421 && ures.headers["x-trellis-replayable"] === "1" && body && !ctx.replayed) { ures.resume(); ctx.replayed = true; ctx.replay().then(done, done); return; }
        if (code === 421) { ures.resume(); bump(counters.requests, id + ",4xx"); send(res, 503, { error: "this library is moving; try again", code: "moving" }, { "Retry-After": "1", "X-Request-Id": ctx.rid }); mapc.refresh(); return done(); }
        bump(counters.requests, id + "," + Math.floor(code / 100) + "xx");
        if ((code === 401 || code === 403 || (code === 404 && ctx.secretRoute)) && ctx.authRoute) authFails.hit(ctx.ipk);
        const isSse = /^text\/event-stream/i.test(String(ures.headers["content-type"] || ""));
        res.writeHead(code, ures.statusMessage, downstreamHeaders(ures.headers, ctx.rid));
        if (isSse) {
          ures.socket.setTimeout(0); up.setTimeout(0);
          sseCount++; const ns = ctx.ns; let set = null;
          if (ns) { set = sse.get(ns); if (!set) sse.set(ns, set = new Set()); set.add(res); }
          res.trellisSse = true;
          res.once("close", () => { sseCount--; if (set) { set.delete(res); if (!set.size) sse.delete(ns); } });
        }
        ures.pipe(res);
        ures.on("error", () => { res.destroy(); done(); });
        res.on("close", () => { if (!ures.complete) ures.destroy(); done(); });
        ures.on("end", done);
      });
      const fail = e => {
        if (settled) return;
        clearTimeout(timer);
        bump(counters.upstreamErrors, id);
        if (!res.headersSent) {
          if (e && e.code !== "timeout") health.fail(id);
          if (body && !ctx.retried && e && e.code !== "timeout" && (e.code === "ECONNREFUSED" || e.code === "ECONNRESET" || e.code === "EPIPE")) { ctx.retried = true; ctx.replay(true).then(done, done); return; }
          bump(counters.requests, id + ",5xx");
          send(res, e && e.code === "timeout" ? 504 : 502, { error: "the node did not answer", code: "upstream" }, { "Retry-After": "2", "X-Request-Id": ctx.rid });
        } else res.destroy();
        done();
      };
      up.on("error", fail);
      const timer = setTimeout(() => { up.destroy(Object.assign(new Error("timed out"), { code: "timeout" })); }, cfg.upstreamTimeoutMs);
      res.on("close", () => { if (!res.writableFinished) up.destroy(); });
      if (body) up.end(body);
      else {
        if (req.trellisHead) up.write(req.trellisHead);
        let size = req.trellisHead ? req.trellisHead.length : 0;
        req.on("data", c => { size += c.length; if (size > cfg.maxBody) { counters.limited.body_too_large++; up.destroy(); if (!res.headersSent) send(res, 413, { error: "request body too large" }); req.destroy(); return; } if (!up.write(c)) { req.pause(); up.once("drain", () => req.resume()); } });
        req.on("end", () => up.end());
        req.resume();
      }
    });
  }

  /** The proxy's own answers: /health, /ready, and 404 for the paths only the members of the cluster may use → whether it answered. */
  function ownAnswer(res, p) {
    if (p === "/health") { send(res, 200, { ok: true, component: "proxy", mapVersion: mapc.map.version, indexEntries: index.size(), lookupMisses: counters.misses }); return true; }
    if (p === "/ready") {
      const nodesReady = mapc.map.nodes().filter(n => health.ready(n.id)).length;
      const ok = !stopping && mapc.ready() && nodesReady > 0;
      send(res, ok ? 200 : 503, { ready: ok, map: mapc.ready(), mapVersion: mapc.map.version, nodesReady, stopping }, ok ? {} : { "Retry-After": "2" }); return true;
    }
    if (p === "/_cluster" || p.startsWith("/_cluster/") || p.startsWith("/cluster/") || p.startsWith("/v1/replica")) { send(res, 404, { error: "not found" }); return true; }
    return false;
  }
  /**
   * The body of a request, read into memory only when something needs it and it is short enough to send twice (len: its
   * Content-Length, 0 without one). read() → the Buffer, or null (longer: it is streamed). toForward() → what goes to the node.
   */
  function requestBody(req, len) {
    const bodyless = req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS" || req.method === "DELETE";
    let body = null;
    const read = async () => { if (body !== null) return body; body = bodyless && !len ? Buffer.alloc(0) : len <= REPLAY_MAX ? await bufferBody(req, REPLAY_MAX) : null; return body; };
    return {
      read,
      async toForward() {
        if (body === null && !bodyless && len <= REPLAY_MAX && len > 0) await read();
        return bodyless && body === null ? Buffer.alloc(0) : body;
      },
    };
  }

  /* Which node a request goes to. Each finder takes r = {req, res, ctx, p (the path), m (its pattern's match), body} and
     gives {ns, node} | {node}, null (any node will do: the node says what is wrong), or ANSWERED after it refused or
     answered the request itself. */
  const ANSWERED = Symbol("answered");
  const busy = res => { send(res, 503, { error: "busy; try again" }, { "Retry-After": "1" }); return ANSWERED; };
  const overLimit = (res, reason, lim, ctx) => { limited(res, reason, lim, ctx); return ANSWERED; };

  /** A push button's address: the namespace is in the signed token's payload (the node checks the signature). */
  async function pushActionTarget({ ctx, m }) {
    let v = null; try { v = safeJsonParse(Buffer.from(m[1], "base64url").toString("utf8"), { maxDepth: 2 }); } catch (e) { v = null; }
    const target = Array.isArray(v) && NS_RE.test(String(v[0])) ? { ns: v[0], node: await nodeOfNs(v[0]) } : null;
    ctx.authRoute = ctx.secretRoute = true;
    return target;
  }
  /** A published page: by its slug's hash, like a secret. */
  async function publishedPageTarget({ m }) {
    const slug = decodeURIComponentSafe(m[1]);
    const ns = index.lookup(sha(slug).slice(0, 32));
    if (ns) return { ns, node: await nodeOfNs(ns) };
    const a = await resolveSecret(slug);
    return a.ns ? a : null;
  }
  /** Joining a shared space: by the space id in the body. */
  async function joinTarget({ ctx, body }) {
    const b = await body.read(); let sid = null;
    if (b) { try { const j = safeJsonParse(b.toString("utf8"), { maxDepth: 6 }); sid = j && typeof j.spaceId === "string" && /^[A-Za-z0-9_-]{22}$/.test(j.spaceId) ? j.spaceId : null; } catch (e) { sid = null; } }
    const ns = sid ? sha("space:" + sid) : null;
    const target = ns ? { ns, node: await nodeOfNs(ns) } : null;
    ctx.authRoute = true;
    return target;
  }
  /** A new device's pairing request: started on a node picked by address, then followed to the node that holds it. */
  async function pairingTarget({ req, res, ctx, m, body }) {
    ctx.authRoute = true;
    if (!m[1]) { await pairStart(req, res, ctx, await body.read()); return ANSWERED; }
    let node = pairIds.get(m[1]);
    if (!node && unknown.over(ctx.ipk)) return overLimit(res, "unknown_token", unknown, ctx);
    if (!node) node = await findPair(m[1]);
    if (node) return { node };
    unknown.hit(ctx.ipk); return null;
  }
  /**
   * Hosted accounts (src/accounts.js): the organisation in the path, a link token in the body, the session cookie, a
   * passkey's user handle, else the e-mail address's lookup key; an address no node knows yet (a sign-up) goes to the node
   * the ring picks for its key, so one address always lands on one node (accountTarget).
   */
  async function accountApiTarget({ req, res, ctx, p, body }) {
    ctx.authRoute = true;
    if (authFails.over(ctx.ipk)) return overLimit(res, "auth_fail", authFails, ctx);
    const r = await accountTarget(req, p, await body.read());
    if (r && r.busy) return busy(res);
    return r && r.node ? r : null;
  }
  /** A Stripe webhook: by the customer its body names. */
  async function stripeTarget({ res, body }) {
    const cus = stripeCustomer(await body.read());
    if (!cus) return null;
    const a = await resolveSecret("tbc_" + cus); if (a.busy) return busy(res);
    return a.unknown ? null : a;
  }
  /** A secret address (calendar feed, MCP, incoming mail and webhooks …): by the secret in the path. */
  async function secretPathTarget({ res, ctx, m }) {
    ctx.authRoute = ctx.secretRoute = true;
    if (authFails.over(ctx.ipk)) return overLimit(res, "auth_fail", authFails, ctx);
    const a = await resolveSecret(m[1]);
    if (a.busy) return busy(res);
    if (!a.unknown) return a;
    return unknown.exceeded(ctx.ipk) ? overLimit(res, "unknown_token", unknown, ctx) : null;
  }
  /** Every other request: by the bearer or Basic credential it presents; one without goes to any node. */
  async function credentialTarget({ req, res, ctx, p, body }) {
    const secrets = presentedSecrets(req);
    if (!secrets.length) return null;
    ctx.authRoute = true;
    if (authFails.over(ctx.ipk)) return overLimit(res, "auth_fail", authFails, ctx);
    let target = null;
    for (const s of secrets) {
      const a = await resolveSecret(s);
      if (a.busy) return busy(res);
      if (!a.unknown) { target = a; break; }
    }
    if (!target) return unknown.exceeded(ctx.ipk) ? overLimit(res, "unknown_token", unknown, ctx) : null;
    if ((p === "/v1/devices/pair/claim" || p === "/v1/devices/pair/claim/") && req.method === "POST") await pairHandOver(target, await body.read());
    return target;
  }
  /** The finders with the requests they are for; the first match is asked, credentialTarget when none matches. */
  const TARGETS = [
    { match: p => /^\/push\/action\/([A-Za-z0-9_-]{20,400})\.[A-Za-z0-9_-]{16,40}\/?$/.exec(p), find: pushActionTarget },
    { match: p => /^\/p\/([^/]{1,128})\/?$/.exec(p), find: publishedPageTarget },
    { match: p => p === "/v1/join" || p === "/v1/join/", find: joinTarget },
    { match: p => /^\/v1\/devices\/pair-request(?:\/([A-Za-z0-9_-]{22}))?\/?$/.exec(p), find: pairingTarget },
    { match: p => p === "/account/api" || p.startsWith("/account/api/"), find: accountApiTarget },
    { match: (p, req) => (p === "/billing/stripe/webhook" || p === "/billing/stripe/webhook/") && req.method === "POST", find: stripeTarget },
    ...SECRET_PATH.map(re => ({ match: p => re.exec(p), find: secretPathTarget })),
  ];
  /** The node for a request (see the finders above). */
  function targetOf(r) {
    for (const { match, find } of TARGETS) { const m = match(r.p, r.req); if (m) return find(Object.assign({ m }, r)); }
    return credentialTarget(r);
  }

  /** What is known of a request from its headers: the client address and its limit key, the ids it is logged under. */
  function contextOf(req) {
    const ip = clientIpOf(req);
    // the proxy's own id always; the id of the proxy in front only as the separate upstream id, under the operator's opt-in
    const ridIn = String(req.headers["x-request-id"] || "");
    return { ip, ipk: ipKey(ip), rid: crypto.randomBytes(12).toString("base64url"), urid: cfg.upstreamIds && UPSTREAM_RE.test(ridIn) ? ridIn : null, ns: null, authRoute: false, secretRoute: false };
  }
  /** Route one client request (see the header). */
  async function route(req, res) {
    const rawUrl = String(req.url || "/");
    const p = new URL("http://proxy" + (rawUrl.startsWith("/") ? rawUrl : "/" + rawUrl)).pathname;
    const ctx = contextOf(req);
    if (ownAnswer(res, p)) return;
    const len = Number(req.headers["content-length"] || 0);
    if (len > cfg.maxBody) { counters.limited.body_too_large++; return send(res, 413, { error: "request body too large" }, { Connection: "close" }); }
    if (p === "/admin" || p.startsWith("/admin/")) { // the control node: administrators
      if (!cfg.controlUrls.length) return send(res, 404, { error: "not found" });
      return forwardTo(req, res, ctx, "control", cfg.controlUrls[0], len <= REPLAY_MAX ? await bufferBody(req, REPLAY_MAX) : null);
    }
    const body = requestBody(req, len);
    const target = await targetOf({ req, res, ctx, p, body });
    if (target === ANSWERED) return;
    if (target && target.ns) ctx.ns = target.ns;
    const node = target && target.node ? target.node : anyNode(ctx.ipk);
    if (!node) return send(res, 503, { error: "no node is ready", code: "no_node" }, { "Retry-After": "2" });
    return forwardNode(req, res, ctx, node, await body.toForward());
  }
  const decodeURIComponentSafe = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  /** The Stripe customer id a webhook's (buffered) body names → "cus_…" | null (src/billing.js routes by it). */
  function stripeCustomer(buf) {
    let j = null; if (buf && buf.length) { try { j = safeJsonParse(buf.toString("utf8"), { maxDepth: 40 }); } catch (e) { j = null; } }
    const o = j && j.data && j.data.object && typeof j.data.object === "object" ? j.data.object : null; if (!o) return null;
    const c = o.object === "customer" ? o.id : (o.customer && typeof o.customer === "object" ? o.customer.id : o.customer);
    return typeof c === "string" && /^cus_[A-Za-z0-9]{6,120}$/.test(c) ? c : null;
  }
  /** The node of a hosted-account request (see route) → {ns, node} | {node} | {busy} | null. */
  async function accountTarget(req, p, buf) {
    let j = null; if (buf && buf.length) { try { j = safeJsonParse(buf.toString("utf8"), { maxDepth: 8 }); } catch (e) { j = null; } }
    const tries = [];
    const om = /^\/account\/api\/orgs\/([A-Za-z0-9_-]{22})(?:\/|$)/.exec(p); if (om) tries.push("tor_" + om[1]);
    if (j && typeof j.token === "string" && j.token.length >= 16 && j.token.length <= 200) tries.push(j.token);
    const ck = cookieValue(req, "__Host-trellis-acct") || cookieValue(req, "trellis-acct"); if (AU.SESSION_COOKIE_RE.test(ck)) tries.push(ck); // either name: this only picks the node, the node checks the session
    const bm = AU.SESSION_BEARER_RE.exec(String(req.headers.authorization || "")); if (bm) tries.push(bm[1]); // the app on another origin
    const uh = j && j.credential && j.credential.response && typeof j.credential.response.userHandle === "string" ? j.credential.response.userHandle : "";
    if (/^[A-Za-z0-9_-]{22}$/.test(uh)) tries.push("tpu_" + uh);
    const email = j && typeof j.email === "string" ? AU.parseEmail(j.email) : null; const ek = email ? AU.emailKey(email) : null;
    if (ek) tries.push(ek);
    for (const sct of tries) { const a = await resolveSecret(sct); if (a.busy) return a; if (!a.unknown) return a; }
    if (ek) { const node = anyNode(ek); return node ? { node } : null; }
    return null;
  }
  function limited(res, reason, lim, ctx) {
    counters.limited[reason] = (counters.limited[reason] || 0) + 1;
    return send(res, 429, { error: "too many failed attempts from this address; try again later", code: reason }, { "Retry-After": String(Math.max(1, Math.ceil(lim.retryAfterMs(ctx.ipk) / 1000))), "X-Request-Id": ctx.rid });
  }
  /** Forward to a node of the map through its ready member, with one replay after a 421 (see the header). */
  async function forwardNode(req, res, ctx, node, body) {
    const base = health.base(node);
    if (!base) { bump(counters.requests, node + ",5xx"); return send(res, 503, { error: "the node holding this library is not available; try again", code: "node_down" }, { "Retry-After": "5", "X-Request-Id": ctx.rid }); }
    ctx.replay = async (sameNode) => {
      if (!sameNode) await mapc.refresh(); else await health.check();
      const next = sameNode ? node : (ctx.ns ? await nodeOfNs(ctx.ns) : node);
      const b2 = health.base(next);
      if (!b2 || (sameNode && b2 === base)) return send(res, 503, { error: "try again", code: sameNode ? "node_down" : "moving" }, { "Retry-After": "1", "X-Request-Id": ctx.rid });
      return forward(req, res, ctx, next, b2, body);
    };
    return forward(req, res, ctx, node, base, body && body.length ? body : body);
  }
  /** Forward to the control node (admin). */
  function forwardTo(req, res, ctx, label, base, body) { ctx.replay = async () => send(res, 503, { error: "try again" }, { "Retry-After": "1" }); return forward(req, res, ctx, label, base, body); }

  /* ---------- pairing ---------- */
  /** The first pairing step: a node by the client address; remember id and code from the answer. */
  async function pairStart(req, res, ctx, body) {
    const node = anyNode("pair:" + ctx.ipk);
    const base = node && health.base(node);
    if (!base) return send(res, 503, { error: "no node is ready" }, { "Retry-After": "2" });
    if (!body) return send(res, 413, { error: "request body too large" });
    try {
      const headers = upstreamHeaders(req, ctx); headers["content-length"] = String(body.length);
      const r = await net.request(base + req.url, { method: req.method, headers, body, timeoutMs: cfg.upstreamTimeoutMs });
      bump(counters.requests, node + "," + Math.floor(r.status / 100) + "xx");
      if (r.status === 201 && r.json && typeof r.json.id === "string") { pairIds.set(r.json.id, node); if (/^\d{8}$/.test(String(r.json.code))) pairCodes.set(sha("code:" + r.json.code), { node, id: r.json.id }); }
      const h = downstreamHeaders(r.headers, ctx.rid); delete h["content-length"];
      const b = Buffer.from(r.text || ""); h["content-length"] = String(b.length);
      res.writeHead(r.status, h); res.end(b);
    } catch (e) { bump(counters.upstreamErrors, node); send(res, 502, { error: "the node did not answer" }, { "Retry-After": "2" }); }
  }
  /** Find an unknown pairing id on the nodes (after a proxy restart). */
  async function findPair(id) {
    for (const n of mapc.map.nodes()) {
      const base = health.base(n.id); if (!base) continue;
      try { const r = await net.request(base + "/_cluster/pair/has?id=" + encodeURIComponent(id), { token: cfg.nodeToken, timeoutMs: 3000 }); if (r.status === 200 && r.json && r.json.here) { pairIds.set(id, n.id); return n.id; } } catch (e) { /* next */ }
    }
    return null;
  }
  /** A claim on a library held by another node than the request: move the request there first (see the header). */
  async function pairHandOver(target, body) {
    if (!body || !target.node) return;
    let code = null; try { const j = safeJsonParse(body.toString("utf8"), { maxDepth: 4 }); code = String((j && j.code) || "").replace(/\D/g, ""); } catch (e) { code = null; }
    if (!code || code.length !== 8) return;
    const at = pairCodes.get(sha("code:" + code));
    if (!at || at.node === target.node) return;
    const from = health.base(at.node), to = health.base(target.node);
    if (!from || !to) return;
    try {
      const ex = await net.request(from + "/_cluster/pair/export", { token: cfg.nodeToken, body: { code }, timeoutMs: 5000 });
      if (ex.status !== 200 || !ex.json || !ex.json.record) return;
      const im = await net.request(to + "/_cluster/pair/import", { token: cfg.nodeToken, body: { record: ex.json.record }, timeoutMs: 5000 });
      if (im.status === 200) { pairIds.set(at.id, target.node); pairCodes.set(sha("code:" + code), { node: target.node, id: at.id }); log("info", "pairing request handed over", { from: at.node, to: target.node }); }
      else await net.request(from + "/_cluster/pair/import", { token: cfg.nodeToken, body: { record: ex.json.record }, timeoutMs: 5000 }).catch(() => {}); // put it back
    } catch (e) { log("warn", "pairing hand-over failed", { err: String(e.message) }); }
  }

  /* ---------- the server ---------- */
  const conns = new Set();
  const server = http.createServer((req, res) => {
    if (stopping) res.setHeader("Connection", "close");
    const t = { req, res }; inflight.add(t);
    res.on("close", () => inflight.delete(t));
    route(req, res).catch(e => { log("error", "proxy error", { path: String(req.url).split("?")[0], err: String(e && e.stack || e).slice(0, 1000) }); if (!res.headersSent) send(res, 502, { error: "proxy error" }); else res.destroy(); });
  });
  server.on("connection", s => { conns.add(s); s.on("close", () => conns.delete(s)); });
  server.headersTimeout = 30000;
  server.requestTimeout = 300000; // the whole request body (an upload); answers and event streams are not limited by it
  server.keepAliveTimeout = 65000;
  server.maxHeadersCount = 200;
  server.on("clientError", (err, socket) => { if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); else socket.destroy(); });

  return {
    server, index, mapc, health, bus: counters2,
    /** Load the map, start health checks and the index followers, listen. */
    async start() {
      await mapc.start();
      health.start(); await health.check().catch(() => {});
      index.sync();
      await new Promise((r, j) => { server.once("error", j); server.listen(cfg.port, cfg.host, () => { server.off("error", j); r(); }); });
      log("info", "routing proxy listening", { port: server.address().port, mapVersion: mapc.map.version, nodes: mapc.map.nodes().length });
    },
    /** Graceful stop (see the header) → resolves when every connection is gone or the grace period is over. */
    async stop(graceMs = cfg.graceMs) {
      if (stopping) return; stopping = true;
      server.close();
      for (const set of sse.values()) for (const res of [...set]) { try { res.write("\nretry: 2000\n\n"); res.end(); } catch (e) { /* already closed */ } }
      for (const t of inflight) if (t.res.trellisSse) { try { t.res.end(); } catch (e) { /* already closed */ } }
      for (const s of conns) if (!s._httpMessage) s.end(); // idle keep-alive connections
      const deadline = Date.now() + graceMs;
      while (inflight.size && Date.now() < deadline) await new Promise(r => setTimeout(r, 50));
      for (const s of conns) s.destroy();
      mapc.stop(); health.stop(); index.stop(); net.closeAgents();
      for (const h of busSubs.splice(0)) await h.close().catch(() => {});
    },
    /** The proxy's numbers for the metrics layer (see the header). */
    stats() {
      const ready = {}; for (const n of mapc.map.nodes()) ready[n.id] = health.ready(n.id) ? 1 : 0;
      const lag = {}; const t = Date.now(); for (const mv of mapc.map.moves()) { const k = mv.ns.slice(0, 8); lag[k] = Math.max(lag[k] || 0, mv.at ? Math.max(0, Math.round((t - Date.parse(mv.at)) / 1000)) : 0); }
      return {
        proxy_requests_total: nested(counters.requests), proxy_upstream_errors_total: Object.fromEntries(counters.upstreamErrors),
        proxy_lookup_misses_total: counters.misses, proxy_index_entries: index.size(), proxy_map_version: mapc.map.version,
        proxy_moves_in_progress: mapc.map.moves().length, proxy_move_lag_seconds: lag, proxy_sse_connections: sseCount,
        proxy_ratelimited_total: Object.assign({}, counters.limited), proxy_node_ready: ready,
      };
    },
  };
}

module.exports = { createProxy, proxyConfig, ttlCache };
