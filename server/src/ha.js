"use strict";
/**
 * Warm standby (active-passive) for the sync server: roles, readiness, the replica API, promotion and fencing (package n-ha;
 * docs/OPERATIONS.md "High availability (warm standby)"; docs/SECURITY-MODEL.md §4 "Replication and failover").
 *
 * Roles. TRELLIS_SYNC_ROLE=primary (the default: nothing set = the server as before) or standby. DATA_DIR/_epoch.json
 * ({epoch, role?, fenced?, promotedAt?}, fsynced, never replicated) can override it: `promote` writes role "primary",
 * `standby` writes role "standby", and a node that fenced itself keeps {fenced} until the operator re-seeds it as a standby
 * or promotes it again. A data directory without the file is epoch 0, primary: a data directory from before this package
 * starts unchanged and nothing new is written.
 *
 * Readiness. GET /ready (and `ready` in /v1/health): 200 {ready: true, role} only when this process is the primary, holds
 * DATA_DIR/_server.lock (server.js), is not fenced, and a probe write (a temporary file written, fsynced, renamed and
 * deleted in DATA_DIR) finishes within TRELLIS_SYNC_READY_TIMEOUT_MS (default 2000); else 503 {ready: false, role, reason:
 * "standby" | "lock" | "disk" | "fenced" | "lease" (a witness is configured and its write lease is not held)}. One probe
 * at a time, its answer reused for a second. No paths or secrets.
 *
 * Replica API (primary; off unless TRELLIS_SYNC_REPLICA_TOKEN is set, 32+ characters): GET /v1/replica/changes?since=&
 * instance=&wait= (long poll, at most 25 s), /v1/replica/manifest (NDJSON: a header line {epoch, instance, seq}, one line
 * per file {path, sha256, size}, then {end: true, count}), /v1/replica/file?path= (the bytes, X-Trellis-Sha256), and
 * /v1/replica/status. Authorization: Bearer <replica token>, compared in constant time; wrong tokens count per client
 * address (10 per 15 minutes, then 429 until the window ends: the lock-out) and are audited replica.fail; a standby's first
 * request (and again after 10 minutes of silence) is audited replica.connect. Plain http is refused (403 https_required)
 * unless the client is on a loopback address, the request came over TLS (or a trusted proxy said https), or
 * TRELLIS_SYNC_REPLICA_ALLOW_HTTP=1. Every answer carries the primary's epoch (X-Trellis-Epoch and in the body).
 *
 * Standby. Serves /health (200, with its role), /v1/health, /ready (503 standby), the admin page (lag, promote) and the web
 * app's files; every other API route and published page answers 503 {code: "standby", primary: TRELLIS_SYNC_PRIMARY_URL
 * when set} with Retry-After. It runs no background jobs (server.js starts them only on a primary) and writes nothing of
 * its own into the replicated files: audit events go to the log only, admin sessions to DATA_DIR/_admin-local.json. The
 * puller (src/replica-pull.js) copies the primary's files.
 *
 * Fencing (best effort, no shared arbiter). Every primary stamps its epoch on its answers. A standby refuses to follow a
 * primary whose epoch is lower than its own (src/replica-pull.js). With TRELLIS_SYNC_PEER=https://other a primary asks the
 * peer's /v1/health at start (before it listens, at most 5 s) and every TRELLIS_SYNC_PEER_CHECK_MS (default 15000): a peer
 * that answers as primary with a higher epoch makes this one fence itself (writes stop, 503 code "fenced", /ready 503,
 * background jobs stop, logged and audited ha.fenced, kept in _epoch.json). Devices send the highest epoch they have seen
 * as X-Trellis-Min-Epoch; a server with a lower epoch refuses the request (409 code "stale_epoch").
 *
 * Witness (optional; TRELLIS_SYNC_WITNESS_URL + TRELLIS_SYNC_WITNESS_TOKEN, src/witness.js). Without one, the fencing above
 * is best effort: during a partition both servers can take writes. With one, a primary takes writes only while it holds
 * the witness's write lease (TRELLIS_SYNC_WITNESS_LEASE_MS, default 10 s; asked for at start, renewed every third of it,
 * counted from the request's send time for 80 % of its length so the holder stops before the witness can hand it on).
 * Without a valid lease a primary refuses every write to a client route (a method other than GET / HEAD / OPTIONS) with
 * 503 {code: "standby", reason: "no_lease"} (devices fail over to the other address), /ready says 503 reason "lease",
 * and its background jobs stop (hooks.onLease(false); they start again with the lease). A witness answer "superseded"
 * (another server was promoted since) fences it. A promotion first asks the witness for the lease with takeover: refused
 * (409 code "lease_held", or 503 "witness_unreachable") while the old primary's lease still runs, recorded in
 * _epoch.json as promoteRefused for the `promote` command; granted, the new epoch is the witness's (above every epoch it
 * granted before). A graceful stop releases the lease, so a planned switch needs no wait; after a crash it lapses; the app
 * restarted in place after a promotion keeps it (same holder id). Every write re-checks the lease when it commits
 * (store.writeGuard: Store.update and the attachment upload), so a request that passed the gate and then waited (a slow
 * body) cannot commit after the lease ran out. The rules are model-checked: test/ha-model.test.js.
 *
 * Promotion: promoteDir(dataDir) (the `promote` command, the admin page's button, or SIGUSR2 to a running standby) stops
 * pulling, sets epoch = max(own epoch, the followed primary's epoch, the epoch a fence recorded) + 1 and role "primary" in
 * _epoch.json (fsynced), starts a new epoch in every delta log (as a restore does: devices take the snapshot exchange
 * once and re-push what the standby lacked), moves the standby's local admin sessions into _admin.json, and is audited
 * ha.promote. A running standby then restarts its app in place (server.js) so no cache from the standby time is used.
 *
 * API: createHa({config, logger, audit, store, clock, clientIp}) → {role(), epoch(), fenced(), writable(), lease, gate(req, res, p, send),
 * readyAnswer(), readyRoute(res, send), healthFields(), replicaRoute(req, res, url, send) → handled?, wrapAudit(audit),
 * minEpoch(req), view(), promote(actor), start(hooks) → Promise, stop(), puller}; readEpochFile, writeEpochFile,
 * promoteDir(dataDir, opts), markStandby(dataDir), main(argv) (the promote command). Tests: test/ha.test.js, test/ha-*.test.js
 * (the witness: test/ha-witness.test.js).
 */
