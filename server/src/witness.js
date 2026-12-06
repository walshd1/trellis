"use strict";
/**
 * The witness: an optional third party that grants the write lease of a primary / standby pair, so a network partition
 * can't leave both servers taking writes (docs/OPERATIONS.md "High availability (warm standby)" → "Witness";
 * docs/SECURITY-MODEL.md §4 "Replication and failover"). Node built-ins only.
 *
 * Witness side: `trellis-sync-server witness` (TRELLIS_WITNESS_PORT, default 8789; TRELLIS_WITNESS_HOST; state in
 * TRELLIS_WITNESS_DATA_DIR/witness.json). It holds one lease: {epoch, holder, expiry}. POST /witness/lease with
 * Authorization: Bearer TRELLIS_SYNC_WITNESS_TOKEN and {op, holder, epoch, ttlMs, takeover?} answers 200 {granted: true,
 * epoch, ttlMs} or 200 {granted: false, code, epoch, retryAfterMs?}:
 * - acquire (a primary at start, or after its lease lapsed): granted when nobody else holds a live lease and the witness's
 *   epoch is not above the caller's (else code "superseded": another server was promoted since; the caller fences itself).
 *   A live lease of another holder answers code "held".
 * - acquire with takeover (a promotion): granted only when no other holder has a live lease (code "held" otherwise, so a
 *   standby cannot be promoted while the old primary still holds it); the epoch becomes max(witness epoch + 1, the
 *   caller's) — strictly above every epoch the witness ever granted, so the old primary's next renewal is "superseded".
 * - renew: granted when the caller is the holder at that epoch (even after expiry: nobody else took it meanwhile).
 * - release: the holder ends its lease at once (a planned stop), keeping holder and epoch, so a promotion needs no wait.
 * The epoch only grows. The state ({epoch, holder, ttlMs, released}) is written atomically when holder or epoch changes;
 * after a witness restart the last holder's lease counts as live for one more ttl (the witness forgot when it was renewed).
 * Expiry is measured on the witness's monotonic clock from the moment it handles the request. ttlMs is clamped to 1 s – 2 min.
 * Wrong tokens count per address (20 per 15 minutes, then 429); plain http only from a loopback address, over TLS, or
 * with TRELLIS_SYNC_REPLICA_ALLOW_HTTP=1. GET /health → {ok, component: "witness"}; GET /witness/status (token) →
 * the lease (holder shortened to 8 characters).
 *
 * Holder side: createLeaseClient({url, token, ttlMs, holder, now, request}) → {acquire({minEpoch, takeover}), renew(epoch),
 * release(epoch) (final: later grants are ignored), valid(), epoch(), remainingMs(), state()}. Clock-skew safety: the holder counts its lease from the
 * moment it SENT the request (before the witness received it) and for only HOLDER_FRACTION (0.8) of the ttl, on its own
 * monotonic clock, so it stops writing before the witness can grant the lease to anyone else, even when the two clocks
 * run up to 20 % apart in rate. A denial ends the lease at once; a request that fails leaves it to lapse on its own.
 *
 * API: createWitness({token, dataDir, allowHttp, now, logger}) → {server, handle(req, res), decide(body), state(), start(port,
 * host), stop()}; createLeaseClient(opts); witnessConfig(env); runWitness(env, logger); HOLDER_FRACTION.
 * Tests: test/n-ha-witness.test.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { performance } = require("node:perf_hooks");
const { safeJsonParse, safeEqual, createLimiter } = require("./security");

const STATE_FILE = "witness.json";
const MIN_TTL = 1000, MAX_TTL = 120000;
const HOLDER_RE = /^[A-Za-z0-9_-]{8,64}$/;
const HOLDER_FRACTION = 0.8;
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;
const mono = () => performance.now();

/** The witness process's settings from the environment (throws on a fatal misconfiguration). */
function witnessConfig(env = process.env) {
  const token = String(env.TRELLIS_SYNC_WITNESS_TOKEN || "").trim();
  if (token.length < 32 || token.length > 512 || /\s/.test(token)) throw new Error("TRELLIS_SYNC_WITNESS_TOKEN must be 32 to 512 characters without spaces");
  const port = Number(env.TRELLIS_WITNESS_PORT || 8789);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("TRELLIS_WITNESS_PORT must be a port number");
  return { token, port, host: env.TRELLIS_WITNESS_HOST || "0.0.0.0", dataDir: path.resolve(env.TRELLIS_WITNESS_DATA_DIR || "./witness-data"), allowHttp: env.TRELLIS_SYNC_REPLICA_ALLOW_HTTP === "1" };
}

/** Write a file atomically and durably (temporary file, fsync, rename; mode 0600). */
function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  const fd = fs.openSync(tmp, "w", 0o600);
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

