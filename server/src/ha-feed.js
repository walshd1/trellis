"use strict";
/**
 * The primary's change feed for warm-standby replication (package n-ha; docs/OPERATIONS.md "High availability (warm
 * standby)"; docs/SECURITY-MODEL.md §4 "Replication"). Node built-ins only, no other server module (store.js requires it).
 *
 * Every write the server makes in DATA_DIR reports the file here: store.js atomicWrite (data.json, delta logs, the secrets
 * file, devices, spaces, integrations, publish …), the audit log, the admin accounts, attachments, blobs, captured audio and
 * the server's own key files call noteWrite(absPath) after the file is in place; deletes call noteDelete(absPath) (a folder
 * removed with its contents is one entry). A feed registered for the data directory (createFeed, only while the replica API
 * is on) turns each into {seq, path, sha256, size} or {seq, path, deleted: true} in a bounded in-memory ring. seq rises by
 * one per entry; the feed also has the primary's epoch and a random instance id (new each start), so a standby that saw
 * another instance, or asks for a seq older than the ring keeps, is told to resync from the manifest. As a safety net for
 * writers that do not report (the host's command line, a writer added later) the feed also scans the data directory every
 * scanMs and reports files whose size, mtime or inode changed, and files that went away.
 *
 * Only "no such file" (ENOENT / ENOTDIR, isGone) makes an entry a delete: a file that is there but cannot be read now
 * (EMFILE, EIO …) is read again with a growing pause (the entries after it wait, so the standby lags but never removes a
 * file the primary has), and the manifest and the scan's walk fail rather than leave such a file out.
 *
 * What is never replicated (isExcluded): the process lock _server.lock, the standby's own state _replica.json, each node's
 * own _epoch.json, a standby's local admin sessions _admin-local.json, temporary files (*.tmp), folders moved aside by
 * restore or standby seeding (_before-*), and downloaded speech models (models/, like the backup tool).
 *
 * safeRel(rel) is the strict path check both sides use: relative, "/"-separated, no empty / "." / ".." segment, no
 * backslash, NUL or leading dot, at most 16 segments and 1024 characters, and not excluded. resolveInside(dataDir, rel)
 * then refuses any path whose real location is not exactly DATA_DIR/rel (a symlink anywhere on the way).
 *
 * API: noteWrite(abs), noteDelete(abs), createFeed(dataDir, {epoch, instance, max, scanMs, logger}) → feed {seq(),
 * since(seq, instance) → {resync} | {changes}, wait(seq, ms), manifest() (async iterator of {path, sha256, size}), close(),
 * stats()}, listFiles(dataDir) (the same walk), safeRel, resolveInside, isExcluded, hashFile, isGone. Tests: test/ha.test.js.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT_EXCLUDED = new Set(["_server.lock", "_replica.json", "_epoch.json", "_admin-local.json"]);
const SEG_RE = /^[A-Za-z0-9_@+=-][A-Za-z0-9._@+=-]{0,254}$/;
const feeds = new Map(); // real data dir → feed

/** Whether a relative path ("/"-separated) is never replicated (see the header). */
function isExcluded(rel) {
  const parts = String(rel).split("/");
  if (parts.length === 1 && ROOT_EXCLUDED.has(parts[0])) return true;
  if (parts[0].startsWith("_before-") || parts[0] === "models") return true;
  return parts[parts.length - 1].endsWith(".tmp");
}
/** The path if it is a safe, normalised, replicated relative path (see the header), else null. */
function safeRel(rel) {
  if (typeof rel !== "string" || !rel || rel.length > 1024 || /[\\\0]/.test(rel)) return null;
  const parts = rel.split("/");
  if (parts.length > 16 || parts.some(s => !SEG_RE.test(s) || s === "." || s === "..")) return null;
  return isExcluded(rel) ? null : rel;
}
/** The absolute path of a safe rel inside dataDir whose real location is exactly there (no symlink on the way), else null.
 * missingOk: a path that does not exist yet passes when its existing parent folders are real. */
