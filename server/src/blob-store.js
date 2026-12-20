"use strict";
/**
 * Blob store for large attachments (prefix w10d, with src/event-stream.js; app side: app/js/tasks/attachments-server.js).
 * Node built-ins only. Split out of src/w10-data.js (clean code audit EXT-03 step 3); src/event-stream.js creates it and
 * routes PUT /v1/attachments/blobs/<hash> here.
 *
 * PUT /v1/attachments/blobs/<sha256 hex> stores a file under its own SHA-256 (FULL-TICKTICK 37 / FULL-OMNIFOCUS 36). The
 * body must hash to the name (422 otherwise); a blob that already exists is not uploaded again ({dedup:true}, the body is
 * discarded). Limits: the attachment limit per file (TRELLIS_SYNC_MAX_ATTACHMENT_BYTES, 413) and the namespace's storage
 * budget (src/quota.js) or, without a quota object, a per-namespace total for blobs (TRELLIS_SYNC_BLOB_QUOTA_BYTES,
 * default 2 GB, 507). GET / HEAD / DELETE and the orphan cleanup are the ordinary attachment routes.
 * API: createBlobStore({store, config, env, quota}) → {put(req, res, ns, hash, send)}.
 * Tests: server/test/event-stream-blobs.test.js (blobs), server/test/inbound-routes.test.js.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { HttpError } = require("./http-util");
const { requestGuard } = require("./security");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)

const HASH_RE = /^[0-9a-f]{64}$/;
const GB = 1024 * 1024 * 1024;

/** The blob store of one server. quota: src/quota.js (one storage budget for all of attachments/), or null. */
function createBlobStore({ store, config, env = process.env, quota = null }) {
  const blobQuota = () => { const v = Number(config.blobQuotaBytes != null ? config.blobQuotaBytes : env.TRELLIS_SYNC_BLOB_QUOTA_BYTES); return Number.isFinite(v) && v > 0 ? v : 2 * GB; };
  async function dirSize(dir) {
    let sum = 0; let list = [];
    try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { if (e.code === "ENOENT") return 0; throw e; }
    for (const d of list) if (d.isFile() && !d.name.endsWith(".tmp")) { try { sum += (await fsp.stat(path.join(dir, d.name))).size; } catch (e) { /* gone */ } }
    return sum;
  }
  /** PUT one blob named hash (see the header). */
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
    await store.withLock(lockKey("ns", ns), async () => { replaced = 0; try { replaced = (await fsp.stat(full)).size; } catch (e) { /* new */ } await fsp.rename(tmp, full); });
    require("./ha-feed").noteWrite(full); // replication (package n-ha)
    if (held) await held.commit(size, replaced);
    return send(res, 201, { ok: true, dedup: false, path: "blobs/" + hash, size });
    } catch (e) { if (held) await held.release(); throw e; }
  }

  return { put: blobPut };
}

module.exports = { createBlobStore };