/** The witness (see the header). now() is a monotonic clock in ms (injectable for tests). */
function createWitness({ token, dataDir, allowHttp = false, now = mono, logger = null }) {
  if (!token || token.length < 32) throw new Error("the witness needs a token of 32+ characters");
  const log = (lvl, msg, f) => { try { if (logger) logger[lvl](msg, f || {}); } catch (e) { /* never */ } };
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, STATE_FILE);
  const W = { epoch: 0, holder: null, ttlMs: MAX_TTL, expiresAt: 0 };
  try {
    const j = safeJsonParse(fs.readFileSync(file, "utf8"));
    if (j && Number.isSafeInteger(j.epoch) && j.epoch >= 0) W.epoch = j.epoch;
    if (j && typeof j.holder === "string" && HOLDER_RE.test(j.holder)) W.holder = j.holder;
    if (j && Number.isSafeInteger(j.ttlMs)) W.ttlMs = Math.min(MAX_TTL, Math.max(MIN_TTL, j.ttlMs));
    // the last holder's lease may still run: count it as live for one more ttl unless it was released
    if (W.holder && !j.released) W.expiresAt = now() + W.ttlMs;
  } catch (e) { if (e.code !== "ENOENT") log("warn", "witness.json unreadable; starting empty", { err: String(e.message).slice(0, 200) }); }
  const save = () => writeAtomic(file, JSON.stringify({ v: 1, epoch: W.epoch, holder: W.holder, ttlMs: W.ttlMs, released: W.expiresAt === 0 }));
  const fails = createLimiter(15 * 60 * 1000, 20);

  /** One lease operation (see the header) → the answer body. Throws a 400 error on a malformed request. */
  function decide(b) {
    const op = b && b.op, holder = String(b && b.holder || ""), epoch = Number(b && b.epoch);
    if (!["acquire", "renew", "release"].includes(op) || !HOLDER_RE.test(holder) || !Number.isSafeInteger(epoch) || epoch < 0) throw Object.assign(new Error("send {op: acquire | renew | release, holder, epoch}"), { status: 400 });
    const ttl = Math.min(MAX_TTL, Math.max(MIN_TTL, Math.floor(Number(b.ttlMs) || 10000)));
    const t = now(); const live = !!W.holder && W.expiresAt > t; const mine = W.holder === holder;
    const deny = code => Object.assign({ granted: false, code, epoch: W.epoch }, code === "held" ? { retryAfterMs: Math.max(0, Math.ceil(W.expiresAt - t)) } : {});
    const grant = (e, why) => {
      const changed = W.epoch !== e || W.holder !== holder || W.ttlMs !== ttl || W.expiresAt === 0;
      W.epoch = e; W.holder = holder; W.ttlMs = ttl; W.expiresAt = t + ttl;
      if (changed) { save(); if (why) log("warn", "witness: lease granted", { holder: holder.slice(0, 8), epoch: e, why }); }
      return { granted: true, epoch: e, ttlMs: ttl };
    };
    if (op === "release") {
      if (mine && W.epoch === epoch && W.expiresAt !== 0) { W.expiresAt = 0; save(); log("info", "witness: lease released", { holder: holder.slice(0, 8), epoch }); }
      return { released: mine && W.epoch === epoch, epoch: W.epoch };
    }
    if (op === "renew") {
      if (mine && W.epoch === epoch) return grant(epoch, null);
      return deny(W.epoch > epoch ? "superseded" : live ? "held" : "not_holder");
    }
    // acquire
    if (live && !mine) return deny("held");
    if (b.takeover === true) return grant(mine && live ? Math.max(W.epoch, epoch) : Math.max(W.epoch + 1, epoch), "takeover");
    if (W.epoch > epoch) return deny("superseded");
    return grant(epoch, mine ? null : "acquire");
  }

  const send = (res, status, obj, headers = {}) => { const body = Buffer.from(JSON.stringify(obj)); res.writeHead(status, Object.assign({ "Content-Type": "application/json; charset=utf-8", "Content-Length": String(body.length), "Cache-Control": "no-store" }, headers)); res.end(body); };
  const readBody = req => new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on("data", c => { size += c.length; if (size > 4096) { reject(Object.assign(new Error("body too large"), { status: 413 })); req.destroy(); return; } chunks.push(c); });
    req.on("end", () => { try { resolve(safeJsonParse(Buffer.concat(chunks).toString("utf8") || "{}", { maxDepth: 4 }) || {}); } catch (e) { reject(Object.assign(new Error("invalid JSON"), { status: 400 })); } });
    req.on("error", reject);
  });
  /** The request handler: /health, /witness/lease, /witness/status (see the header). */
  async function handle(req, res) {
    const p = new URL(req.url || "/", "http://witness").pathname;
    if (p === "/health") return send(res, 200, { ok: true, component: "witness" });
    if (p !== "/witness/lease" && p !== "/witness/status") return send(res, 404, { error: "not found" });
    const ip = String(req.socket.remoteAddress || "unknown");
    if (!req.socket.encrypted && !allowHttp && !LOOPBACK.test(ip)) return send(res, 403, { error: "the witness needs https (or a loopback address, or TRELLIS_SYNC_REPLICA_ALLOW_HTTP=1 on a trusted network)", code: "https_required" });
    if (fails.over(ip)) return send(res, 429, { error: "too many wrong witness tokens" }, { "Retry-After": "60" });
    const m = /^Bearer\s+(\S{32,512})\s*$/.exec(req.headers.authorization || "");
    if (!m || !safeEqual(m[1], token)) { fails.hit(ip); log("warn", "witness: wrong or missing token", { ip }); return send(res, 401, { error: "missing or invalid witness token" }, { "WWW-Authenticate": 'Bearer realm="trellis-witness"' }); }
    if (p === "/witness/status" && req.method === "GET") return send(res, 200, state());
    if (p === "/witness/lease" && req.method === "POST") return send(res, 200, decide(await readBody(req)));
    return send(res, 405, { error: "method not allowed" });
  }
  /** The lease as the status route shows it. */
  function state() { const t = now(); return { epoch: W.epoch, holder: W.holder ? W.holder.slice(0, 8) : null, live: !!W.holder && W.expiresAt > t, remainingMs: Math.max(0, Math.ceil(W.expiresAt - t)), ttlMs: W.ttlMs }; }
  const server = http.createServer((req, res) => { handle(req, res).catch(e => { if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : "internal error" }); }); });
  server.requestTimeout = 10000;
  return {
    server, handle, decide, state,
    start(port = 0, host = "127.0.0.1") { return new Promise((r, j) => { server.once("error", j); server.listen(port, host, () => { server.off("error", j); r(server.address().port); }); }); },
    stop() { return new Promise(r => { server.close(() => r()); if (server.closeAllConnections) server.closeAllConnections(); }); },
  };
}

