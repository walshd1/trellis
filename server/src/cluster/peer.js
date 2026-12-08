"use strict";
/**
 * Calls between the members of a cluster for the hosted service (package o-scale with p-accounts and p-edge; docs/saas.md
 * "Cluster", docs/OPERATIONS.md "Cluster" and "Abuse controls", docs/SECURITY-MODEL.md "Cluster"). Built by
 * src/cluster/node.js (cluster.peer); src/app.js hands it to the accounts code (accounts.attachPeer) and to the abuse controls
 * (abuse.attachPeer). Node built-ins only.
 *
 * Trust: every call carries the node token (Authorization: Bearer) and goes only to an address from the node map or to
 * TRELLIS_NODE_CONTROL_URL; the receiving side checks the token as for any /_cluster/ or /cluster/ call (src/cluster/net.js
 * nodeTokenOk, plainHttpOk). No route an outsider can reach is added: the routing proxy never forwards /_cluster/ or /cluster/.
 *
 * - Peer calls: POST <node>/_cluster/peer/<name> with a JSON body → {status, json}. Handlers are registered with on(name,
 *   fn(body) → result) by the modules that answer them (src/accounts.js: saas-session, saas-stepup, saas-account,
 *   saas-org, saas-challenge); a handler's HttpError answers with its status and code. call(node, name, body) tries the
 *   node's address, then its standby when the first can't be reached.
 * - locate(secret) → the node whose secret index holds sha256(secret): this node first, then GET /_cluster/lookup on every
 *   other node of the map (the answer is cached for a minute, "nowhere" for five seconds). nodeOf(ns) → the node the map
 *   lists for a namespace, else the one whose lookup says it holds it.
 * - Shared counters on the control node: POST /cluster/counters {ops: [{op: "hit" | "count", key, windowMs}]} → {results:
 *   [{n, retryAfterMs}]} (fixed windows, as security.createLimiter; kept in the leader's memory). limiter(name, local)
 *   wraps a local createLimiter: its methods return promises and count cluster-wide; keys travel as "<name>:<sha256 prefix>"
 *   so no address or e-mail reaches the control node in clear. Fail safe: when the control node does not answer within
 *   2 s (none configured, no leader, down) the local limiter decides, so limits stay enforced per node as before; every
 *   hit is also counted locally so that fallback starts warm. A limiter with max 0 (off) never calls the control node.
 * - control(path, body) → {status, json}: one call to the control node (the abuse controls use POST /cluster/abuse).
 * - Circuit breaker on control(): a call that fails (unreachable, time-out, or a 5xx answer such as 503 not_leader) opens
 *   it for TRELLIS_CLUSTER_CONTROL_BREAKER_MS (default 5000; 0 = off). While open every control() call fails at once
 *   (code control_open), so callers take their local fallback without waiting for the 2 s time-out (a sign-in asks the
 *   control node up to three times). After the window one call goes through as a probe (half-open; the others still fail
 *   fast): success closes the breaker, failure opens it for another window. breaker() → {state, opens, skipped}.
 *
 * API: createPeer({config, store, mapc, logger}) → {me, on(name, fn), handle(name, body), call(node, name, body, opts),
 * locate(secret), nodeOf(ns), control(path, body, opts), limiter(name, local), warnControl(what, err), breaker()}. Tests:
 * test/p-accounts-cluster.test.js, test/o-cluster-unit.test.js, test/o-cluster-breaker.test.js.
 */
const crypto = require("node:crypto");
const net = require("./net");

const NS_RE = /^[a-f0-9]{64}$/;
const NAME_RE = /^[a-z][a-z0-9-]{0,40}$/;
const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");

/** An error a peer call throws when the other member can't be asked (status 503 for the client, code node_down). */
function peerError(message) { return Object.assign(new Error(message), { status: 503, expose: true, extra: { code: "node_down" } }); }

