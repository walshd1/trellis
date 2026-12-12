"use strict";
/**
 * Wave 10 data features of the sync server (prefix w10d; app side: app/js/sync/live-push.js, app/js/tasks/attachments-server.js). Node built-ins only.
 *
 *  1. Push channel (FULL-SUPERPROD SP-X05): GET /v1/events is a Server-Sent Events stream per namespace.
 *       event: hello     {device, presence:[…], at, last}          once, on connect; last = {by, at} of the latest "changed"
 *                                                                  (or write while no stream was open; null: none since the
 *                                                                  server started), so a device that reconnects knows
 *                                                                  whether it missed a change
 *       event: changed   {by, at, enc}                             the stored data changed (snapshot PUT, REST, MCP,
 *                                                                  capture, e-mail in, task sources…); `by` = the device
 *                                                                  that wrote it (X-Trellis-Device header or the
 *                                                                  snapshot's deviceId), null for server-side changes
 *       event: presence  {device, deviceName, on, taskId, since, at} a device started / stopped tracking
 *     A plain snapshot PUT that leaves tasks, projects, pages, settings and tombstones as they were sends no "changed"
 *     (content hash), so devices answering a nudge with a sync do not nudge each other forever. Encrypted data can't be
 *     compared; those nudges carry enc:true and the app rate-limits them. A ": ping" comment every 25 s keeps proxies
 *     from closing the stream. At most 32 streams per namespace and 1000 in all (503 beyond).
 *     POST /v1/presence {on, taskId, since, deviceName} publishes this device's tracking state (kept in memory 18 h);
 *     GET /v1/presence lists it. Server-config tokens only (API tokens are refused by the scope check).
 *  2. Blob store for large attachments (FULL-TICKTICK 37 / FULL-OMNIFOCUS 36): PUT /v1/attachments/blobs/<sha256 hex>
 *     stores a file under its own SHA-256. The body must hash to the name (422 otherwise); a blob that already exists is
 *     not uploaded again ({dedup:true}, the body is discarded). Limits: the attachment limit per file
 *     (TRELLIS_SYNC_MAX_ATTACHMENT_BYTES, 413) and a per-namespace total for blobs (TRELLIS_SYNC_BLOB_QUOTA_BYTES,
 *     default 2 GB, 507). GET / HEAD / DELETE and the orphan cleanup are the ordinary attachment routes.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { HttpError } = require("./http-util");
const { requestGuard, requestContext } = require("./security");

const ENC_FORMAT = "trellis-sync-enc";
const HASH_RE = /^[0-9a-f]{64}$/;
const DEV_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const PRESENCE_TTL_MS = 18 * 3600e3;
const MAX_PER_NS = 32, MAX_TOTAL = 1000, PING_MS = 25000; // MAX_TOTAL: the default of TRELLIS_SYNC_EVENTS_MAX
const GB = 1024 * 1024 * 1024;

function contentHash(snap) {
  if (!snap || typeof snap !== "object") return "none";
  if (snap.format === ENC_FORMAT) return null; // can't compare encrypted data
  const pick = { tasks: snap.tasks || {}, projects: snap.projects || {}, pages: snap.pages || {}, settings: snap.settings || {}, tombstones: snap.tombstones || {}, settingsTombstones: snap.settingsTombstones || {} };
  return crypto.createHash("sha256").update(JSON.stringify(pick)).digest("hex");
}
const cleanDev = v => (typeof v === "string" && DEV_RE.test(v) ? v : null);

function createW10Data({ service, store, config, clock = () => new Date(), logger = null, env = process.env, quota = null }) {
  const blobQuota = () => { const v = Number(config.blobQuotaBytes != null ? config.blobQuotaBytes : env.TRELLIS_SYNC_BLOB_QUOTA_BYTES); return Number.isFinite(v) && v > 0 ? v : 2 * GB; };
  const subs = new Map(); // ns -> Set<{res, device, via}>
  // open event streams per process (TRELLIS_SYNC_EVENTS_MAX; docs/CAPACITY.md sizes a cluster node for 10 000 or more)
  const maxTotal = (() => { const v = Number(config.eventsMax != null ? config.eventsMax : env.TRELLIS_SYNC_EVENTS_MAX); return Number.isInteger(v) && v > 0 ? v : MAX_TOTAL; })();
  let pinger = null; // one keep-alive timer for every open stream (o-scale: a timer per stream cost memory and wake-ups at 10k streams)
  const presence = new Map(); // ns -> Map(device -> entry)
  const hashes = new Map(); // ns -> last content hash
  const pending = new Map(); // ns -> {timer, by:Set}
  let total = 0, seq = 0;
  const now = () => clock().getTime();
  const lastWrite = new Map(); // ns → {by, at}: the latest change announced, or a write made while no stream was open
  /* other listeners of the same nudges (src/live.js: a shared space's live streams): {has(ns), changed(ns, {by, member, at, enc})} */
  const watchers = [];
  const watched = ns => subs.has(ns) || watchers.some(w => w.has(ns));

  /* ---------- events ---------- */
  function write(sub, event, data) {
    try { sub.res.write(`id: ${++seq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch (e) { /* closed */ }
  }
  function broadcast(ns, event, data, exceptDevice = null) {
    const set = subs.get(ns); if (!set) return 0; let n = 0;
    for (const s of set) { if (exceptDevice && s.device === exceptDevice) continue; write(s, event, data); n++; }
    return n;
  }
  function livePresence(ns) {
    const m = presence.get(ns); if (!m) return [];
    const t = now(); for (const [k, v] of m) if (t - v.at > PRESENCE_TTL_MS) m.delete(k);
    return [...m.values()];
  }
  async function currentHash(ns) {
    try { const { snapshot } = await service.getData(ns); return contentHash(snapshot); } catch (e) { return undefined; }
  }
  /** Called after anything that may have changed the stored data. Coalesces bursts (100 ms) and drops no-op writes. */
  function dataTouched(ns, by) {
    let p = pending.get(ns);
    if (!p) { p = { by: new Set(), members: new Set() }; pending.set(ns, p); p.timer = setTimeout(() => { flush(ns).catch(e => { if (logger) logger.warn("change nudge failed", { err: String(e && e.message || e).slice(0, 200) }); }); }, 100); if (p.timer.unref) p.timer.unref(); }
    p.by.add(by || "");
    const c = requestContext.getStore(); p.members.add(c && typeof c.member === "string" ? c.member : ""); // a shared space's member (src/spaces.js authorize)
  }
  async function flush(ns) {
    const p = pending.get(ns); pending.delete(ns); if (!p) return;
    const h = await currentHash(ns); if (h === undefined) return;
    const prev = hashes.get(ns);
    if (h !== null) { hashes.set(ns, h); if (prev === h) return; }
    const by = p.by.size === 1 ? [...p.by][0] || null : null;
    const at = now();
    broadcast(ns, "changed", { by, at, enc: h === null });
    lastWrite.set(ns, { by, at }); // the same time as the event, so a device that heard it does not catch up again
    const member = p.members.size === 1 ? [...p.members][0] || null : null;
    for (const w of watchers) { try { if (w.has(ns)) w.changed(ns, { by, member, at, enc: h === null }); } catch (e) { /* a listener never fails the nudge */ } }
  }
  /* every write path of the service nudges the subscribed devices (the snapshot PUT names its device) */
  for (const name of ["putData", "mutate", "capture", "emailIn", "formIn", "delta"]) { // test/write-hooks.test.js: every write path
    const f = service[name]; if (typeof f !== "function") continue;
    service[name] = async function (ns, ...args) {
      const r = await f.call(this, ns, ...args);
      try {
        if (name === "delta" && !(r && r.changed)) return r; // a delta pull (or a resend) changed nothing: no nudge, no hash read
        const by = name === "putData" ? cleanDev((args[1] && args[1].device) || (args[0] && args[0].deviceId)) : name === "delta" ? cleanDev((args[1] && args[1].device) || (args[0] && args[0].device)) : null;
        // with no stream open nobody hears of the write: keep it for the hello of the next stream (the reconnect catch-up)
        if (watched(ns)) dataTouched(ns, by); else { hashes.delete(ns); lastWrite.set(ns, { by: by || null, at: now() }); }
      } catch (e) { /* never fail the write */ }
      return r;
    };
  }

  /** Start the shared keep-alive timer: every PING_MS, a comment line on every open stream (stopped when none is open). */
  function startPinger() {
    if (pinger) return;
    pinger = setInterval(() => { for (const set of subs.values()) for (const sub of set) { try { sub.res.write(`: ping\n\n`); } catch (e) { /* closed */ } } }, PING_MS);
    if (pinger.unref) pinger.unref();
  }
  function openStream(req, res, ns, q, via = null) {
    const set = subs.get(ns) || new Set();
    if (set.size >= MAX_PER_NS || total >= maxTotal) throw new HttpError(503, "too many open event streams", { retryAfterMs: 30000 });
    const device = cleanDev(q.device) || cleanDev(req.headers["x-trellis-device"]);
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no", Connection: "keep-alive" });
    if (res.socket && res.socket.setNoDelay) res.socket.setNoDelay(true);
    const sub = { res, device, via };
    set.add(sub); subs.set(ns, set); total++;
    res.write(`retry: 5000\n\n`);
    write(sub, "hello", { device, presence: livePresence(ns), at: now(), last: lastWrite.get(ns) || null });
    if (!hashes.has(ns)) currentHash(ns).then(h => { if (h !== undefined && h !== null && !hashes.has(ns)) hashes.set(ns, h); });
    startPinger();
    let done = false;
    const end = () => { if (done) return; done = true; set.delete(sub); total--; if (!set.size) subs.delete(ns); if (!total && pinger) { clearInterval(pinger); pinger = null; } };
    req.on("close", end); res.on("close", end); res.on("error", end);
  }

  async function presencePost(req, res, ns, readJson, send) {
    const b = await readJson(req, 16 * 1024);
    const device = cleanDev(req.headers["x-trellis-device"]) || cleanDev(b && b.device);
    if (!device) throw new HttpError(400, "send the device id (X-Trellis-Device header or `device`)");
    const e = { device, deviceName: String((b && b.deviceName) || "").slice(0, 80), on: !!(b && b.on), taskId: b && typeof b.taskId === "string" ? b.taskId.slice(0, 80) : null, since: Number.isFinite(+(b && b.since)) ? +b.since : null, at: now() };
    const m = presence.get(ns) || new Map(); m.set(device, e); presence.set(ns, m);
    const n = broadcast(ns, "presence", e, device);
    return send(res, 200, { ok: true, delivered: n });
  }

  /* ---------- blob store ---------- */
  async function dirSize(dir) {
    let sum = 0; let list = [];
    try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { if (e.code === "ENOENT") return 0; throw e; }
    for (const d of list) if (d.isFile() && !d.name.endsWith(".tmp")) { try { sum += (await fsp.stat(path.join(dir, d.name))).size; } catch (e) { /* gone */ } }
    return sum;
  }
  async function blobPut(req, res, ns, hash, send) {
    if (!HASH_RE.test(hash)) { req.resume(); throw new HttpError(400, "a blob is named by the SHA-256 of its content (64 lowercase hex characters)"); }
    const dir = path.join(path.resolve(store.attachmentsDir(ns)), "blobs");
    const full = path.join(dir, hash);
    try { const st = await fsp.stat(full); if (st.isFile()) { req.resume(); return send(res, 200, { ok: true, dedup: true, path: "blobs/" + hash, size: st.size }); } } catch (e) { /* new */ }
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > config.maxAttachment) { req.resume(); throw new HttpError(413, "attachment too large", { limitBytes: config.maxAttachment }); }
    // one storage budget for all of attachments/ (src/quota.js, wave 11 SRV-01): the bytes are reserved under the
    // namespace's quota lock before streaming, so concurrent uploads can't pass it; without a quota object (older callers)
    // the blob-only limit below still applies
    let held = null, room;
    if (quota) { try { held = await quota.reserve(ns, Number.isFinite(declared) && declared >= 0 ? declared : config.maxAttachment); } catch (e) { req.resume(); throw e; } room = held.bytes; }
    else { const used = await dirSize(dir); room = blobQuota() - used; if (Number.isFinite(declared) && declared > room) { req.resume(); throw new HttpError(507, "the server's space for large attachments is full", { quotaBytes: blobQuota(), usedBytes: used }); } }
    try {
    await fsp.mkdir(dir, { recursive: true });
    const tmp = `${full}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    const sha = crypto.createHash("sha256");
    const size = await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(tmp, { mode: 0o600 });
      let n = 0, failed = false;
      const fail = e => { if (failed) return; failed = true; req.unpipe(out); out.destroy(); req.resume(); fsp.unlink(tmp).catch(() => {}); reject(e); };
      req.on("data", c => { n += c.length; sha.update(c); if (n > config.maxAttachment) fail(new HttpError(413, "attachment too large", { limitBytes: config.maxAttachment })); else if (n > room) fail(held ? new HttpError(413, "the upload is larger than its Content-Length") : new HttpError(507, "the server's space for large attachments is full", { quotaBytes: blobQuota() })); });
      req.on("error", fail); out.on("error", fail);
      out.on("finish", () => { if (!failed) resolve(n); });
      req.pipe(out);
    });
    const got = sha.digest("hex");
    if (got !== hash) { await fsp.unlink(tmp).catch(() => {}); throw new HttpError(422, "the content does not match its SHA-256 name", { sha256: got }); }
    try { await requestGuard(ns); } catch (e) { await fsp.unlink(tmp).catch(() => {}); throw e; } // shared spaces: a member removed meanwhile
    // a parallel upload of the same blob: the replaced size and the rename under the namespace lock, so each upload counts
    // exactly what it replaced (src/app.js attachment PUT does the same)
    let replaced = 0;
    await store.withLock("ns:" + ns, async () => { replaced = 0; try { replaced = (await fsp.stat(full)).size; } catch (e) { /* new */ } await fsp.rename(tmp, full); });
    require("./ha-feed").noteWrite(full); // replication (package n-ha)
    if (held) await held.commit(size, replaced);
    return send(res, 201, { ok: true, dedup: false, path: "blobs/" + hash, size });
    } catch (e) { if (held) await held.release(); throw e; }
  }

  /** v1 routes: events, presence, PUT attachments/blobs/<hash>. */
  async function route(req, res, { seg, M, ns, q, readJson, send, via = null }) {
    if (seg[0] === "events" && seg.length === 1) {
      if (M !== "GET") throw new HttpError(405, "method not allowed");
      return openStream(req, res, ns, q || {}, via);
    }
    if (seg[0] === "presence" && seg.length === 1) {
      if (M === "GET") return send(res, 200, { presence: livePresence(ns) });
      if (M === "POST") return presencePost(req, res, ns, readJson, send);
      throw new HttpError(405, "method not allowed");
    }
    if (seg[0] === "attachments" && seg[1] === "blobs" && seg.length === 3 && M === "PUT") return blobPut(req, res, ns, seg[2], send);
    throw new HttpError(404, "not found");
  }
  const handles = (seg, M) => seg[0] === "events" || seg[0] === "presence" || (seg[0] === "attachments" && seg[1] === "blobs" && seg.length === 3 && M === "PUT");

  /** Open streams would keep server.close() waiting forever: end them first. */
  function attach(server) {
    const c0 = server.close.bind(server);
    server.close = function (cb) { closeAll(); return c0(cb); };
    return server;
  }
  /** End ns's open event streams that were opened with a sign-in of kind via ("recovery": the phrase sign-in was turned
   * off or replaced, so a device signed in with the old words stops hearing about changes at once). */
  function endVia(ns, via) { const set = subs.get(ns); if (set) for (const s of [...set]) if (s.via === via) { try { s.res.end(); } catch (e) { /* closed */ } } }
  /** Send event to ns's open streams except those opened by the device sign-in exceptVia ("device:<id>": a removed device
   * hears nothing more). → the number of streams written. */
  function notify(ns, event, data, exceptVia = null) { const set = subs.get(ns); if (!set) return 0; let n = 0; for (const s of set) { if (exceptVia && s.via === exceptVia) continue; write(s, event, data); n++; } return n; }
  /** End every open stream (the server closes or drains, src/drain.js): each first gets a short retry hint and a
   *  `bye` event, so devices reconnect soon (to this server's successor, a standby or another proxy replica). */
  function closeAll() { for (const set of subs.values()) for (const s of [...set]) { try { s.res.write(`retry: 1000\n\n`); write(s, "bye", { reason: "shutdown", at: now() }); s.res.end(); } catch (e) { /* ignore */ } } }
  /** End every open event stream of ns (a cluster move: the devices reconnect through the proxy to the new node). */
  function endNs(ns) { const set = subs.get(ns); let n = 0; if (set) for (const s of [...set]) { try { s.res.write("retry: 1000\n\n"); s.res.end(); n++; } catch (e) { /* closed */ } } return n; }
  const stats = () => ({ streams: total, max: maxTotal, namespaces: subs.size }); // max: the effective stream cap (503 beyond)

  /** Another channel that wants the same "changed" nudges (after the same content-hash check): src/live.js. */
  const watch = w => { if (w && typeof w.has === "function" && typeof w.changed === "function") watchers.push(w); };

  return { route, handles, attach, closeAll, endVia, endNs, notify, stats, dataTouched, contentHash, watch };
}

module.exports = { createW10Data, contentHash };
