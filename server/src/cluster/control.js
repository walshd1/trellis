"use strict";
/**
 * The control node (package o-scale; docs/SCALING-PLAN.md §2–3; docs/OPERATIONS.md "Cluster" and its runbooks;
 * docs/SECURITY-MODEL.md "Cluster"). `trellis-sync-server control` (port 8788), or inside a routing proxy with
 * TRELLIS_PROXY_WITH_CONTROL=1. Node built-ins only.
 *
 * What it owns:
 * - the node map (src/cluster/map.js): DATA_DIR/map.json (a snapshot) + DATA_DIR/map.log (one operation per line, appended
 *   and fsynced before the change is visible; folded into the snapshot every 5000 lines). GET /cluster/map answers the
 *   whole map, GET /cluster/map?since=<v>&wait=<s> the operations after v (a long poll of up to 25 s; the whole map when
 *   they are too old). Every change except automatic placements goes to the audit log with its actor; placements are kept in
 *   the map's own history (GET /cluster/history).
 * - placements: POST /cluster/place {ns, node?, candidates?} places an unplaced namespace (idempotent: a placed one keeps
 *   its node). A node reports the namespaces it holds or creates (node set); a proxy asks for a library a node said it is
 *   configured with (candidates: the ring's home when it is one of them, else the first).
 * - moves (DATA_DIR/moves.json, the queue and the last 200 finished): one at a time, TRELLIS_CONTROL_MOVE_GAP_MS apart,
 *   following the protocol in src/cluster/node.js: preflight (both nodes ready, shared key files identical, the library's
 *   spaces travel with it, a space never moves without its creator), move.start, copy, freeze, final copy, check, map flip
 *   (persisted before anyone is told), activate, release. Any failure before the flip aborts on both nodes and ends the
 *   move in the map; after the flip it is only retried forward (the source follows the map on its own). A control node that
 *   takes over finds unfinished moves in moves.json and finishes them forward (flipped) or aborts and re-queues them.
 * - drain (state draining, then every library moved to the least loaded active node), rebalance (--max-moves N, at most one
 *   run per TRELLIS_CONTROL_REBALANCE_MIN_MS: moves from the most to the least loaded node while it narrows the gap; load =
 *   sum of library weights / node weight), node add / set / remove, library weights, `cluster init`.
 * - administrators: the admin page, accounts, sessions, single sign-on and the control node's own audit log, by an embedded
 *   sync app on DATA_DIR that holds no library (src/admin.js unchanged; bootstrap with `trellis-sync-server admin create`
 *   on the control data directory). /admin/api/libraries|devices|spaces|accounts and /admin/api/billing/subscriptions are
 *   answered across the nodes: lists are merged from every ready node (each row names its node), a library's own routes
 *   are forwarded to its node with the node token and X-Trellis-Admin-Actor (the node audits them under that
 *   administrator), and an account's or organisation's routes (/admin/api/accounts/:id/…, /admin/api/billing/{accounts|
 *   orgs}/:id/plan) go to the node that does not answer 404. /admin/api/features takes the hosted-account and billing
 *   switches from the nodes. /admin/api/cluster/… (status, history, moves, drain, rebalance, nodes, a node's audit log)
 *   need a full admin session (and CSRF on writes).
 * - the hosted service's shared state (src/cluster/peer.js; docs/saas.md "Cluster"): POST /cluster/counters (fixed-window
 *   counts the nodes share for the account limits, in the leader's memory) and POST /cluster/abuse (the embedded app's
 *   abuse controls decide for every node; 404 abuse_off unless TRELLIS_SYNC_ABUSE=1 here too). Both survive a leader
 *   change: the leader writes DATA_DIR/_shared-limits.json every TRELLIS_CONTROL_LIMITS_SNAPSHOT_MS (default 5000; 0 =
 *   off) and when it stops ({v, at, counters: [[key|window, start, n]…] live windows only, at most 100000, the newest;
 *   abuse: the embedded app's exportState(), src/edge-abuse.js}); a follower with a Lease receives it with the mirror and
 *   keeps its own copy; a new leader loads it before it answers, so the counts carry over (at most one snapshot interval
 *   of hits is lost). Bans have their own file already.
 *
 * Leadership: a lock (src/cluster/lock.js: file, or a Kubernetes Lease) renewed every ttl/3. Only the holder answers
 * /cluster/* and /admin (others: 503 not_leader, /ready 503), so proxies and nodes reach the leader through a Service
 * or a URL list. With the file lock the replicas share one data directory (the new leader reloads it); with a Lease each
 * has its own, and a follower mirrors the leader every few seconds (GET /cluster/mirror: map, moves, admin accounts and
 * sessions), so a take-over starts from current state; its own audit log stays its own. A leader that cannot renew before
 * the lock expires steps down and stops its moves.
 *
 * Trust: /cluster/* needs the node token (Authorization: Bearer; over TLS or from a private address unless
 * TRELLIS_CLUSTER_ALLOW_HTTP=1). Requests a proxy forwards (/admin) carry X-Trellis-Node-Token; only then are its
 * X-Trellis-Client-IP and X-Forwarded-* believed. Wrong tokens are counted per address (20 per 15 minutes, then 429).
 *
 * Shutdown (SIGTERM): stop accepting, let the move in flight finish within TRELLIS_SHUTDOWN_GRACE_MS (else abort it when not
 * flipped yet), end long polls, release the lock, exit 0.
 *
 * API: controlConfig(env) → cfg; createControl({cfg, logger, app}) → {server, start(), stop(), stats(), isLeader(), map(),
 * handle(req, res)}. stats(): {control_is_leader, control_lease_renew_failures_total, control_nodes: {state: n},
 * control_admin_sessions}. Tests: test/cluster-control.test.js, test/cluster.test.js, test/cluster-breaker.test.js (the
 * shared limits across a leader change).
 */
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const nodeNet = require("node:net");
const { createMap, validateMap, NODE_RE, NS_RE, cleanUrl } = require("./map");
const net = require("./net");
const { createHealth } = require("./health");
const { createFileLock, createLeaseLock } = require("./lock");
const { safeJsonParse, createLimiter, ipKey } = require("../security");
const { writeDurable, readState, writeState } = require("../durable-file");
const { wireCtx } = require("../edge-abuse");
const { optionalLog } = require("../log");

const MOVE_KEEP = 200;
const LIMITS_FILE = "_shared-limits.json", LIMITS_MAX = 100000;
const SNAPSHOT_EVERY = 5000;

/** The control node's settings from the environment (throws on a fatal misconfiguration). */
function controlConfig(env = process.env) {
  const token = String(env.TRELLIS_PROXY_NODE_TOKEN || "");
  if (token.length < 32 || token.length > 512 || /\s/.test(token)) throw new Error("TRELLIS_PROXY_NODE_TOKEN must be 32 to 512 characters without spaces");
  const n = (v, d, min = 0) => { const x = Number(v); return v !== undefined && v !== "" && Number.isFinite(x) && x >= min ? Math.floor(x) : d; };
  const port = n(env.TRELLIS_CONTROL_PORT, 8788);
  const lock = env.TRELLIS_CONTROL_LOCK || "file";
  if (!["file", "k8s-lease"].includes(lock)) throw new Error("TRELLIS_CONTROL_LOCK must be file or k8s-lease");
  const id = String(env.TRELLIS_CONTROL_ID || env.HOSTNAME || require("node:os").hostname() || "control").replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 63) || "control";
  return {
    dataDir: path.resolve(env.TRELLIS_CONTROL_DATA_DIR || "./control-data"),
    port, host: env.TRELLIS_CONTROL_HOST || "0.0.0.0",
    nodeToken: token, lock, leaseName: env.TRELLIS_CONTROL_LEASE_NAME || "trellis-control",
    id: id + "-" + crypto.randomBytes(3).toString("hex"),
    advertiseUrl: cleanUrl(env.TRELLIS_CONTROL_ADVERTISE_URL || `http://127.0.0.1:${port}`, "TRELLIS_CONTROL_ADVERTISE_URL"),
    ttlMs: n(env.TRELLIS_CONTROL_LOCK_TTL_MS, 15000, 1000),
    moveGapMs: n(env.TRELLIS_CONTROL_MOVE_GAP_MS, 2000),
    copyTimeoutMs: n(env.TRELLIS_CONTROL_COPY_TIMEOUT_MS, 3600e3, 1000),
    rebalanceMinMs: n(env.TRELLIS_CONTROL_REBALANCE_MIN_MS, 60000),
    healthMs: n(env.TRELLIS_CONTROL_HEALTH_MS, 2000, 100),
    graceMs: n(env.TRELLIS_SHUTDOWN_GRACE_MS, 20000),
    allowHttp: env.TRELLIS_CLUSTER_ALLOW_HTTP === "1",
    limitsSnapshotMs: n(env.TRELLIS_CONTROL_LIMITS_SNAPSHOT_MS, 5000),
  };
}