function createPeer({ config, store, mapc, logger = null, now = () => Date.now() }) {
  const C = config.cluster; const me = C.nodeId; const token = C.nodeToken;
  const log = (lvl, msg, f) => { try { if (logger) logger[lvl](msg, f || {}); } catch (e) { /* never */ } };
  const handlers = new Map();
  const where = new Map(); // sha256(secret) → {node, until}
  let warned = 0;
  /** Log a control-node failure at most once a minute (the fallback is per node, which operators should know); the abuse
   * controls use it too (src/edge-abuse.js). */
  function warnControl(what, e) { const t = Date.now(); if (t - warned > 60000) { warned = t; log("warn", "control node not reachable for " + what + "; counting on this node only", { err: String(e && e.message).slice(0, 200) }); } }

  const nodes = () => (mapc && mapc.ready() ? mapc.map.nodes() : []);
  /** net.request(base + p, opts) on node n's address, then its standby when the first is unreachable → the answer; throws
   * the last error when neither answers. */
  async function requestNode(n, p, opts) {
    let last = null;
    for (const base of [n.url, n.standby].filter(Boolean)) {
      try { return await net.request(base + p, opts); } catch (e) { last = e; }
    }
    throw last || new Error("node " + n.id + " has no address");
  }
  /**
   * Call handler `name` on node `node` (an id of the map): POST /_cluster/peer/<name> with the node token → {status, json}.
   * Tries the node's address, then its standby when the first is unreachable; throws a 503 error (code node_down) when
   * neither answers or the node is not in the map.
   */
  async function call(node, name, body, { timeoutMs = 5000 } = {}) {
    const n = mapc && mapc.map.node(node);
    if (!n) throw peerError("node " + String(node).slice(0, 32) + " is not in the node map");
    try { return await requestNode(n, "/_cluster/peer/" + name, { token, body: body || {}, timeoutMs }); }
    catch (e) { throw peerError("node " + node + " did not answer (" + String(e && e.code || "unreachable") + ")"); }
  }
  /**
   * The node whose secret index holds sha256(secret) → node id | null: this node's own index first, then every other node
   * of the map is asked (GET /_cluster/lookup, with the node token). Answers are cached for 60 s, misses for 5 s.
   */
  async function locate(secret) {
    const h = sha(secret); const t = Date.now();
    const c = where.get(h); if (c && c.until > t) return c.node;
    let node = null;
    const local = await store.lookupSecret(secret).catch(() => null);
    if (local) node = me;
    else {
      const answers = await Promise.all(nodes().filter(n => n.id !== me).map(async n => {
        const r = await requestNode(n, "/_cluster/lookup?h=" + h, { token, timeoutMs: 3000 }).catch(() => null);
        return r && r.status === 200 && r.json && r.json.kind === "secret" && r.json.here ? n.id : null;
      }));
      node = answers.find(Boolean) || null;
    }
    if (where.size > 20000) where.clear();
    where.set(h, { node, until: t + (node ? 60000 : 5000) });
    return node;
  }
  /** The node holding namespace ns → node id | null: the map's entry, else the node whose lookup says it holds ns here. */
  async function nodeOf(ns) {
    if (!NS_RE.test(String(ns))) return null;
    const listed = mapc && mapc.ready() ? mapc.map.lookup(ns) : null;
    if (listed) return listed;
    for (const n of nodes()) {
      const r = await requestNode(n, "/_cluster/lookup?h=" + ns, { token, timeoutMs: 3000 }).catch(() => null); // its standby when it is down
      if (r && r.status === 200 && r.json && r.json.kind === "library" && r.json.here) return n.id;
    }
    return null;
  }
  // the circuit breaker on control() (see the header): closed → open (after a failure) → half-open (one probe) → closed
  const brk = { state: "closed", until: 0, probing: false, opens: 0, skipped: 0 };
  const breakMs = C.controlBreakerMs === undefined ? 5000 : C.controlBreakerMs;
  /** Open the breaker for one window (a failed call or a failed probe). */
  function tripBreaker() { if (!(breakMs > 0)) return; if (brk.state !== "open") brk.opens++; brk.state = "open"; brk.until = now() + breakMs; }
  /**
   * One call to the control node (TRELLIS_NODE_CONTROL_URL, with the node token) → {status, json}; throws when unreachable,
   * and at once (code control_open) while the breaker is open or another call is its half-open probe.
   */
  async function control(p, body, { timeoutMs = 2000 } = {}) {
    if (!C.controlUrl) throw peerError("no control node configured");
    if (brk.state === "open" && now() >= brk.until) brk.state = "half-open";
    if (brk.state === "open" || (brk.state === "half-open" && brk.probing)) {
      brk.skipped++;
      throw Object.assign(peerError("the control node failed recently; deciding on this node (circuit open)"), { code: "control_open" });
    }
    const probe = brk.state === "half-open"; if (probe) brk.probing = true;
    try {
      const r = await net.request(C.controlUrl + p, { token, body, timeoutMs });
      if (r.status >= 500) tripBreaker(); else if (brk.state !== "closed") { brk.state = "closed"; log("info", "control node reachable again"); }
      return r;
    } catch (e) { tripBreaker(); throw e; }
    finally { if (probe) brk.probing = false; }
  }

  /**
   * A limiter counted on the control node (see the header) around `local` (a security.createLimiter): count, hit, over,
   * exceeded and reset return promises; retryAfterMs(key) answers at once from the last answer for that key. Never rejects.
   */
  function limiter(name, local) {
    if (!NAME_RE.test(name)) throw new Error("bad limiter name");
    const windowMs = local.windowMs, max = local.max;
    const keyOf = k => name + ":" + sha(name + "|" + k).slice(0, 40);
    const retry = new Map(); // key → {ms, at}
    const note = (k, ms) => { retry.set(k, { ms: Math.max(0, Number(ms) || 0), at: Date.now() }); if (retry.size > 20000) retry.delete(retry.keys().next().value); };
    async function op(o, k) {
      if (o === "hit") local.hit(k);
      if (!(max > 0)) return local.count(k);
      try {
        const r = await control("/cluster/counters", { ops: [{ op: o, key: keyOf(k), windowMs }] });
        const x = r.status === 200 && r.json && Array.isArray(r.json.results) ? r.json.results[0] : null;
        if (!x || !Number.isSafeInteger(x.n)) throw new Error("the control node answered " + r.status);
        note(k, x.retryAfterMs);
        return x.n;
      } catch (e) {
        warnControl("the " + name + " limit", e);
        note(k, local.retryAfterMs(k));
        return local.count(k);
      }
    }
    return {
      name, max, windowMs, maxKeys: local.maxKeys,
      count: k => op("count", k),
      hit: k => op("hit", k),
      over: async k => max > 0 && (await op("count", k)) >= max,
      exceeded: async k => max > 0 && (await op("hit", k)) > max,
      reset: async k => { local.reset(k); retry.delete(k); if (max > 0) await control("/cluster/counters", { ops: [{ op: "reset", key: keyOf(k), windowMs }] }).catch(() => null); },
      retryAfterMs: k => { const r = retry.get(k); return r ? Math.max(0, r.ms - (Date.now() - r.at)) : local.retryAfterMs(k); },
    };
  }

  return {
    me, call, locate, nodeOf, control, limiter, warnControl,
    /** The control-node breaker's state for tests and the logs: {state, opens, skipped}. */
    breaker: () => ({ state: brk.state === "open" && now() >= brk.until ? "half-open" : brk.state, opens: brk.opens, skipped: brk.skipped }),
    /** Register the handler of POST /_cluster/peer/<name>: fn(body) → a JSON-able result (an HttpError answers its status). */
    on(name, fn) { if (!NAME_RE.test(name) || typeof fn !== "function") throw new Error("bad peer handler"); handlers.set(name, fn); },
    /** Answer a peer call (src/cluster/node.js internal API) → the handler's result; a 404 error when nobody registered it. */
    async handle(name, body) {
      const fn = handlers.get(name);
      if (!fn) throw Object.assign(new Error("no such peer call"), { status: 404, extra: { code: "no_handler" } });
      return fn(body && typeof body === "object" && !Array.isArray(body) ? body : {});
    },
  };
}

module.exports = { createPeer };