/**
 * The holder's side (see the header). request(body) → the witness's answer body (default: POST url/witness/lease);
 * now() a monotonic clock in ms. The lease counts as valid until sentAt + HOLDER_FRACTION × ttl of the last grant.
 */
function createLeaseClient({ url, token, ttlMs = 10000, holder, now = mono, request = null, timeoutMs = 0 }) {
  if (!HOLDER_RE.test(String(holder || ""))) throw new Error("bad lease holder id");
  const ttl = Math.min(MAX_TTL, Math.max(MIN_TTL, ttlMs));
  const to = timeoutMs > 0 ? timeoutMs : Math.max(500, Math.min(5000, Math.floor(ttl / 2)));
  const ask = request || (async body => {
    const r = await fetch(url.replace(/\/+$/, "") + "/witness/lease", { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(to) });
    const j = await r.json().catch(() => null);
    if (r.status !== 200 || !j || typeof j !== "object") throw new Error("the witness answered " + r.status);
    return j;
  });
  const st = { epoch: null, validUntil: 0, lastOkAt: null, lastError: null, lastCode: null, released: false };
  /** Send one operation; a grant extends the lease from the send time, a denial ends it, a failure leaves it alone. */
  async function op(body) {
    const sent = now();
    let r;
    try { r = await ask(Object.assign({ holder, ttlMs: ttl }, body)); }
    catch (e) { st.lastError = String(e && (e.name === "TimeoutError" ? "timeout" : e.message) || "unreachable").slice(0, 120); throw e; }
    st.lastError = null; st.lastOkAt = Date.now(); st.lastCode = r.granted ? null : String(r.code || "denied").slice(0, 20);
    if (r.granted === true && Number.isSafeInteger(r.epoch) && !st.released) {
      const granted = Math.min(ttl, Number.isSafeInteger(r.ttlMs) ? r.ttlMs : ttl);
      st.epoch = r.epoch; st.validUntil = sent + Math.floor(granted * HOLDER_FRACTION);
    } else if (body.op !== "release") st.validUntil = 0;
    return r;
  }
  return {
    holder, ttlMs: ttl,
    acquire: ({ minEpoch = 0, takeover = false } = {}) => op({ op: "acquire", epoch: minEpoch, takeover }),
    renew: epoch => op({ op: "renew", epoch }),
    /** End the lease: stop counting it first, then tell the witness (best effort). */
    release: epoch => { st.validUntil = 0; st.released = true; return op({ op: "release", epoch }); },
    valid: () => now() < st.validUntil,
    epoch: () => st.epoch,
    remainingMs: () => Math.max(0, Math.floor(st.validUntil - now())),
    state: () => ({ held: now() < st.validUntil, epoch: st.epoch, remainingMs: Math.max(0, Math.floor(st.validUntil - now())), ttlMs: ttl, lastOkAt: st.lastOkAt ? new Date(st.lastOkAt).toISOString() : null, lastError: st.lastError, lastDenied: st.lastCode }),
  };
}

/** `trellis-sync-server witness`: run the witness until SIGTERM / SIGINT. */
async function runWitness(env, logger) {
  const cfg = witnessConfig(env);
  const w = createWitness({ token: cfg.token, dataDir: cfg.dataDir, allowHttp: cfg.allowHttp, logger });
  const port = await w.start(cfg.port, cfg.host);
  logger.info("witness listening", { port, host: cfg.host, dataDir: cfg.dataDir, epoch: w.state().epoch });
  const stop = () => { w.stop().then(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on("SIGTERM", stop); process.on("SIGINT", stop);
  return w;
}

module.exports = { createWitness, createLeaseClient, witnessConfig, runWitness, HOLDER_FRACTION, STATE_FILE };