function resolveInside(dataDir, rel, missingOk = false) {
  if (!safeRel(rel)) return null;
  let root; try { root = fs.realpathSync(dataDir); } catch (e) { return null; }
  const full = path.join(root, ...rel.split("/"));
  if (!full.startsWith(root + path.sep)) return null;
  // walk down: every existing component must be a real folder (or, last, a real file), never a symlink
  let at = root;
  const parts = rel.split("/");
  for (let i = 0; i < parts.length; i++) {
    at = path.join(at, parts[i]);
    let st; try { st = fs.lstatSync(at); } catch (e) { if (e.code === "ENOENT" && missingOk) return full; return null; }
    if (st.isSymbolicLink()) return null;
    if (i < parts.length - 1 && !st.isDirectory()) return null;
  }
  return full;
}
/** sha256 hex and size of a file (read whole: files here are bounded by the server's own limits). */
/** Whether a filesystem error means the file is not there (any other error, EMFILE or EIO, is not a delete). */
const isGone = e => !!e && (e.code === "ENOENT" || e.code === "ENOTDIR");
async function hashFile(abs) {
  const buf = await fsp.readFile(abs);
  return { sha256: crypto.createHash("sha256").update(buf).digest("hex"), size: buf.length };
}
/** Every replicated regular file under dataDir as {rel, abs, st} (symlinks and excluded paths skipped), sorted by rel.
 * prefix: only the files under that folder ("<ns>": one namespace, for a cluster move; package o-scale). */
async function listFiles(dataDir, prefix = "") {
  const out = [];
  /** Walk one folder (rel "" = the root) into out. */
  async function walk(rel) {
    let entries = [];
    try { entries = await fsp.readdir(rel ? path.join(dataDir, ...rel.split("/")) : dataDir, { withFileTypes: true }); } catch (e) { if (e.code === "ENOENT" || e.code === "ENOTDIR") return; throw e; }
    for (const e of entries) {
      const r = rel ? rel + "/" + e.name : e.name;
      if (!safeRel(r)) continue;
      if (e.isDirectory()) await walk(r);
      else if (e.isFile()) { const abs = path.join(dataDir, ...r.split("/")); try { out.push({ rel: r, abs, st: await fsp.stat(abs) }); } catch (x) { if (!isGone(x)) throw x; /* gone meanwhile */ } }
    }
  }
  if (prefix) {
    if (!safeRel(prefix)) return [];
    try { const st = await fsp.lstat(path.join(dataDir, ...prefix.split("/"))); if (!st.isDirectory()) return []; } catch (e) { return []; }
  }
  await walk(prefix || "");
  return out.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
}
/** The feed whose data directory holds abs, with abs relative to it, or null. */
function feedOf(abs) {
  if (!feeds.size || typeof abs !== "string") return null;
  for (const [root, f] of feeds) if (abs.startsWith(root + path.sep)) return { f, rel: abs.slice(root.length + 1).split(path.sep).join("/") };
  return null;
}
/** Report a file written (in place) under a data directory with a feed. Never throws. */
function noteWrite(abs) { try { const x = feedOf(abs); if (x) x.f.note(x.rel, false); } catch (e) { /* replication must never fail a write */ } }
/** Report a file or folder removed under a data directory with a feed. Never throws. */
function noteDelete(abs) { try { const x = feedOf(abs); if (x) x.f.note(x.rel, true); } catch (e) { /* never fail a delete */ } }

/**
 * The change feed of one data directory (see the header). opts: {epoch, instance, max (ring entries, default 10000), scanMs
 * (the safety-net scan, default 60000; 0 = off), logger}.
 */