/** The persisted map (see the header): load, commit(op), replace(snapshot), waiters for long polls. */
function createMapStore(dir, logger) {
  const snapF = path.join(dir, "map.json"), logF = path.join(dir, "map.log");
  let map, lines = 0;
  const waiters = new Set();
  /** Read the snapshot and replay the log after it (a torn last line is ignored). */
  function load() {
    let snap = null;
    try { snap = validateMap(safeJsonParse(fs.readFileSync(snapF, "utf8"), { maxBytes: 1 << 30, maxNodes: 1e8 })); } catch (e) { if (e.code !== "ENOENT") throw new Error("map.json is not a valid node map: " + e.message); }
    map = createMap(snap); lines = 0;
    let text = ""; try { text = fs.readFileSync(logF, "utf8"); } catch (e) { text = ""; }
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      let op; try { op = safeJsonParse(line, { maxDepth: 8 }); } catch (e) { if (logger) logger.warn("map.log: unreadable line skipped (a torn write)"); continue; }
      lines++;
      if (!Number.isSafeInteger(op.version) || op.version <= map.version) continue;
      if (op.version !== map.version + 1) throw new Error("map.log has a gap at version " + map.version);
      map.apply(op, op.at);
    }
  }
  /** Fold the log into a new snapshot. */
  function compact() { writeDurable(snapF, JSON.stringify(map.toJSON())); writeDurable(logF, ""); lines = 0; }
  const wake = () => { for (const w of [...waiters]) w(); };
  load();
  return {
    get map() { return map; },
    /** Apply and persist one operation (fsynced before it is visible to long polls) → the op with its version, or null. */
    commit(op) {
      const out = map.apply(op); if (!out) return null;
      const fd = fs.openSync(logF, "a", 0o600);
      try { fs.writeSync(fd, JSON.stringify(out) + "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      if (++lines >= SNAPSHOT_EVERY) compact();
      wake(); return out;
    },
    /** Take a whole map (a follower mirroring the leader). */
    replace(snapshot) { map = createMap(validateMap(snapshot)); compact(); wake(); },
    reload() { load(); wake(); },
    compact,
    /** Wait until the version passes v, at most ms. */
    wait(v, ms) { if (map.version > v) return Promise.resolve(); return new Promise(r => { const done = () => { clearTimeout(t); waiters.delete(done); r(); }; const t = setTimeout(done, ms); waiters.add(done); }); },
    wakeAll: wake,
  };
}

/**
 * After a move's flip: activate on the destination, then release on the source, each retried 5 times (the source also
 * follows the map). Each step keeps its own error, so a release that succeeds never hides a failed activate: a failed
 * activate (or a failed release) throws. deps: {nodeCall(id, path, body), sleep(ms)}.
 */
async function forwardMove({ nodeCall, sleep }, mv, group, version) {
  let activateErr = null, releaseErr = null;
  for (let i = 0; i < 5; i++) {
    try { await nodeCall(mv.to, "/_cluster/move/activate", { move: mv.id, ns: group, version }); activateErr = null; break; } catch (e) { activateErr = e; await sleep(300); }
  }
  for (let i = 0; i < 5; i++) {
    try { await nodeCall(mv.from, "/_cluster/move/release", { move: mv.id, ns: group, to: mv.to }); releaseErr = null; break; }
    catch (e) { releaseErr = e; if (e.status === 409) { releaseErr = null; break; } await sleep(300); } // 409 not_frozen: the source already followed the map
  }
  if (activateErr) throw activateErr;
  if (releaseErr) throw releaseErr;
}

function createControl({ cfg, logger = null, app = null, bus = null }) {
  const log = optionalLog(logger);
  fs.mkdirSync(cfg.dataDir, { recursive: true, mode: 0o700 });
  const store = createMapStore(cfg.dataDir, logger);
  // only the leader writes the audit log (with the file lock the replicas share one folder, and one chain)
  const audit = (event, fields) => { try { if (app && app.audit && st.leader) app.audit(event, fields); } catch (e) { log("warn", "audit write failed", { err: String(e.message) }); } };
  const lock = cfg.lock === "k8s-lease"
    ? createLeaseLock({ name: cfg.leaseName, id: cfg.id, url: cfg.advertiseUrl, ttlMs: cfg.ttlMs })
    : createFileLock({ file: path.join(cfg.dataDir, "_control.lock"), id: cfg.id, url: cfg.advertiseUrl, ttlMs: cfg.ttlMs });
  const health = createHealth({ nodes: () => store.map.nodes(), intervalMs: cfg.healthMs, logger });
  const tokenFails = createLimiter(15 * 60 * 1000, 20);
  const st = { leader: false, renewFailures: 0, lastRenew: 0, stopping: false, adminSessions: 0, adminAt: 0 };
  const movesF = path.join(cfg.dataDir, "moves.json");
  let moves = { v: 1, queue: [], done: [] };
  // none yet when missing; a damaged file stops the control node (src/durable-file.js) instead of reading as "no moves",
  // which would leave a move the map still lists without an end
  const loadMoves = () => { const j = readState(movesF, { missing: null, parse: safeJsonParse, valid: x => !!x && typeof x === "object" && Array.isArray(x.queue) }); if (j) moves = { v: 1, queue: j.queue, done: Array.isArray(j.done) ? j.done : [] }; };
  const saveMoves = () => writeState(movesF, JSON.stringify(moves));
  loadMoves();
  let lastRebalance = 0;

  /* ---------- map changes ---------- */
  /** Commit one map operation and audit it (automatic placements only in the map history). */
  function commit(op, actor) {
    let out;
    try { out = store.commit(op); }
    catch (e) { if (e.code === "EIO" || e.code === "ENOSPC" || e.syscall) throw e; throw Object.assign(new Error(e.message), { status: 409, code: "map_refused", expose: true }); }
    // the message bus (src/bus/index.js): proxies and nodes ask for the new map at once; map.log (fsynced above) and the
    // long poll stay the source of truth, so a lost or late broadcast only costs the usual long-poll delay
    if (out && bus) bus.emit("trellis.cluster.map-changed", { version: out.version, op: String(op.op || "").slice(0, 40) });
    if (out && op.op !== "ns.place") audit("cluster.map",{ op: op.op, version: out.version, node: op.node || op.to || undefined, from: op.from || undefined, ns: op.ns ? op.ns.slice(0, 12) : undefined, set: op.set ? Object.keys(op.set).join(",") : undefined, actor: actor || "control" });
    return out;
  }
  const map = () => store.map;
  /** Load per node: sum of its libraries' weights / the node's weight (an active node with weight 0 counts as full). */
  function loads() {
    const out = new Map();
    for (const n of map().nodes()) out.set(n.id, { node: n, sum: 0, count: 0 });
    for (const [ns, id] of map().entries()) { const o = out.get(id); if (o) { o.sum += map().weight(ns); o.count++; } }
    for (const o of out.values()) o.load = o.node.weight > 0 ? o.sum / o.node.weight : Infinity;
    return out;
  }

  /* ---------- node calls ---------- */
  /** Call a node's internal API through its ready member; non-2xx throws with the node's error. */
  async function nodeCall(id, p, body, timeoutMs = 30000) {
    const base = health.base(id);
    if (!base) throw new Error("node " + id + " is not ready");
    const r = await net.request(base + p, { token: cfg.nodeToken, body, method: body === undefined ? "GET" : "POST", timeoutMs });
    if (r.status < 200 || r.status > 299) throw Object.assign(new Error(`node ${id} ${p.split("?")[0]}: ${r.status} ${(r.json && (r.json.code || r.json.error)) || ""}`.trim()), { status: r.status });
    return r.json || {};
  }

  /* ---------- moves ---------- */
  const newMoveId = () => "mv_" + crypto.randomBytes(9).toString("base64url");
  /** Queue a move of ns to node `to` → the queued move (refused when already queued, unplaced or a no-op). */
  function enqueue(ns, to, reason, actor) {
    const from = map().lookup(ns);
    if (!from) throw Object.assign(new Error("this namespace is not placed"), { status: 404, code: "unplaced" });
    if (!map().node(to)) throw Object.assign(new Error("no node " + to), { status: 404, code: "no_node" });
    if (from === to) return null;
    if (moves.queue.some(m => m.ns === ns || (m.group || []).includes(ns))) return null;
    const mv = { id: newMoveId(), ns, to, from, reason, actor: actor || "control", phase: "queued", attempts: 0, createdAt: new Date().toISOString() };
    moves.queue.push(mv); saveMoves();
    setImmediate(work);
    return mv;
  }
  /** Record the end of a move (done / failed). */
  function finish(mv, phase, error = null) {
    mv.phase = phase; mv.error = error; mv.endedAt = new Date().toISOString();
    moves.queue = moves.queue.filter(m => m !== mv);
    moves.done.unshift(mv); if (moves.done.length > MOVE_KEEP) moves.done.length = MOVE_KEEP;
    saveMoves();
    audit("cluster.move", { move: mv.id, result: phase === "done" ? "ok" : "fail", from: mv.from, node: mv.to, ns: mv.ns.slice(0, 12), namespaces: (mv.group || [mv.ns]).length, reason: mv.reason, error: error || undefined, actor: mv.actor });
    log(phase === "done" ? "info" : "warn", "move " + phase, { move: mv.id, ns: mv.ns.slice(0, 8), from: mv.from, to: mv.to, error });
  }
  const sleep = ms => new Promise(r => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });
  const leading = () => { if (!st.leader) throw new Error("this control node lost the leadership"); };
  /** Run one move (the protocol in src/cluster/node.js; see the header). */
  async function runMove(mv) {
    mv.attempts++; mv.startedAt = new Date().toISOString(); mv.phase = "preflight"; mv.from = map().lookup(mv.ns); saveMoves();
    if (!mv.from) return finish(mv, "failed", "the namespace is no longer placed");
    if (mv.from === mv.to) return finish(mv, "done", null);
    let flipped = false, started = false;
    const group = [mv.ns];
    try {
      await health.check();
      if (!health.ready(mv.from)) throw new Error("source node " + mv.from + " is not ready");
      if (!health.ready(mv.to)) throw new Error("destination node " + mv.to + " is not ready");
      const [ka, kb] = await Promise.all([nodeCall(mv.from, "/_cluster/keys"), nodeCall(mv.to, "/_cluster/keys")]);
      for (const f of Object.keys(ka.keys || {})) if (ka.keys[f] && kb.keys[f] !== ka.keys[f]) throw new Error(`the shared key file ${f} differs between ${mv.from} and ${mv.to}: copy it first (docs/OPERATIONS.md "Add a node")`);
      const comp = await nodeCall(mv.from, "/_cluster/companions?ns=" + mv.ns);
      if (comp.spaceOf && map().lookup(comp.spaceOf) === mv.from) throw new Error("a shared space moves with the library that created it; move that library");
      for (const s of comp.spaces || []) if (map().lookup(s) === mv.from || !map().lookup(s)) group.push(s);
      for (const ns of group) if (map().moving(ns)) throw new Error("a namespace of this group is moving already");
      mv.group = group; leading();
      for (const ns of group) commit({ op: "move.start", ns, id: mv.id, from: mv.from, to: mv.to }, mv.actor);
      started = true;
      // 1. copy
      mv.phase = "copy"; saveMoves();
      const srcBase = health.base(mv.from);
      await nodeCall(mv.to, "/_cluster/move/in", { move: mv.id, ns: group, from: srcBase });
      const t0 = Date.now();
      for (;;) {
        leading();
        const s = await nodeCall(mv.to, "/_cluster/move/status?move=" + mv.id);
        if (s.error) throw new Error("copy failed: " + s.error);
        mv.lag = s.lag; mv.files = s.files; mv.bytes = s.bytes;
        if (s.copied && s.lag <= 20) break;
        if (Date.now() - t0 > cfg.copyTimeoutMs) throw new Error("the copy did not catch up in time");
        await sleep(200);
      }
      // 2. pause, final copy, check
      mv.phase = "final"; saveMoves(); leading();
      for (const ns of group) commit({ op: "move.phase", ns, phase: "final" }, mv.actor);
      const fr = await nodeCall(mv.from, "/_cluster/move/freeze", { move: mv.id, ns: group }, 30000);
      const fin = await nodeCall(mv.to, "/_cluster/move/final", { move: mv.id, ns: group, seq: fr.seq, instance: fr.instance, exports: fr.exports }, 120000);
      await nodeCall(mv.from, "/_cluster/move/check", { move: mv.id, ns: group, seq: fr.seq, instance: fr.instance, digest: fr.digest }, 30000);
      leading();
      // 3. flip (persisted before anyone is told)
      let version = 0;
      for (const ns of group) { const o = commit({ op: "ns.set", ns, node: mv.to }, mv.actor); if (o) version = o.version; }
      flipped = true; mv.phase = "flipped"; mv.files = fin.files; mv.bytes = fin.bytes; saveMoves();
      for (const ns of group) commit({ op: "move.end", ns }, mv.actor);
      version = map().version;
      await forward(mv, group, version);
      finish(mv, "done", null);
    } catch (e) {
      const msg = String(e.message).slice(0, 300);
      if (flipped) { await forward(mv, group, map().version).catch(() => {}); return finish(mv, "done", "after the flip: " + msg); }
      if (!st.leader) { mv.phase = "interrupted"; saveMoves(); return; }
      await abortOnNodes(mv, group);
      if (started) for (const ns of group) commit({ op: "move.end", ns }, mv.actor);
      finish(mv, "failed", msg);
    }
  }
  /** After the flip: activate on the destination, release on the source (forwardMove above). */
  function forward(mv, group, version) { return forwardMove({ nodeCall, sleep }, mv, group, version); }
  async function abortOnNodes(mv, group) {
    for (const id of [mv.to, mv.from]) { try { await nodeCall(id, "/_cluster/move/abort", { move: mv.id, ns: group }); } catch (e) { log("warn", "move abort call failed", { move: mv.id, node: id, err: String(e.message) }); } }
  }
  /** A move found unfinished when this node takes the lead: forward when flipped, else abort and queue it again. */
  async function recover(mv) {
    const group = mv.group || [mv.ns];
    if (mv.phase === "queued") return;
    if (map().lookup(mv.ns) === mv.to && mv.from !== mv.to) {
      for (const ns of group) commit({ op: "move.end", ns }, "control");
      await forward(mv, group, map().version).catch(e => log("warn", "move forward after take-over failed", { err: String(e.message) }));
      return finish(mv, "done", "finished by a new control leader");
    }
    await health.check();
    await abortOnNodes(mv, group);
    for (const ns of group) commit({ op: "move.end", ns }, "control");
    if (mv.attempts >= 3) return finish(mv, "failed", "interrupted three times");
    mv.phase = "queued"; mv.error = "interrupted (control restart)"; saveMoves();
  }
  let working = false, current = null;
  /** The move worker: one move at a time while leading. */
  async function work() {
    if (working || !st.leader || st.stopping) return;
    working = true;
    try {
      while (st.leader && !st.stopping) {
        const mv = moves.queue.find(m => m.phase === "queued");
        if (!mv) break;
        current = runMove(mv); await current; current = null;
        if (moves.queue.some(m => m.phase === "queued")) await sleep(cfg.moveGapMs);
      }
    } catch (e) { log("error", "move worker", { err: String(e && e.stack || e) }); }
    finally { working = false; current = null; }
  }

  /* ---------- drain, rebalance, init ---------- */
  /** Place every namespace folder node id holds that the map doesn't know yet (a library created moments ago whose
   *  placement report is still in flight) → how many were placed. Throws when the node can't be asked. */
  async function placeHeld(id) {
    let after = "", n = 0;
    for (;;) {
      const r = await nodeCall(id, "/_cluster/libraries?limit=5000&after=" + after);
      for (const x of r.libraries || []) { if (NS_RE.test(x.ns) && store.commit({ op: "ns.place", ns: x.ns, node: id })) n++; after = x.ns; }
      if (!r.more) break;
    }
    return n;
  }
  async function drain(node, actor) {
    const n = map().node(node); if (!n) throw Object.assign(new Error("no node " + node), { status: 404 });
    try { const k = await placeHeld(node); if (k) audit("cluster.place", { node, libraries: k, reason: "drain", actor }); } catch (e) { /* unreachable: drain what the map knows */ }
    if (n.state !== "draining") commit({ op: "node.set", node, set: { state: "draining" } }, actor);
    const queued = [];
    const targets = new Map(); // spread by a running estimate of load
    const L = loads();
    const cand = [...L.values()].filter(o => o.node.id !== node && o.node.state === "active" && !o.node.dedicated && o.node.weight > 0);
    if (!cand.length) throw Object.assign(new Error("no active node to move the libraries to"), { status: 409 });
    for (const [ns, id] of map().entries()) {
      if (id !== node) continue;
      cand.sort((a, b) => a.load - b.load);
      const to = cand[0]; to.sum += map().weight(ns); to.load = to.sum / to.node.weight;
      const mv = enqueue(ns, to.node.id, "drain", actor); if (mv) { queued.push(mv.id); targets.set(to.node.id, (targets.get(to.node.id) || 0) + 1); }
    }
    audit("cluster.drain", { node, queued: queued.length, actor });
    return { node, queued: queued.length, targets: Object.fromEntries(targets) };
  }
  function rebalance(maxMoves, actor) {
    const t = Date.now();
    if (t - lastRebalance < cfg.rebalanceMinMs) throw Object.assign(new Error("a rebalance ran less than " + Math.round(cfg.rebalanceMinMs / 1000) + " s ago"), { status: 429, code: "rate_limited", retryAfter: Math.ceil((cfg.rebalanceMinMs - (t - lastRebalance)) / 1000) });
    lastRebalance = t;
    const L = [...loads().values()].filter(o => o.node.state === "active" && !o.node.dedicated && o.node.weight > 0 && health.ready(o.node.id));
    const planned = [];
    if (L.length < 2) return { planned };
    const byNode = new Map(); for (const [ns, id] of map().entries()) { if (!byNode.has(id)) byNode.set(id, []); byNode.get(id).push(ns); }
    for (let i = 0; i < maxMoves; i++) {
      L.sort((a, b) => a.load - b.load);
      const lo = L[0], hi = L[L.length - 1];
      const list = (byNode.get(hi.node.id) || []).filter(ns => !map().moving(ns) && !moves.queue.some(m => m.ns === ns));
      if (!list.length) break;
      // the library whose move narrows the gap most without overshooting
      const gap = hi.load - lo.load; let pick = null, pw = 0;
      for (const ns of list) { const w = map().weight(ns); const after = Math.abs((hi.sum - w) / hi.node.weight - (lo.sum + w) / lo.node.weight); if (after < gap && (!pick || after < pw)) { pick = ns; pw = after; } }
      if (!pick) break;
      const w = map().weight(pick);
      hi.sum -= w; hi.load = hi.sum / hi.node.weight; lo.sum += w; lo.load = lo.sum / lo.node.weight;
      byNode.set(hi.node.id, list.filter(x => x !== pick));
      const mv = enqueue(pick, lo.node.id, "rebalance", actor); if (mv) planned.push({ move: mv.id, ns: pick.slice(0, 12), from: hi.node.id, to: lo.node.id });
    }
    audit("cluster.rebalance", { planned: planned.length, max: maxMoves, actor });
    return { planned };
  }
  /** Build the map from one existing server (migration step 1): the node, then every namespace folder it holds. */
  async function init(b, actor) {
    if (map().nodes().length) throw Object.assign(new Error("the map has nodes already; use add-node"), { status: 409, code: "initialised" });
    const id = String(b.node || ""); if (!NODE_RE.test(id)) throw Object.assign(new Error("node must be a node id (a-z, 0-9, -)"), { status: 400 });
    commit({ op: "node.add", node: id, set: { url: b.url, standby: b.standby || null, weight: b.weight === undefined ? 1 : b.weight } }, actor);
    await health.check();
    const n = await placeHeld(id);
    store.compact();
    audit("cluster.init", { node: id, libraries: n, actor });
    return { node: id, placed: n, version: map().version };
  }
  /** Place an unplaced namespace (see the header) → {node, op?}. */
  function place(b) {
    const ns = String(b.ns || ""); if (!NS_RE.test(ns)) throw Object.assign(new Error("ns must be a namespace (64 hex)"), { status: 400 });
    const cur = map().lookup(ns); if (cur) return { node: cur };
    let node = null;
    if (b.node !== undefined) { node = String(b.node); if (!map().node(node)) throw Object.assign(new Error("no node " + node), { status: 404 }); }
    else {
      const home = map().placeHome(ns);
      const cand = Array.isArray(b.candidates) ? b.candidates.filter(c => typeof c === "string" && map().node(c)).sort() : null;
      node = cand && cand.length ? (cand.includes(home) ? home : cand[0]) : home;
      if (!node) throw Object.assign(new Error("no active node to place on"), { status: 503 });
    }
    const op = store.commit({ op: "ns.place", ns, node });
    return { node: map().lookup(ns), op: op || undefined };
  }

  /* ---------- status views ---------- */
  function statusView() {
    const L = loads(); const hv = health.view();
    return {
      leader: st.leader, control: cfg.id, version: map().version, updatedAt: map().toJSON().updatedAt,
      nodes: map().nodes().map(n => ({ id: n.id, url: n.url, standby: n.standby, state: n.state, weight: n.weight, dedicated: n.dedicated, libraries: L.get(n.id).count, load: Number((L.get(n.id).load === Infinity ? -1 : L.get(n.id).load).toFixed(2)), health: hv[n.id] || null })),
      moving: map().moves().map(m => ({ ns: m.ns.slice(0, 12), id: m.id, from: m.from, to: m.to, phase: m.phase })),
      queue: moves.queue.map(moveView), recent: moves.done.slice(0, 20).map(moveView),
    };
  }
  const moveView = m => ({ id: m.id, ns: m.ns.slice(0, 12), from: m.from, to: m.to, phase: m.phase, reason: m.reason, attempts: m.attempts, lag: m.lag, files: m.files, bytes: m.bytes, error: m.error || null, createdAt: m.createdAt, startedAt: m.startedAt || null, endedAt: m.endedAt || null });

  /* ---------- leadership ---------- */
  let leadTimer = null, limitsTimer = null;
  async function becomeLeader() {
    store.reload(); loadMoves(); loadLimits();
    st.leader = true; st.lastRenew = Date.now();
    log("warn", "this control node is the leader", { id: cfg.id, version: map().version });
    audit("cluster.leader", { id: cfg.id, actor: "control" });
    for (const mv of [...moves.queue]) { try { await recover(mv); } catch (e) { log("error", "move recovery failed", { move: mv.id, err: String(e.message) }); } }
    work();
  }
  function stepDown(why) {
    if (!st.leader) return;
    st.leader = false; store.wakeAll();
    log("error", "this control node stepped down", { why });
  }
  /** Mirror the leader's state (a follower; see the header). */
  async function mirror() {
    const h = await lock.holder().catch(() => null);
    if (!h || !h.url || h.id === cfg.id) return;
    const r = await net.request(h.url + "/cluster/mirror", { token: cfg.nodeToken, timeoutMs: 20000, maxBytes: 1024 * 1024 * 1024 });
    if (r.status !== 200 || !r.json || !r.json.map) return;
    if (r.json.map.version !== map().version) store.replace(r.json.map);
    if (r.json.moves && Array.isArray(r.json.moves.queue)) { moves = { v: 1, queue: r.json.moves.queue, done: r.json.moves.done || [] }; saveMoves(); }
    if (r.json.limits && typeof r.json.limits === "object" && !Array.isArray(r.json.limits)) { try { writeLimits(r.json.limits); } catch (e) { log("warn", "could not keep the mirrored limits", { err: String(e.message) }); } }
    if (typeof r.json.admin === "string" && r.json.admin) {
      const f = path.join(cfg.dataDir, "_admin.json"); let cur = null; try { cur = fs.readFileSync(f, "utf8"); } catch (e) { cur = null; }
      if (cur !== r.json.admin && safeJsonParse(r.json.admin)) writeDurable(f, r.json.admin);
    }
  }
  async function leadTick() {
    if (st.stopping) return;
    try {
      if (st.leader) {
        if (await lock.renew()) st.lastRenew = Date.now();
        else { st.renewFailures++; stepDown("the lock is held by another control node"); }
      } else if (await lock.acquire()) await becomeLeader();
      else if (lock.kind !== "file") await mirror().catch(e => log("warn", "mirror failed", { err: String(e.message) })); // a file lock: one shared folder, nothing to copy
    } catch (e) {
      if (st.leader) { st.renewFailures++; log("warn", "lock renew failed", { err: String(e.message) }); if (Date.now() - st.lastRenew > cfg.ttlMs * 0.8) stepDown("could not renew the lock in time"); }
      else log("warn", "lock check failed", { err: String(e.message) });
    }
  }

  /* ---------- shared counters and abuse checks for the hosted service (src/cluster/peer.js) ---------- */
  const counters = new Map(); // key|windowMs → {start, n}: fixed windows, the leader's memory only
  const COUNTER_KEY = /^[a-z][a-z0-9-]{0,40}:[a-f0-9]{40}$/;
  /**
   * POST /cluster/counters {ops: [{op: "hit" | "count" | "reset", key, windowMs}]} → {results: [{n, retryAfterMs}]}: the
   * fixed-window counts nodes share for the sign-up, sign-in, reset, step-up, invite and mail limits (src/accounts.js).
   * Keys are opaque hashes; at most 20 operations per call and 200000 keys (expired windows are dropped first, then the oldest).
   */
  function counterOps(b) {
    const ops = Array.isArray(b && b.ops) ? b.ops : null;
    if (!ops || !ops.length || ops.length > 20) throw Object.assign(new Error("ops must list 1 to 20 operations"), { status: 400 });
    const t = Date.now();
    return { results: ops.map(o => {
      const key = String(o && o.key || ""); const w = Number(o && o.windowMs);
      if (!COUNTER_KEY.test(key) || !Number.isSafeInteger(w) || w < 1000 || w > 30 * 86400e3 || !["hit", "count", "reset"].includes(o.op)) throw Object.assign(new Error("bad counter operation"), { status: 400 });
      const id = key + "|" + w; let e = counters.get(id);
      if (e && t - e.start >= w) { counters.delete(id); e = null; }
      if (o.op === "reset") { counters.delete(id); return { n: 0, retryAfterMs: 0 }; }
      if (o.op === "hit") {
        if (!e) {
          e = { start: t, n: 0 }; counters.set(id, e);
          if (counters.size > 200000) { for (const [k, v] of counters) if (t - v.start >= Number(k.split("|")[1])) counters.delete(k); for (const k of counters.keys()) { if (counters.size <= 200000) break; counters.delete(k); } }
        }
        e.n++;
      }
      return { n: e ? e.n : 0, retryAfterMs: e ? Math.max(0, w - (t - e.start)) : 0 };
    }) };
  }
  /* ---------- the shared counts across a leader change (see the header) ---------- */
  const limitsF = path.join(cfg.dataDir, LIMITS_FILE);
  const abuseOf = () => (app && app.edge && app.edge.abuse && app.edge.abuse.enabled && app.edge.abuse.exportState ? app.edge.abuse : null);
  /** A counter id "key|windowMs" → [key, windowMs]. */
  const splitKey = id => { const i = id.lastIndexOf("|"); return [id.slice(0, i), Number(id.slice(i + 1))]; };
  /** The live counters and the abuse controls' state → the snapshot object (bounded; expired windows dropped). */
  function limitsSnapshot() {
    const t = Date.now(); const live = [];
    for (const [id, e] of counters) if (t - e.start < splitKey(id)[1]) live.push([id, e.start, e.n]);
    const ab = abuseOf();
    return { v: 1, at: t, counters: live.slice(-LIMITS_MAX), abuse: ab ? ab.exportState() : null };
  }
  let limitsWritten = "";
  /** Write snap to the snapshot file unless its content (everything but its time, `at`) is what was last written. */
  function writeLimits(snap) {
    const { at, ...body } = snap; const text = JSON.stringify(body);
    if (text === limitsWritten) return;
    writeDurable(limitsF, `{"at":${Number(at) || 0},${text.slice(1)}`); limitsWritten = text;
  }
  /** Write the snapshot (the leader only; skipped when nothing changed since the last write). */
  function saveLimits() {
    if (!st.leader) return;
    try { writeLimits(limitsSnapshot()); }
    catch (e) { log("warn", "could not save the shared limits", { err: String(e.message).slice(0, 200) }); }
  }
  /** Start from the last snapshot (a new leader): live counters replace this process's, the abuse state is imported. */
  function loadLimits() {
    let j = null; try { j = safeJsonParse(fs.readFileSync(limitsF, "utf8"), { maxBytes: 256 * 1024 * 1024 }); } catch (e) { if (e.code !== "ENOENT") log("warn", "the shared limits snapshot is unreadable; counting from zero", { err: String(e.message).slice(0, 200) }); return; }
    if (!j || j.v !== 1) return;
    const t = Date.now(); counters.clear(); let n = 0;
    for (const c of Array.isArray(j.counters) ? j.counters.slice(-LIMITS_MAX) : []) {
      if (!Array.isArray(c) || typeof c[0] !== "string" || !Number.isFinite(c[1]) || !Number.isSafeInteger(c[2])) continue;
      const [key, w] = splitKey(c[0]);
      if (!COUNTER_KEY.test(key) || !Number.isSafeInteger(w) || t - c[1] >= w || c[1] > t + 60000) continue;
      counters.set(c[0], { start: c[1], n: c[2] }); n++;
    }
    const ab = abuseOf(); const abuse = !!(ab && j.abuse && ab.importState(j.abuse));
    log("info", "shared limits carried over from the previous leader", { counters: n, abuse, snapshotAgeMs: Number.isFinite(j.at) ? t - j.at : null });
  }

  /**
   * POST /cluster/abuse {op: "check" | "report", kind, ctx: {ip, email, ns, pow, noPow, outcome}}: the abuse controls of the
   * control node's embedded app (src/edge-abuse.js, TRELLIS_SYNC_ABUSE* set on the control node) decide for every node, so
   * limits, sign-in pauses, bans and spent proof-of-work answers hold cluster-wide. 404 abuse_off when they are off here.
   */
  function abuseOp(b) {
    const ab = app && app.edge && app.edge.abuse;
    if (!ab || !ab.enabled) throw Object.assign(new Error("the abuse controls are off on the control node"), { status: 404, code: "abuse_off" });
    const kind = String(b && b.kind || "");
    if (!ab.KINDS.includes(kind)) throw Object.assign(new Error("unknown kind"), { status: 400 });
    const { outcome, ...ctx } = wireCtx(b && b.ctx); // the same caps as the nodes send (src/edge-abuse.js)
    ctx.ip = ctx.ip || "unknown";
    if (b.op === "report") { ab.report(kind, Object.assign(ctx, { outcome: ["ok", "fail", "abuse"].includes(outcome) ? outcome : undefined })); return { ok: true }; }
    if (b.op === "check") return ab.check(kind, ctx);
    throw Object.assign(new Error("op must be check or report"), { status: 400 });
  }

  /* ---------- HTTP ---------- */
  const send = (res, status, obj, headers = {}) => { const b = Buffer.from(JSON.stringify(obj)); res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("X-Content-Type-Options", "nosniff"); res.writeHead(status, Object.assign({ "Content-Length": String(b.length), "Cache-Control": "no-store" }, headers)); res.end(b); };
  const readBody = (req, max = 1024 * 1024) => new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on("data", c => { size += c.length; if (size > max) { reject(Object.assign(new Error("body too large"), { status: 413 })); req.destroy(); return; } chunks.push(c); });
    req.on("end", () => { try { resolve(chunks.length ? safeJsonParse(Buffer.concat(chunks).toString("utf8"), { maxBytes: max, maxDepth: 8 }) || {} : {}); } catch (e) { reject(Object.assign(new Error("invalid JSON"), { status: 400 })); } });
    req.on("error", reject);
  });
  /** Check the node token of a request (bearer for /cluster, the header for proxied /admin) → true, false (absent) or answered. */
  function nodeAuth(req, res, viaHeader) {
    const presented = viaHeader ? req.headers[net.NODE_HEADER] : net.bearerOf(req);
    if (presented === undefined || presented === null) return false;
    delete req.headers[net.NODE_HEADER];
    const ip = ipKey(req.socket.remoteAddress || "unknown");
    if (tokenFails.over(ip)) { send(res, 429, { error: "too many wrong node tokens", code: "bad_node_token" }, { "Retry-After": "60" }); return "answered"; }
    if (!net.plainHttpOk(req, cfg) || !net.nodeTokenOk(String(presented), cfg.nodeToken)) {
      tokenFails.hit(ip); audit("cluster.token.fail", { result: "fail", reason: net.plainHttpOk(req, cfg) ? "token" : "transport" });
      send(res, 403, { error: "invalid node token", code: "bad_node_token" }); return "answered";
    }
    return true;
  }
  const isMine = () => st.leader;
  const notLeader = res => send(res, 503, { error: "this control node is not the leader", code: "not_leader" }, { "Retry-After": "2" });

  async function clusterApi(req, res, url, actor) {
    const p = url.pathname; const M = req.method; const q = url.searchParams;
    if (p === "/cluster/mirror" && M === "GET") {
      if (!isMine()) return notLeader(res);
      let admin = null; try { admin = fs.readFileSync(path.join(cfg.dataDir, "_admin.json"), "utf8"); } catch (e) { admin = null; }
      return send(res, 200, { map: map().toJSON(), moves, admin, limits: limitsSnapshot() });
    }
    if (!isMine()) return notLeader(res);
    if (p === "/cluster/map" && M === "GET") {
      if (!q.has("since")) return send(res, 200, { map: map().toJSON() });
      const since = Number(q.get("since")); const wait = Math.min(25, Math.max(0, Number(q.get("wait")) || 0)) * 1000;
      let ops = Number.isSafeInteger(since) ? map().since(since) : null;
      if (ops && !ops.length && wait) {
        let closed = false; req.on("close", () => { closed = true; });
        await store.wait(since, wait);
        if (closed) return res.destroy();
        if (!st.leader) return notLeader(res);
        ops = map().since(since);
      }
      return ops ? send(res, 200, { version: map().version, ops: ops.slice(0, 20000) }) : send(res, 200, { map: map().toJSON() });
    }
    if (p === "/cluster/place" && M === "POST") return send(res, 200, place(await readBody(req)));
    if (p === "/cluster/counters" && M === "POST") return send(res, 200, counterOps(await readBody(req, 64 * 1024)));
    if (p === "/cluster/abuse" && M === "POST") return send(res, 200, abuseOp(await readBody(req, 64 * 1024)));
    if (p === "/cluster/status" && M === "GET") return send(res, 200, statusView());
    if (p === "/cluster/history" && M === "GET") return send(res, 200, { version: map().version, history: map().history(Math.min(1000, Number(q.get("n")) || 100)).map(o => Object.assign({}, o, o.ns ? { ns: o.ns.slice(0, 12) } : {})) });
    if (p === "/cluster/init" && M === "POST") return send(res, 200, await init(await readBody(req), actor));
    if (p === "/cluster/nodes" && M === "POST") {
      const b = await readBody(req); const id = String(b.id || "");
      const o = commit({ op: "node.add", node: id, set: { url: b.url, standby: b.standby || null, weight: b.weight === undefined ? 1 : Number(b.weight), dedicated: b.dedicated === true, state: b.state || "active" } }, actor);
      health.check().catch(() => {});
      return send(res, 200, { ok: true, version: o.version, node: map().node(id) });
    }
    const nm = /^\/cluster\/nodes\/([a-z0-9][a-z0-9-]{0,31})$/.exec(p);
    if (nm && M === "POST") {
      const b = await readBody(req); const set = {};
      for (const k of ["url", "standby", "weight", "state", "dedicated"]) if (b[k] !== undefined) set[k] = b[k];
      const o = commit({ op: "node.set", node: nm[1], set }, actor); health.check().catch(() => {});
      return send(res, 200, { ok: true, version: o ? o.version : map().version, node: map().node(nm[1]) });
    }
    if (nm && M === "DELETE") {
      // libraries the node holds but hasn't reported yet are placed first, so the map's "still holds libraries" rule sees
      // them; a node that can't be asked is removed only with ?force=1 (it is gone, its libraries come from backups)
      if (map().node(nm[1])) {
        try { const k = await placeHeld(nm[1]); if (k) audit("cluster.place", { node: nm[1], libraries: k, reason: "remove", actor }); }
        catch (e) { if (!/[?&]force=1(&|$)/.test(req.url || "")) return send(res, 409, { error: "node " + nm[1] + " can't be asked which libraries it holds; drain it, or remove it with ?force=1 if it is gone for good", code: "node_unreachable" }); }
      }
      const o = commit({ op: "node.remove", node: nm[1] }, actor); return send(res, 200, { ok: true, version: o ? o.version : map().version });
    }
    if (p === "/cluster/weight" && M === "POST") {
      const b = await readBody(req); const o = commit({ op: "ns.weight", ns: String(b.ns || ""), weight: b.weight === null ? null : Number(b.weight) }, actor);
      return send(res, 200, { ok: true, version: o ? o.version : map().version });
    }
    if (p === "/cluster/moves" && M === "GET") return send(res, 200, { queue: moves.queue.map(moveView), done: moves.done.map(moveView) });
    if (p === "/cluster/moves" && M === "POST") {
      const b = await readBody(req); const prefix = String(b.prefix || "").toLowerCase(); const to = String(b.to || "");
      if (!/^[a-f0-9]{1,64}$/.test(prefix)) throw Object.assign(new Error("prefix must be 1 to 64 hex digits of a namespace"), { status: 400 });
      if (!map().node(to)) throw Object.assign(new Error("no node " + to), { status: 404 });
      const matches = map().entries().filter(([ns]) => ns.startsWith(prefix));
      if (!matches.length) throw Object.assign(new Error("no placed namespace starts with " + prefix), { status: 404, code: "no_match" });
      const limit = Math.min(10000, Math.max(1, Number(b.max) || 1000));
      if (matches.length > limit) throw Object.assign(new Error(`${matches.length} namespaces match; give a longer prefix or max`), { status: 409, code: "too_many" });
      const queued = []; for (const [ns] of matches) { const mv = enqueue(ns, to, "move", actor); if (mv) queued.push(mv.id); }
      return send(res, 200, { queued, matched: matches.length });
    }
    const mm = /^\/cluster\/moves\/(mv_[A-Za-z0-9_-]{12})\/cancel$/.exec(p);
    if (mm && M === "POST") {
      const mv = moves.queue.find(m => m.id === mm[1]);
      if (!mv) return send(res, 404, { error: "no such queued move" });
      if (mv.phase !== "queued") return send(res, 409, { error: "the move is running; it finishes or fails on its own", code: "running" });
      finish(mv, "cancelled", "cancelled by " + actor); return send(res, 200, { ok: true });
    }
    if (p === "/cluster/drain" && M === "POST") { const b = await readBody(req); return send(res, 200, await drain(String(b.node || ""), actor)); }
    if (p === "/cluster/rebalance" && M === "POST") {
      const b = await readBody(req); const max = Math.min(1000, Math.max(1, Number(b.maxMoves) || 10));
      return send(res, 200, rebalance(max, actor));
    }
    return send(res, 404, { error: "not found" });
  }

  /* ---------- admin across nodes ---------- */
  const ADMIN_NODE = /^\/admin\/api\/(libraries|devices|spaces|accounts)(\/|$)/;
  const ADMIN_SAAS = /^\/admin\/api\/(billing(\/|$)|features$)/; // hosted accounts' billing views and the console's feature list
  /** Forward a request to a node's admin API as this administrator (body streamed through, ≤ 1 MB). */
  async function toNode(id, req, p, who, raw) {
    const base = health.base(id); if (!base) return { status: 503, json: { error: "node " + id + " is not ready", code: "node_down" } };
    return net.request(base + p, { method: req.method, body: raw && raw.length ? raw : undefined, headers: { [net.NODE_HEADER]: cfg.nodeToken, "X-Trellis-Admin-Actor": who.id, "X-Trellis-Admin-Name": who.name, "Content-Type": "application/json", "X-Trellis-Client-IP": req.trellisClientIp || req.socket.remoteAddress || "" }, timeoutMs: 30000 });
  }
  const rawBody = (req, max = 1024 * 1024) => new Promise((resolve, reject) => { const c = []; let n = 0; req.on("data", d => { n += d.length; if (n > max) { reject(Object.assign(new Error("body too large"), { status: 413 })); req.destroy(); return; } c.push(d); }); req.on("end", () => resolve(Buffer.concat(c))); req.on("error", reject); });
  /** A list merged from every node of the map: each item of answer[field] gains {node}; out.nodes says what each answered. */
  async function mergeList(req, p, who, field) {
    const out = { [field]: [], nodes: {} };
    await Promise.all(map().nodes().map(async n => {
      try { const r = await toNode(n.id, req, p, who); out.nodes[n.id] = r.status; if (r.status === 200 && r.json) { for (const x of r.json[field] || []) out[field].push(Object.assign({ node: n.id }, x)); if (field === "spaces") out.enabled = out.enabled || !!r.json.enabled; } } catch (e) { out.nodes[n.id] = 0; }
    }));
    return out;
  }
  /**
   * One account's or organisation's admin route (/admin/api/accounts/:id/…, /admin/api/billing/{accounts|orgs}/:id/plan):
   * the control node does not know which node holds the id, so the nodes are asked one after another and the first answer
   * that is not a 404 is the holder's (the others change nothing: they find no such id). → that answer with {node}, or 404.
   */
  async function firstHolder(req, p, who, raw) {
    let last = null;
    for (const n of map().nodes()) {
      let r; try { r = await toNode(n.id, req, p, who, raw); } catch (e) { last = { status: 502, json: { error: "node " + n.id + " did not answer", code: "node_down" } }; continue; }
      if (r.status !== 404 && r.status !== 421) return Object.assign(r, { node: n.id }); // 421: a copy that moved away
      if (!last) last = r;
    }
    return last && last.status !== 404 ? last : { status: 404, json: (last && last.json) || { error: "not found" } };
  }
  async function adminCluster(req, res, url) {
    const p = url.pathname; const M = req.method;
    const write = M !== "GET" && M !== "HEAD";
    const who = await app.admin.authorize(req, write);
    if (!isMine()) return notLeader(res);
    /** Forward this request (its raw body on a write) to the first node that holds what it names ("first"), or to node id. */
    const forward = async (mode, id) => { const raw = write ? await rawBody(req) : null; return mode === "first" ? firstHolder(req, p + url.search, who, raw) : toNode(id, req, p + url.search, who, raw); };
    /** Answer with a node's answer (its JSON, else `fallback`). */
    const relay = (r, fallback = { error: "node answered " + r.status }) => send(res, r.status, r.json || fallback);
    if (ADMIN_SAAS.test(p)) { // hosted accounts live on the nodes: billing views and the feature list come from them
      const part = p.split("/").slice(3);
      if (part[0] === "features") {
        const out = { accounts: false, billing: false };
        await Promise.all(map().nodes().map(async n => { try { const r = await toNode(n.id, req, p, who); if (r.status === 200 && r.json) for (const k of Object.keys(r.json)) { if (k === "accounts" || k === "billing") out[k] = out[k] || !!r.json[k]; else if (!(k in out)) out[k] = r.json[k]; } } catch (e) { /* not ready */ } }));
        // abuse controls, abuse reports and incidents are administered here (the control node's own app: cluster-wide bans);
        // cluster: the admin page's Cluster tab (src/admin-page.js), answered by this control node (nodes say false)
        const e = app.edge || {};
        return send(res, 200, Object.assign(out, { abuse: !!(e.abuse && e.abuse.enabled), reports: !!e.reports, status: !!e.status, cluster: true }));
      }
      if (part.length === 2 && part[1] === "subscriptions" && M === "GET") return send(res, 200, await mergeList(req, p + url.search, who, "subscriptions"));
      if (part.length === 1 && M === "GET") return relay(await forward("first"), {}); // the plans: the same on every node
      if (part.length === 4 && (part[1] === "accounts" || part[1] === "orgs") && part[3] === "plan" && write) return relay(await forward("first"));
      return send(res, 404, { error: "not found" });
    }
    if (ADMIN_NODE.test(p)) {
      const part = p.split("/").slice(3);
      if (part.length === 1 && M === "GET") { // a list: merged from every node
        const out = await mergeList(req, p + url.search, who, part[0]);
        if (part[0] === "accounts") { out.accounts.sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt))); out.accounts = out.accounts.slice(0, Math.min(1000, Number(url.searchParams.get("limit")) || 200)); }
        return send(res, 200, out);
      }
      if (part[0] === "accounts" && part[1]) { // one account's routes: whichever node holds it
        if (!/^[A-Za-z0-9_-]{22}$/.test(part[1])) return send(res, 404, { error: "no such account" });
        const r = await forward("first");
        return send(res, r.status, Object.assign(r.status === 200 && r.json && !Array.isArray(r.json) ? { node: r.node } : {}, r.json || { error: "node answered " + r.status }));
      }
      if (part[0] === "libraries" && part[1]) { // one library's routes: its node
        const key = String(part[1]).toLowerCase();
        const hits = /^[a-f0-9]{12,64}$/.test(key) ? map().entries().filter(([ns]) => ns.startsWith(key)).slice(0, 2) : [];
        if (hits.length !== 1) return send(res, 404, { error: hits.length ? "ambiguous library id" : "no such library" });
        return relay(await forward("node", hits[0][1]));
      }
      return send(res, 404, { error: "not found" });
    }
    const sub = p.slice("/admin/api/cluster".length) || "/";
    const actor = "admin:" + who.id;
    const am = /^\/nodes\/([a-z0-9][a-z0-9-]{0,31})\/audit$/.exec(sub);
    if (am && M === "GET") { if (!map().node(am[1])) return send(res, 404, { error: "no such node" }); const r = await toNode(am[1], req, "/admin/api/audit" + url.search, who); return send(res, r.status, r.json || {}); }
    const u = new URL("http://x/cluster" + (sub === "/" ? "/status" : sub) + url.search);
    if (u.pathname === "/cluster/mirror" || u.pathname === "/cluster/place" || (u.pathname === "/cluster/map" && u.searchParams.has("wait"))) return send(res, 404, { error: "not found" });
    return clusterApi(req, res, u, actor);
  }

  /** The request handler (see the header). */
  async function handle(req, res) {
    const url = new URL(req.url || "/", "http://control");
    const p = url.pathname;
    if (p === "/health") return send(res, 200, { ok: true, component: "control", leader: st.leader, version: map().version });
    if (p === "/ready") return send(res, st.leader && !st.stopping ? 200 : 503, { ready: st.leader && !st.stopping, leader: st.leader }, st.leader ? {} : { "Retry-After": "2" });
    if (p.startsWith("/cluster/")) {
      const a = nodeAuth(req, res, false);
      if (a === "answered") return;
      if (a !== true) return send(res, 401, { error: "the node token is required", code: "node_token_required" });
      return clusterApi(req, res, url, "cli");
    }
    if (p === "/admin" || p.startsWith("/admin/")) {
      if (!app) return send(res, 404, { error: "not found" });
      const a = nodeAuth(req, res, true);
      if (a === "answered") return;
      if (a === true) { // forwarded by a routing proxy: its client address and forwarded host / scheme are believed
        req.trellisProxied = true;
        const cip = String(req.headers["x-trellis-client-ip"] || "").trim(); if (cip && nodeNet.isIP(cip)) req.trellisClientIp = cip;
      } else { delete req.headers["x-trellis-client-ip"]; }
      delete req.headers["x-trellis-admin-actor"]; delete req.headers["x-trellis-admin-name"];
      if (!st.leader) return notLeader(res);
      if (p.startsWith("/admin/api/cluster") || ADMIN_NODE.test(p) || ADMIN_SAAS.test(p)) return adminCluster(req, res, url);
      return appHandler(req, res);
    }
    return send(res, 404, { error: "not found" });
  }
  const appHandler = app ? app.server.listeners("request")[0] : null;
  const conns = new Set();
  const server = http.createServer((req, res) => {
    handle(req, res).catch(e => {
      if (res.headersSent) { res.destroy(); return; }
      const status = e.status || 500;
      send(res, status, Object.assign({ error: status < 500 || e.expose ? e.message : "internal error" }, e.code ? { code: e.code } : {}, e.extra || {}), e.retryAfter ? { "Retry-After": String(e.retryAfter) } : {});
      if (status >= 500) log("error", "control request failed", { path: String(req.url).split("?")[0], err: String(e && e.stack || e).slice(0, 1000) });
    });
  });
  server.on("connection", s => { conns.add(s); s.on("close", () => conns.delete(s)); });
  server.requestTimeout = 120000;

  return {
    server, handle, map, isLeader: () => st.leader, health,
    /** Listen, start the health checks and the leadership loop (the first lock attempt is awaited). */
    async start() {
      await new Promise((r, j) => { server.once("error", j); server.listen(cfg.port, cfg.host, () => { server.off("error", j); r(); }); });
      health.start();
      await leadTick();
      leadTimer = setInterval(() => { leadTick(); }, Math.max(200, Math.floor(cfg.ttlMs / 3)));
      if (leadTimer.unref) leadTimer.unref();
      if (cfg.limitsSnapshotMs > 0) { limitsTimer = setInterval(saveLimits, Math.max(200, cfg.limitsSnapshotMs)); if (limitsTimer.unref) limitsTimer.unref(); }
      log("info", "control node listening", { port: server.address().port, id: cfg.id, lock: lock.kind, leader: st.leader });
    },
    /** Graceful stop (see the header). */
    async stop(graceMs = cfg.graceMs) {
      if (st.stopping) return; st.stopping = true;
      clearInterval(leadTimer); clearInterval(limitsTimer); health.stop();
      server.close();
      const deadline = Date.now() + graceMs;
      store.wakeAll(); // long polls answer now
      while (current && Date.now() < deadline - 1000) await sleep(100);
      if (current) { st.leader = false; await current.catch(() => {}); } // a move still running: its next step sees no leadership and aborts
      for (const s of conns) { try { s.end(); } catch (e) { /* already closed */ } }
      setTimeout(() => { for (const s of conns) s.destroy(); }, Math.max(0, deadline - Date.now())).unref();
      if (cfg.limitsSnapshotMs > 0) saveLimits(); // the next leader starts from these counts
      if (st.leader) { st.leader = false; await lock.release().catch(e => log("warn", "lock release failed", { err: String(e.message) })); }
    },
    /** The control node's numbers for the metrics layer (docs/OPERATIONS.md "Cluster"). */
    stats() {
      const t = Date.now();
      if (t - st.adminAt > 10000) {
        st.adminAt = t;
        try { const j = safeJsonParse(fs.readFileSync(path.join(cfg.dataDir, "_admin.json"), "utf8")); st.adminSessions = Object.values((j && j.sessions) || {}).filter(s => s && s.stage === "full" && s.expiresAt > t).length; } catch (e) { st.adminSessions = 0; }
      }
      return { control_is_leader: st.leader ? 1 : 0, control_lease_renew_failures_total: st.renewFailures, control_nodes: map().stats().nodes, control_admin_sessions: st.adminSessions };
    },
  };
}