const { dropTrailingSlash } = require("./http-util");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { createFeed } = require("./ha-feed");
const { safeJsonParse, safeEqual, createLimiter, overTls } = require("./security");
const { createLeaseClient, PROMOTE_REFUSED } = require("./witness");
const { readState, writeState } = require("./durable-file");
const { HttpError } = require("./trellis");

const EPOCH_FILE = "_epoch.json", REPLICA_FILE = "_replica.json", LOCAL_ADMIN = "_admin-local.json", LOCK_FILE = "_server.lock";
const MAX_WAIT_MS = 25000;
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+|localhost)$/;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
// the witness lease's holder id: one per process, so the app restarted in place after a promotion keeps the lease
const PROCESS_HOLDER = crypto.randomBytes(12).toString("base64url");

/** DATA_DIR/_epoch.json → {epoch (integer ≥ 0), role?, fenced?, …}; a missing file is {epoch: 0}. A file that exists but
 * cannot be read or parsed throws (src/durable-file.js): reading it as epoch 0, not fenced, would let a fenced node serve. */
function readEpochFile(dataDir) {
  const j = readState(path.join(dataDir, EPOCH_FILE), { missing: () => ({}), parse: safeJsonParse, valid: x => !!x && typeof x === "object" && !Array.isArray(x) });
  const epoch = Number.isSafeInteger(j.epoch) && j.epoch >= 0 ? j.epoch : 0;
  return Object.assign({}, j, { epoch, role: j.role === "primary" || j.role === "standby" ? j.role : undefined });
}
/** Write DATA_DIR/_epoch.json durably (src/durable-file.js: a temporary file, fsynced, renamed over it, the folder fsynced). */
function writeEpochFile(dataDir, j) {
  writeState(path.join(dataDir, EPOCH_FILE), JSON.stringify(j));
}
/** The standby's replication state DATA_DIR/_replica.json, or null. */
function readReplicaFile(dataDir) {
  try { const j = safeJsonParse(fs.readFileSync(path.join(dataDir, REPLICA_FILE), "utf8")); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch (e) { return null; }
}
// mutate:begin ha-lease
/** A promotion's lease from the witness (takeover, above every epoch this directory saw) → the witness's grant
 * {granted: true, epoch}, or {granted: false, code: "lease_held" | "witness_unreachable", retryAfterMs?, epoch?}.
 * The running server (createHa promote) and the offline CLI (main) both ask through this. */
async function acquireForPromotion(dataDir, lease) {
  let r;
  try { r = await lease.acquire({ minEpoch: promoteFrom(dataDir) + 1, takeover: true }); } catch (e) { return { granted: false, code: "witness_unreachable" }; }
  return r.granted ? r : Object.assign({}, r, { code: "lease_held" });
}
/** The effective role of a data directory: _epoch.json's role (or "fenced") over the configured one. */
function effectiveRole(dataDir, configured) {
  const e = readEpochFile(dataDir);
  if (e.fenced) return "fenced";
  return e.role || (configured === "standby" ? "standby" : "primary");
}
// mutate:end ha-lease
/** Start a new epoch in every delta log (DATA_DIR/<ns>/delta.json), as a restore does (src/backup.js). → logs marked. */
function markDeltaLogs(dataDir) {
  let n = 0, names = [];
  try { names = fs.readdirSync(dataDir); } catch (e) { return 0; }
  for (const name of names) {
    if (!/^[a-f0-9]{64}$/.test(name)) continue;
    const p = path.join(dataDir, name, "delta.json");
    let text; try { text = fs.readFileSync(p, "utf8"); } catch (e) { continue; }
    try {
      const log = safeJsonParse(text);
      if (log && typeof log === "object") { log.etag = "restored:" + String(log.etag || ""); writeState(p, JSON.stringify(log)); n++; }
    } catch (e) { fs.rmSync(p, { force: true }); n++; }
  }
  return n;
}
/** Move the sessions a standby kept in DATA_DIR/_admin-local.json into _admin.json (so the promoting administrator stays
 * signed in) and remove the local file. */
function adoptLocalSessions(dataDir) {
  const lf = path.join(dataDir, LOCAL_ADMIN);
  let local = null; try { local = safeJsonParse(fs.readFileSync(lf, "utf8")); } catch (e) { return 0; }
  let n = 0;
  if (local && local.sessions && typeof local.sessions === "object") {
    const A = require("./admin");
    const j = A.loadDb(dataDir);
    for (const [h, s] of Object.entries(local.sessions)) if (/^[a-f0-9]{64}$/.test(h) && s && j.admins[s.adminId]) { j.sessions[h] = s; n++; }
    A.saveDb(dataDir, j);
  }
  fs.rmSync(lf, { force: true });
  return n;
}
// mutate:begin ha-lease
/** The epoch a promotion starts from: the highest of the data directory's own, the followed primary's and (fenced) the
 * other primary's it was fenced by. */
function promoteFrom(dataDir) {
  const e = readEpochFile(dataDir); const r = readReplicaFile(dataDir) || {};
  return Math.max(e.epoch, Number.isSafeInteger(r.epoch) ? r.epoch : 0, fencedBy(e));
}
/** The epoch a fenced node saw the other primary at (0 when not fenced): a later promotion must go above it. */
const fencedBy = e => (e.fenced && Number.isSafeInteger(e.fenced.peerEpoch) && e.fenced.peerEpoch > 0 ? e.fenced.peerEpoch : 0);
/** Promote the data directory to primary (see the header) → {epoch, from, logsReset, sessions}; opts.epoch: the
 * witness's grant (used when above own + 1). */
function promoteDir(dataDir, { now = new Date(), epoch: granted = 0 } = {}) {
  const from = promoteFrom(dataDir);
  const epoch = Math.max(from + 1, Number.isSafeInteger(granted) ? granted : 0); // a witness's grant can be higher
  writeEpochFile(dataDir, { epoch, role: "primary", promotedAt: now.toISOString(), fromEpoch: from });
  const logsReset = markDeltaLogs(dataDir);
  const sessions = adoptLocalSessions(dataDir);
  return { epoch, from, logsReset, sessions };
}
/** Make the data directory a standby (the `standby` command): role "standby", a fence cleared, the epoch kept (raised to
 * the epoch it was fenced by). */
function markStandby(dataDir) {
  const e = readEpochFile(dataDir);
  writeEpochFile(dataDir, { epoch: Math.max(e.epoch, fencedBy(e)), role: "standby", standbySince: new Date().toISOString() });
}
// mutate:end ha-lease

/** The HA subsystem of one server (see the header). */
function createHa({ config, logger = null, audit = null, store = null, clock = () => new Date(), clientIp = req => req.socket.remoteAddress || "" }) {
  const dir = config.dataDir;
  const log = (lvl, msg, f) => { try { if (logger) logger[lvl](msg, f || {}); } catch (e) { /* never fail */ } };
  let role = effectiveRole(dir, config.role);
  let epochState = readEpochFile(dir);
  const instance = crypto.randomBytes(12).toString("base64url");
  // the replica API: on with a replica token (a standby), and on a node in a cluster (package o-scale), where the node token
  // reads one namespace at a time for a move (src/cluster/move-pull.js)
  const nodeToken = config.cluster ? config.cluster.nodeToken : "";
  const replicaOn = !!config.replicaToken || !!nodeToken;
  let feed = null;
  const nowMs = () => clock().getTime(); // rule windows; elapsed real time (probe, log throttles) stays on Date.now()
  const fails = createLimiter(15 * 60 * 1000, 10, nowMs);
  const replicaRate = createLimiter(60000, 20000, nowMs);
  const seen = new Map(); // standby address → last request time (replica.connect once per 10 minutes of silence)
  let hooks = {};
  let puller = null;
  let promoting = null; // a promotion's result while the app restarts
  let peerTimer = null;
  const peerState = { url: config.peer || null, lastCheck: null, role: null, epoch: null, error: null };
  const alerts = [];
  const alert = (code, f = {}) => { alerts.unshift(Object.assign({ code, at: clock().toISOString() }, f)); alerts.length = Math.min(alerts.length, 20); };
  let auditRaw = audit;
  // mutate:begin ha-lease
  // the witness's write lease (see the header): null without a witness, the pair as before. config.witnessHolder: tests
  // running two servers in one process give each its own holder id
  const lease = config.witnessUrl ? createLeaseClient({ url: config.witnessUrl, token: config.witnessToken, ttlMs: config.witnessLeaseMs, holder: config.witnessHolder || PROCESS_HOLDER }) : null;
  let leaseTimer = null, expiryTimer = null, leaseOk = false, leaseWarned = 0;
  /** Whether this server takes writes now: the primary, and (with a witness) holding a valid lease. */
  const writable = () => role === "primary" && (!lease || lease.valid());
  // mutate:end ha-lease
  // with a witness, every commit re-checks the lease (src/store.js writeGuard): a request that passed the gate may have
  // waited for its body past the lease's end, and the witness may have handed the lease on since (test/ha-model.test.js)
  if (lease && store) store.writeGuard = () => {
    if (role !== "standby" && !writable()) throw Object.assign(new HttpError(503, "this server has no write lease from the witness right now; use the other server", { code: role === "fenced" ? "fenced" : "standby", reason: "no_lease", epoch: epochState.epoch }), { expose: true, headers: { "Retry-After": "5" } });
  };

  /** Audit only on a primary or a fenced node (a standby's replicated audit log is the primary's): the log line always. */
  /** Whether audit events go into the chained log: not on a standby (its log is the primary's copy), but already once a
   * promotion has written the new epoch (while the app restarts). */
  const chained = () => role !== "standby" || epochState.role === "primary";
  function wrapAudit(a) {
    auditRaw = a;
    return function haAudit(event, fields) { if (!chained()) { log("info", "audit (standby, not chained)", Object.assign({ event }, fields || {})); return null; } return a(event, fields); };
  }
  const auditNow = (event, fields) => { try { if (auditRaw && chained()) auditRaw(event, fields); else log("info", "audit (standby)", Object.assign({ event }, fields)); } catch (e) { /* never fail */ } };

  /* ---------- readiness ---------- */
  let probe = null, probeAt = 0, probeOk = false;
  /** Whether DATA_DIR/_server.lock names this process. */
  function lockHeld() { try { const j = safeJsonParse(fs.readFileSync(path.join(dir, LOCK_FILE), "utf8")); return !!j && j.pid === process.pid; } catch (e) { return false; } }
  /** One probe write (temp file, fsync, rename, delete) within the timeout → true / false. */
  async function probeWrite() {
    const timeout = config.readyTimeoutMs > 0 ? config.readyTimeoutMs : 2000;
    const run = (async () => {
      const a = path.join(dir, `_ready.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`), b = a.replace(/\.tmp$/, ".done.tmp");
      const fh = await fsp.open(a, "w", 0o600);
      try { await fh.writeFile("ready"); await fh.sync(); } finally { await fh.close(); }
      await fsp.rename(a, b); await fsp.rm(b, { force: true });
      return true;
    })();
    let t; const to = new Promise(r => { t = setTimeout(() => r(false), timeout); if (t.unref) t.unref(); });
    try { return await Promise.race([run.catch(() => false), to]); } finally { clearTimeout(t); }
  }
  // mutate:begin ha-lease
  /** → {ready, role, reason?} (see the header). */
  async function readyAnswer() {
    if (role === "fenced") return { ready: false, role, reason: "fenced" };
    if (role !== "primary") return { ready: false, role, reason: "standby" };
    if (lease && !lease.valid()) return { ready: false, role, reason: "lease" };
    if (!lockHeld()) return { ready: false, role, reason: "lock" };
    if (Date.now() - probeAt > 1000) { if (!probe) probe = probeWrite().then(ok => { probeOk = ok; probeAt = Date.now(); probe = null; return ok; }); await probe; }
    return probeOk ? { ready: true, role } : { ready: false, role, reason: "disk" };
  }
  async function readyRoute(res, send) { const r = await readyAnswer(); return send(res, r.ready ? 200 : 503, r, Object.assign({ "Cache-Control": "no-store" }, r.ready ? {} : { "Retry-After": "5" })); }

  /** The fields /health and /v1/health add: role, epoch, and (async) ready. */
  async function healthFields() { const r = await readyAnswer(); return Object.assign({ role, epoch: epochState.epoch, ready: r.ready }, lease ? { lease: lease.valid() } : {}); }

  /* ---------- the gate for a standby or a fenced node ---------- */
  const OPEN = p => p === "/health" || p === "/v1/health" || p === "/ready" || p === "/admin" || p.startsWith("/admin/");
  /** Answer 503 for a request a standby or fenced node must not serve → true when it answered. */
  function gate(req, res, p, send, api) {
    if (role === "primary" && api && !OPEN(p) && !SAFE_METHODS.has(req.method) && !writable()) {
      // no write lease (cut off from the witness, or another server holds it): the code devices already fail over on
      send(res, 503, { error: "this server has no write lease from the witness right now; use the other server", code: "standby", reason: "no_lease", epoch: epochState.epoch }, { "Retry-After": "5", "Cache-Control": "no-store" });
      return true;
    }
    if (role === "primary" || OPEN(p)) return false;
    if (!api && !p.startsWith("/p/")) return false; // the web app's own files
    const fenced = role === "fenced";
    const body = { error: fenced ? "this server stepped down because another server took over; use the current server" : "this server is a standby; use the primary server", code: fenced ? "fenced" : "standby", epoch: epochState.epoch };
    if (config.primaryUrl) body.primary = config.primaryUrl;
    send(res, 503, body, { "Retry-After": "30", "Cache-Control": "no-store" });
    return true;
  }
  /** A device's X-Trellis-Min-Epoch above this server's epoch → the 409 body, else null. */
  function minEpoch(req) {
    const v = req.headers["x-trellis-min-epoch"]; if (v === undefined) return null;
    const n = Number(v);
    if (!Number.isSafeInteger(n) || n < 0) return null;
    return n > epochState.epoch ? { error: "this device has seen a newer server than this one; it will not sync here", code: "stale_epoch", epoch: epochState.epoch, seen: n } : null;
  }
  // mutate:end ha-lease

  /* ---------- the replica API (primary) ---------- */
  function replicaTransportOk(req, scoped = false) {
    if (config.replicaAllowHttp || overTls(req, config)) return true;
    if (scoped && require("./cluster/net").plainHttpOk(req, config)) return true; // the node token: a private address too
    return LOOPBACK.test(String(clientIp(req) || "").replace(/^\[|\]$/g, ""));
  }
  /**
   * Who may read the replica API: a standby with the replica token, or a cluster's node with the node token, which reads
   * exactly one namespace (?ns=<64 hex>): its manifest, its changes and its files, nothing else. → {scopeNs: that
   * namespace, or null for a standby}, or null after the request was refused.
   */
  function replicaReader({ req, res, url, send, refuse, ip }) {
    if (!replicaOn) { send(res, 404, { error: "not found" }); return null; }
    if (fails.over(ip)) return refuse(429, { error: "too many failed replica sign-ins; try again later" }, { "Retry-After": String(Math.ceil(fails.retryAfterMs(ip) / 1000) || 60) });
    if (replicaRate.exceeded(ip)) return refuse(429, { error: "too many replica requests" }, { "Retry-After": "60" });
    const m = /^Bearer\s+(\S{32,512})\s*$/.exec(req.headers.authorization || "");
    const scoped = !!m && !!nodeToken && safeEqual(m[1], nodeToken);
    const scopeNs = scoped ? String(url.searchParams.get("ns") || "") : null;
    if (scoped && !/^[a-f0-9]{64}$/.test(scopeNs)) return refuse(400, { error: "the node token reads one namespace: send ns", code: "bad_ns" });
    if (!replicaTransportOk(req, scoped)) return refuse(403, { error: "replication needs https (or a loopback address, or TRELLIS_SYNC_REPLICA_ALLOW_HTTP=1 on a trusted network)", code: "https_required" });
    if (!scoped && (!m || !config.replicaToken || !safeEqual(m[1], config.replicaToken))) {
      fails.hit(ip);
      auditNow("replica.fail", { result: "fail", reason: m ? "token" : "missing" });
      return refuse(401, { error: "missing or invalid replica token" }, { "WWW-Authenticate": 'Bearer realm="trellis-replica"' });
    }
    return { scopeNs };
  }
  /** Note a reader's request; the first one after 10 minutes of silence is audited (replica.connect). */
  function noteReader(req, ip) {
    const last = seen.get(ip) || 0; const t = nowMs();
    if (t - last > 10 * 60 * 1000) auditNow("replica.connect", { standby: String(req.headers["x-trellis-standby"] || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || undefined });
    seen.set(ip, t); if (seen.size > 1000) seen.delete(seen.keys().next().value);
  }
  /** GET changes?since=&instance=&wait=: the change feed after a sequence number (a long poll of up to MAX_WAIT_MS). */
  async function replicaChanges({ req, res, q, hdr, scopeNs, send, refuse }) {
    const since = Number(q.get("since")); const inst = String(q.get("instance") || "");
    const wait = Math.min(MAX_WAIT_MS, Math.max(0, Number(q.get("wait")) * 1000 || 0));
    const scope = o => { if (scopeNs && o.changes) o.changes = o.changes.filter(c => c.path.startsWith(scopeNs + "/")); return o; }; // seq: the last entry looked at, kept or not
    const fd = feed; // stop() (draining) closes the feed and clears it; a long poll in progress answers from this one
    let out = scope(fd.since(since, inst));
    if (!out.resync && !out.changes.length && wait > 0 && out.seq === since) {
      let closed = false; req.on("close", () => { closed = true; });
      await fd.wait(since, wait);
      if (closed) { res.destroy(); return; }
      out = scope(fd.since(since, inst));
    }
    if (role !== "primary") { refuse(503, { error: "this server is fenced", code: "fenced", epoch: epochState.epoch }); return; }
    send(res, 200, out, hdr);
  }
  /** GET manifest: every file with its hash as NDJSON, ended by a line with the count. */
  async function replicaManifest({ res, hdr, scopeNs }) {
    res.writeHead(200, Object.assign({ "Content-Type": "application/x-ndjson; charset=utf-8" }, hdr));
    res.write(JSON.stringify({ epoch: epochState.epoch, instance, seq: feed.seq() }) + "\n");
    let count = 0;
    try {
      for await (const f of feed.manifest(scopeNs || "")) {
        if (res.destroyed) return;
        count++;
        if (!res.write(JSON.stringify(f) + "\n")) await new Promise(r => { res.once("drain", r); res.once("close", r); });
      }
    } catch (e) { // a file that could not be read: no end line, so the standby sees a cut-short manifest and tries again
      log("warn", "replica manifest cut short", { code: String(e.code || "error") }); res.destroy(); return;
    }
    res.end(JSON.stringify({ end: true, count }) + "\n");
  }
  /** GET file?path=: one file of the data directory (never through a symbolic link, never outside the scope). */
  async function replicaFile({ req, res, q, hdr, scopeNs, refuse }) {
    const HAF = require("./ha-feed");
    const rel = q.get("path");
    const abs = HAF.safeRel(rel) && (!scopeNs || String(rel).startsWith(scopeNs + "/")) ? HAF.resolveInside(dir, rel) : null;
    if (!abs) { refuse(400, { error: "invalid path", code: "bad_path" }); return; }
    let fh;
    try { fh = await fsp.open(abs, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0)); }
    catch (e) { refuse(404, { error: "no such file" }); return; }
    try {
      const st = await fh.stat();
      if (!st.isFile()) { refuse(404, { error: "no such file" }); return; }
      const buf = await fh.readFile();
      const sha = crypto.createHash("sha256").update(buf).digest("hex");
      res.writeHead(200, Object.assign({ "Content-Type": "application/octet-stream", "Content-Length": String(buf.length), "X-Trellis-Sha256": sha }, hdr));
      res.end(req.method === "HEAD" ? undefined : buf);
    } finally { await fh.close(); }
  }
  /** The routes below /v1/replica/. A new one must keep to scopeNs, or answer 404 when it is set. */
  const REPLICA_ROUTES = {
    status: ({ res, hdr, send }) => send(res, 200, Object.assign({ role, primary: true }, feed.stats()), hdr), // the feed's numbers only: also for a node
    changes: replicaChanges,
    manifest: replicaManifest,
    file: replicaFile,
  };
  /** /v1/replica/* → true when answered. */
  async function replicaRoute(req, res, url, send) {
    const p = url.pathname;
    if (p !== "/v1/replica" && !p.startsWith("/v1/replica/")) return false;
    const ip = String(clientIp(req) || "unknown");
    const hdr = { "Cache-Control": "no-store", "X-Trellis-Epoch": String(epochState.epoch) };
    /** Answer with an error (→ null, so a caller can return it). */
    const refuse = (status, body, headers = {}) => { send(res, status, body, Object.assign(headers, hdr)); return null; };
    const reader = replicaReader({ req, res, url, send, refuse, ip });
    if (!reader) return true;
    noteReader(req, ip);
    if (req.method !== "GET" && req.method !== "HEAD") { refuse(405, { error: "GET only" }); return true; }
    if (role !== "primary" || !feed) { refuse(503, { error: role === "fenced" ? "this server is fenced" : "this server is not the primary", code: role === "fenced" ? "fenced" : "standby", epoch: epochState.epoch }, { "Retry-After": "30" }); return true; }
    const sub = p.slice("/v1/replica/".length);
    if (Object.hasOwn(REPLICA_ROUTES, sub)) await REPLICA_ROUTES[sub]({ req, res, q: url.searchParams, hdr, scopeNs: reader.scopeNs, send, refuse });
    else refuse(404, { error: "not found" });
    return true;
  }

  // mutate:begin ha-lease
  /* ---------- fencing ---------- */
  /** Step down: writes stop, jobs stop, the fence is kept in _epoch.json, logged and audited. */
  function fence(reason, f = {}) {
    if (role === "fenced") return;
    const was = role; role = "fenced";
    try { writeEpochFile(dir, Object.assign({}, readEpochFile(dir), { fenced: { at: clock().toISOString(), reason, peerEpoch: f.peerEpoch } })); } catch (e) { log("error", "could not record the fence", { err: String(e && e.message) }); }
    log("error", "this server fenced itself: another server is the primary with a higher epoch", Object.assign({ reason, was, epoch: epochState.epoch }, f));
    alert("fenced", Object.assign({ reason }, f));
    auditNow("ha.fenced", Object.assign({ reason, epoch: epochState.epoch }, f));
    try { if (hooks.onFenced) hooks.onFenced(); } catch (e) { log("error", "the fence hook failed: background jobs may still run", { err: String(e && e.message).slice(0, 200) }); }
    if (feed) { feed.close(); feed = null; }
  }
  /** Ask the peer's /v1/health; fence when it is a primary with a higher epoch. */
  async function checkPeer() {
    if (!config.peer || role !== "primary") return;
    try {
      const r = await fetch(dropTrailingSlash(config.peer) + "/v1/health", { signal: AbortSignal.timeout(5000), headers: { Accept: "application/json" } });
      const j = await r.json();
      peerState.lastCheck = clock().toISOString(); peerState.error = null;
      peerState.role = j && typeof j.role === "string" ? j.role.slice(0, 20) : null; peerState.epoch = j && Number.isSafeInteger(j.epoch) ? j.epoch : null;
      if (peerState.role === "primary" && peerState.epoch !== null && peerState.epoch > epochState.epoch) fence("peer", { peerEpoch: peerState.epoch });
      else if (peerState.role === "primary" && peerState.epoch === epochState.epoch && !alerts.some(a => a.code === "two_primaries")) { alert("two_primaries", { epoch: peerState.epoch }); log("error", "the peer is also a primary with the same epoch: promote one of them or make one a standby", { epoch: peerState.epoch }); }
    } catch (e) { peerState.lastCheck = clock().toISOString(); peerState.error = "unreachable"; }
  }

  /* ---------- the witness's write lease ---------- */
  /** Renew the lease while held at this epoch, else ask for it; "superseded" (a newer primary) fences this server. */
  /** A lease warning, at most once a minute. */
  const leaseWarn = (msg, fields) => { const t = Date.now(); if (t - leaseWarned > 60000) { leaseWarned = t; log("warn", msg, fields); } };
  async function leaseTick(quiet = false) {
    if (!lease || role !== "primary") return;
    let r = null;
    try {
      if (lease.epoch() === epochState.epoch) { r = await lease.renew(epochState.epoch); if (!r.granted && r.code === "not_holder") r = await lease.acquire({ minEpoch: epochState.epoch }); }
      else r = await lease.acquire({ minEpoch: epochState.epoch });
    } catch (e) {
      leaseWarn("the witness did not answer; writes stop when the lease runs out", { err: String(e && e.message).slice(0, 200), remainingMs: lease.remainingMs() });
    }
    if (r && !r.granted && role === "primary") {
      if (r.code === "superseded") fence("witness", { peerEpoch: Number.isSafeInteger(r.epoch) ? r.epoch : undefined });
      else leaseWarn("the witness gave the write lease to another server", { code: String(r.code).slice(0, 20), epoch: r.epoch });
    }
    noteLease(quiet);
  }
  /** Follow the lease's state: a timer for the moment it runs out, hooks.onLease(held) on a change (not when quiet). */
  function noteLease(quiet = false) {
    if (!lease) return;
    const ok = writable();
    clearTimeout(expiryTimer); expiryTimer = null;
    if (ok) { expiryTimer = setTimeout(() => noteLease(), lease.remainingMs() + 5); if (expiryTimer.unref) expiryTimer.unref(); }
    if (ok === leaseOk) return;
    leaseOk = ok;
    if (ok) log("info", "write lease held", { epoch: epochState.epoch });
    else if (role === "primary") { log("error", "write lease lost: writes are refused until the witness grants it again", { epoch: epochState.epoch }); alert("lease_lost"); }
    if (!quiet && role !== "fenced") { try { if (hooks.onLease) hooks.onLease(ok); } catch (e) { log("error", "the lease hook failed", { held: ok, err: String(e && e.message).slice(0, 200) }); } }
  }
  // mutate:end ha-lease

  /* ---------- promotion ---------- */
  // mutate:begin ha-lease
  /** Promote this node (standby or fenced) now → {epoch, …}. Calls hooks.onPromoted (server.js restarts the app): until the
   * fresh app listens, this one keeps answering as it did (standby / fenced), so no device or check takes it for the primary
   * while its listener is about to close; a second call meanwhile returns the same result. */
  async function promote(actor = "admin") {
    if (role === "primary") return { epoch: epochState.epoch, already: true };
    if (promoting) return promoting;
    let r;
    promoting = (async () => {
      const granted = lease ? await takeLease() : 0; // throws while the old primary's lease runs
      if (puller) { await puller.stop(); puller = null; }
      return promoteDir(dir, { now: clock(), epoch: granted });
    })();
    try { r = await promoting; } catch (e) { promoting = null; throw e; }
    epochState = readEpochFile(dir); if (!hooks.onPromoted) { role = "primary"; promoting = null; }
    auditNow("ha.promote", { epoch: r.epoch, fromEpoch: r.from, logsReset: r.logsReset, actor: actor === "cli" ? "cli" : undefined });
    log("warn", "promoted to primary", { epoch: r.epoch });
    if (store) store.secrets = null; // read the replicated secrets afresh
    setImmediate(() => { try { if (hooks.onPromoted) hooks.onPromoted(r); else startPrimary(); } catch (e) { log("error", "after promotion", { err: String(e && e.message) }); } });
    return r;
  }
  /** A promotion's lease: the witness's grant with takeover → the epoch; refused → recorded and thrown (409 / 503). */
  async function takeLease() {
    const r = await acquireForPromotion(dir, lease);
    if (r.granted) return r.epoch;
    const code = r.code;
    try { writeEpochFile(dir, Object.assign({}, readEpochFile(dir), { promoteRefused: { at: clock().toISOString(), code, retryAfterMs: r.retryAfterMs } })); } catch (e) { /* the answer says it */ }
    log("error", "promotion refused by the witness", { code, epoch: r.epoch, retryAfterMs: r.retryAfterMs });
    alert("promote_refused", { code });
    auditNow("ha.promote", { result: "fail", reason: code });
    throw code === "lease_held"
      ? new HttpError(409, PROMOTE_REFUSED.lease_held, { code, retryAfterMs: r.retryAfterMs })
      : new HttpError(503, PROMOTE_REFUSED.witness_unreachable, { code });
  }
  // mutate:end ha-lease
  function startPrimary() {
    // the safety-net scan walks the whole data directory: only for a standby (a cluster node without one reports every write)
    if (replicaOn && !feed) feed = createFeed(dir, { epoch: epochState.epoch, instance, max: config.replicaRing, scanMs: config.replicaToken || !config.cluster ? config.replicaScanMs : 0, logger });
    if (lease && !leaseTimer) { leaseTimer = setInterval(() => { leaseTick().catch(() => {}); }, Math.max(200, Math.floor(lease.ttlMs / 3))); if (leaseTimer.unref) leaseTimer.unref(); }
    if (config.peer && !peerTimer) { peerTimer = setInterval(() => { checkPeer().catch(() => {}); }, config.peerCheckMs > 0 ? config.peerCheckMs : 15000); if (peerTimer.unref) peerTimer.unref(); }
  }

  /** Begin: a primary opens its feed and checks its peer (first check awaited, ≤ 5 s); a standby starts pulling.
   * hooks: {onPromoted(result), onFenced()}. */
  async function start(h = {}) {
    hooks = h || {};
    if (role === "primary") { startPrimary(); await Promise.all([checkPeer(), leaseTick(true)]); } // independent: a dead peer's 5 s time-out no longer delays the lease
    else if (role === "standby") {
      if (!config.replicaFrom || !config.replicaToken) { alert("not_configured"); log("error", "standby without TRELLIS_SYNC_REPLICA_FROM and TRELLIS_SYNC_REPLICA_TOKEN: nothing is replicated"); return; }
      const { createPuller } = require("./replica-pull");
      puller = createPuller({ dataDir: dir, from: config.replicaFrom, token: config.replicaToken, logger, reconcileMs: config.replicaReconcileMs, maxFileBytes: Math.max(config.maxAttachment || 0, config.maxDataBytes || 0, config.maxBody || 0) * 2 || 0,
        ownEpoch: () => epochState.epoch,
        setEpoch: e => { if (e > epochState.epoch) { writeEpochFile(dir, Object.assign({}, readEpochFile(dir), { epoch: e })); epochState = readEpochFile(dir); } },
        onAlert: (code, f) => { alert(code, f); log("error", "replication alert: " + code, f); } });
      puller.start();
    }
  }
  // mutate:begin ha-lease
  function stop() {
    if (puller) { puller.stop(); puller = null; } if (feed) { feed.close(); feed = null; } clearInterval(peerTimer); peerTimer = null;
    clearInterval(leaseTimer); leaseTimer = null; clearTimeout(expiryTimer); expiryTimer = null;
    // a planned stop: the standby needn't wait. Not while a promotion restarts the app in place (server.js): the fresh app
    // takes the lease under the same holder id, and a release reaching the witness after its acquire would end its lease
    if (lease && lease.valid() && !promoting) lease.release(epochState.epoch).catch(() => {});
  }
  // mutate:end ha-lease
  /** What the admin page and an admin's /v1/health show. */
  function view() {
    const out = { role, epoch: epochState.epoch, instance, replicaApi: replicaOn && role === "primary", promotedAt: epochState.promotedAt || null, fenced: epochState.fenced || null, alerts: alerts.slice(0, 10) };
    if (feed) out.feed = feed.stats();
    if (puller) out.replica = puller.status();
    if (config.peer) out.peer = Object.assign({}, peerState, { url: undefined, configured: true });
    if (lease) out.lease = Object.assign({ configured: true }, lease.state());
    return out;
  }
  return {
    role: () => role, epoch: () => epochState.epoch, fenced: () => role === "fenced", writable, lease, leaseTick, instance,
    gate, readyAnswer, readyRoute, healthFields, replicaRoute, wrapAudit, minEpoch, view, promote, fence, checkPeer, start, stop,
    get puller() { return puller; }, get feed() { return feed; },
  };
}

/** The `promote` command: trellis-sync-server promote [--data DIR] → exit code. A running server on DIR is asked (SIGUSR2)
 * and watched for up to 15 s (a witness's refusal, recorded as promoteRefused, ends it with 1); otherwise the data directory
 * is promoted on disk for the next start — with TRELLIS_SYNC_WITNESS_URL only once the witness grants the lease (taken
 * with takeover, then released at once: the new epoch already supersedes the old primary). */
async function main(argv, env = process.env, out = console) {
  const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const dataDir = path.resolve(opt("--data") || opt("--data-dir") || env.TRELLIS_SYNC_DATA_DIR || "./data");
  if (!fs.existsSync(dataDir)) { out.error(`no data directory at ${dataDir}`); return 1; }
  const before = readEpochFile(dataDir);
  if (before.role === "primary" && !before.fenced) { out.log(`${dataDir} is already the primary (epoch ${before.epoch})`); return 0; }
  const live = require("./backup").liveServer(dataDir);
  if (live) {
    const t0 = Date.now() - 1000;
    try { process.kill(live.pid, "SIGUSR2"); } catch (e) { out.error(`could not signal the running server (process ${live.pid}): ${e.message}`); return 1; }
    for (let i = 0; i < 150; i++) {
      await new Promise(r => setTimeout(r, 100));
      const e = readEpochFile(dataDir);
      if (e.role === "primary" && !e.fenced && e.epoch > before.epoch) { out.log(`promoted: the running server (process ${live.pid}) is now the primary, epoch ${e.epoch}`); return 0; }
      if (e.promoteRefused && Date.parse(e.promoteRefused.at) >= t0) { out.error(PROMOTE_REFUSED[e.promoteRefused.code] || PROMOTE_REFUSED.witness_unreachable); return 1; }
    }
    out.error("the running server did not confirm the promotion in 15 s; check its log"); return 1;
  }
  const w = require("./config").witnessClientConfig(env);
  let granted = 0, lease = null;
  if (w.witnessUrl) {
    lease = createLeaseClient({ url: w.witnessUrl, token: w.witnessToken, ttlMs: w.witnessLeaseMs, holder: crypto.randomBytes(12).toString("base64url") });
    const g = await acquireForPromotion(dataDir, lease);
    if (!g.granted) { out.error(PROMOTE_REFUSED[g.code]); return 1; }
    granted = g.epoch;
  }
  const r = promoteDir(dataDir, { epoch: granted });
  if (lease) await lease.release(r.epoch).catch(() => null); // the server, once started, asks for it under its own id
  try { require("./audit-log").createAudit({ dataDir })("ha.promote", { actor: "cli", epoch: r.epoch, fromEpoch: r.from, logsReset: r.logsReset }); } catch (e) { /* the log line is enough */ }
  out.log(`promoted ${dataDir} to primary (epoch ${r.epoch}); start the server (set TRELLIS_SYNC_ROLE=primary or leave it unset) and point clients or DNS at it`);
  return 0;
}

module.exports = { createHa, readEpochFile, writeEpochFile, readReplicaFile, promoteDir, promoteFrom, acquireForPromotion, markStandby, effectiveRole, markDeltaLogs, main, EPOCH_FILE, REPLICA_FILE, LOCAL_ADMIN };