function createFeed(dataDir, opts = {}) {
  const max = opts.max > 0 ? opts.max : 10000;
  const instance = opts.instance || crypto.randomBytes(12).toString("base64url");
  let epoch = Number(opts.epoch) || 0;
  let seq = 0;
  const ring = []; // {seq, path, sha256?, size?, deleted?, ready}
  const waiters = new Set(); let closed = false;
  const known = new Map(); // rel → {size, mtimeMs, ino, sha256}
  let real = dataDir; try { real = fs.realpathSync(dataDir); } catch (e) { /* made later */ }
  const wake = () => { for (const w of [...waiters]) w(); };
  /** The newest seq whose entry and every entry before it are ready. */
  function readySeq() { let s = ring.length ? ring[0].seq - 1 : seq; for (const e of ring) { if (!e.ready) break; s = e.seq; } return s; }
  /** Fill an entry's sha256 and size from the file (a file gone meanwhile becomes a delete). */
  async function fill(e) {
    if (!e.deleted) {
      const abs = path.join(dataDir, ...e.path.split("/"));
      for (let attempt = 0; ; attempt++) {
        try {
          const st = await fsp.lstat(abs);
          if (st.isDirectory()) { e.dir = true; e.deleted = false; e.ready = true; wake(); return; }
          if (!st.isFile()) throw Object.assign(new Error("not a file"), { code: "ENOENT" });
          const h = await hashFile(abs); e.sha256 = h.sha256; e.size = h.size;
          known.set(e.path, { size: st.size, mtimeMs: st.mtimeMs, ino: st.ino, sha256: h.sha256 });
          break;
        } catch (x) {
          if (isGone(x) || closed) { e.deleted = true; known.delete(e.path); break; }
          // a file that is there but cannot be read now (EMFILE, EIO …) is not a delete: the entry waits (the feed holds
          // back what follows it, the standby lags) and is read again, so a standby never removes a file the primary has
          if (attempt === 2 && opts.logger) opts.logger.warn("replica feed: a file could not be read; trying again", { path: e.path, code: String(x.code || "error") });
          await new Promise(r => { const t = setTimeout(r, Math.min(5000, 100 * 2 ** attempt)); if (t.unref) t.unref(); });
        }
      }
    } else { for (const k of [...known.keys()]) if (k === e.path || k.startsWith(e.path + "/")) known.delete(k); }
    e.ready = true; wake();
  }
  const feed = {
    dataDir, instance,
    get epoch() { return epoch; }, set epoch(v) { epoch = Number(v) || 0; },
    /** Add an entry for rel (deleted: removed). Paths outside the replicated set are ignored. */
    note(rel, deleted) {
      if (!safeRel(rel)) return;
      const e = { seq: ++seq, path: rel, ready: false };
      if (deleted) e.deleted = true;
      ring.push(e); while (ring.length > max) ring.shift();
      fill(e).catch(() => { e.deleted = true; e.ready = true; wake(); });
    },
    seq: () => readySeq(),
    /** The newest seq noted (its entry may still be hashing): a cluster freeze waits until seq() reaches it. */
    noted: () => seq,
    /** Entries after since for a standby that saw instance → {epoch, instance, seq, resync: true} when it must take the
     * manifest, else {epoch, instance, seq, changes} (at most limit, ready ones only). */
    since(since, inst, limit = 1000) {
      const head = readySeq();
      const base = { epoch, instance, seq: head };
      const s = Number(since);
      if (inst !== instance || !Number.isInteger(s) || s < 0 || s > head) return Object.assign(base, { resync: true });
      const oldest = ring.length ? ring[0].seq : seq + 1;
      if (s < oldest - 1) return Object.assign(base, { resync: true });
      const changes = [];
      for (const e of ring) {
        if (e.seq <= s) continue; if (e.seq > head || changes.length >= limit) break;
        changes.push(e.deleted ? { seq: e.seq, path: e.path, deleted: true } : e.dir ? { seq: e.seq, path: e.path, dir: true } : { seq: e.seq, path: e.path, sha256: e.sha256, size: e.size });
      }
      if (changes.length) base.seq = changes[changes.length - 1].seq;
      return Object.assign(base, { changes, more: changes.length > 0 && base.seq < head });
    },
    /** Resolve once an entry after since is ready, or after ms (long poll), or at once when the feed is closed (a draining
     * server answers its long polls instead of holding its shutdown for them). */
    wait(since, ms) {
      if (closed || readySeq() > since) return Promise.resolve();
      return new Promise(resolve => {
        const done = () => { clearTimeout(t); waiters.delete(check); resolve(); };
        const check = () => { if (closed || readySeq() > since) done(); };
        const t = setTimeout(done, ms); if (t.unref) t.unref();
        waiters.add(check);
      });
    },
    /** Every replicated file with its sha256 and size (hashes cached by size, mtime and inode). Async iterator. prefix:
     * only the files under that folder (listFiles). */
    async *manifest(prefix = "") {
      for (const f of await listFiles(dataDir, prefix)) {
        const k = known.get(f.rel);
        if (k && k.sha256 && k.size === f.st.size && k.mtimeMs === f.st.mtimeMs && k.ino === f.st.ino) { yield { path: f.rel, sha256: k.sha256, size: k.size }; continue; }
        // gone meanwhile: the feed reports it; any other read error ends the manifest (cut short: the standby tries again)
        // rather than leave the file out, which the standby would take as a delete
        let h; try { h = await hashFile(f.abs); } catch (e) { if (isGone(e)) continue; throw e; }
        known.set(f.rel, { size: f.st.size, mtimeMs: f.st.mtimeMs, ino: f.st.ino, sha256: h.sha256 });
        yield { path: f.rel, sha256: h.sha256, size: h.size };
      }
    },
    /** The safety-net scan: report files changed or removed without a note (see the header). → entries added. */
    async scan() {
      const seen = new Set(); let n = 0;
      for (const f of await listFiles(dataDir)) {
        seen.add(f.rel);
        const k = known.get(f.rel);
        if (!k) { if (scanned) { feed.note(f.rel, false); n++; } else known.set(f.rel, { size: f.st.size, mtimeMs: f.st.mtimeMs, ino: f.st.ino, sha256: null }); continue; }
        if (k.size !== f.st.size || k.mtimeMs !== f.st.mtimeMs || k.ino !== f.st.ino) { feed.note(f.rel, false); n++; }
      }
      const pending = rel => ring.some(e => !e.ready && e.path === rel);
      for (const rel of [...known.keys()]) {
        if (seen.has(rel) || pending(rel)) continue;
        // Not in the list is not yet "removed": a file written (and noted, and hashed) after the folder was listed is
        // missing from it too. Look at the file itself; only one that is really gone is a delete. Any other error
        // (EMFILE, EIO …) is not a delete either: the next scan looks again.
        try { await fsp.lstat(path.join(dataDir, ...rel.split("/"))); continue; } catch (e) { if (!isGone(e)) continue; }
        if (!known.has(rel) || pending(rel)) continue; // noted meanwhile
        known.delete(rel); feed.note(rel, true); n++;
      }
      scanned = true;
      return n;
    },
    stats: () => ({ epoch, instance, seq: readySeq(), ring: ring.length, oldest: ring.length ? ring[0].seq : null }),
    close() { closed = true; feeds.delete(real); feeds.delete(dataDir); clearInterval(timer); wake(); },
  };
  let scanned = false;
  feeds.set(real, feed); if (real !== dataDir) feeds.set(dataDir, feed);
  const scanMs = opts.scanMs == null ? 60000 : opts.scanMs;
  const scanSafe = () => feed.scan().catch(e => { if (opts.logger) opts.logger.warn("replica scan failed", { err: String(e && e.message).slice(0, 200) }); });
  scanSafe(); // learns what is there (no entries the first time)
  const timer = scanMs > 0 ? setInterval(scanSafe, scanMs) : null;
  if (timer && timer.unref) timer.unref();
  return feed;
}

module.exports = { noteWrite, noteDelete, createFeed, listFiles, safeRel, resolveInside, isExcluded, hashFile, isGone };