/** The embedded app that answers /admin for the control node: a sync app on the control data directory that holds no
 * library (a random namespace nobody has the token of), no background jobs, no replication. */
function controlAdminApp(cfg, env, logger) {
  const { loadConfig } = require("../config");
  const { createApp } = require("../app");
  const e = Object.assign({}, env, {
    TRELLIS_SYNC_DATA_DIR: cfg.dataDir, TRELLIS_SYNC_TOKENS: "", TRELLIS_SYNC_TOKENS_FILE: "", TRELLIS_SYNC_ALLOW_INSECURE_DEV: "",
    TRELLIS_SYNC_TOKEN_HASHES: crypto.randomBytes(32).toString("hex"), TRELLIS_NODE_ID: "", TRELLIS_SYNC_ROLE: "", TRELLIS_SYNC_REPLICA_TOKEN: "", TRELLIS_SYNC_REPLICA_FROM: "", TRELLIS_SYNC_PEER: "",
  });
  const c = loadConfig(e);
  c.integrationsTickMs = 0;
  c.abuseClusterKey = cfg.nodeToken; // the abuse controls sign proof-of-work challenges as the nodes do (src/edge-abuse.js)
  c.clusterControl = true; // GET /admin/api/features says cluster: the admin page shows its Cluster tab (src/admin-page.js)
  return createApp(c, { logger });
}

module.exports = { createControl, controlConfig, controlAdminApp, createMapStore, forwardMove };
