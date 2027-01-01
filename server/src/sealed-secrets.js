"use strict";
/**
 * Stored integration credentials sealed at rest (state-of-the-art suggestion 3). Node built-ins only.
 *
 * The sealing is the one the IMAP watcher has used since round 10 (src/imap-watch.js): AES-256-GCM under the 32 random
 * bytes of DATA_DIR/_imap.key (made once, mode 0600, replicated to a standby through src/ha-feed.js), a fresh 12-byte IV
 * per value, and the namespace as the additional data, so a sealed value copied into another library does not open.
 * A sealed value is stored as {v: 1, iv, tag, data} (base64) in place of the plain string, under the same field name.
 *
 * Which fields are sealed (SEALED_FILES, one row per state file of DATA_DIR/<ns>/):
 *   dav-accounts.json   accounts[].secret                      Nextcloud app passwords, CalDAV passwords
 *   workspace.json      microsoft|google .accessToken, .refreshToken   Microsoft 365 / Google Workspace OAuth tokens
 *   integrations.json   sources[].token, sources[].refreshToken        task-source tokens (GitHub, GitLab, Deck, ...)
 *   chat-notify.json    talk.secret, matrix.accessToken        Nextcloud Talk bot secret, Matrix access token
 *   omniproject.json    notify.secret, webhook.secret          OmniProject ingest and webhook secrets
 *   w10i.json           hooks.out[].secret, hooks.before.secret, slack.signingSecret   webhook signing secrets
 * imap.json keeps its own sealed "secret" field (src/imap-watch.js), with the same key and format.
 *
 * Each module reads through openFields (a plain string from an older server is accepted as it is) and writes through
 * sealedText (the in-memory object keeps plain strings; only the text written to disk is sealed). On the first start of a
 * primary, migrate() reads every such file that still holds a plain credential, writes it again sealed with the durable
 * writer (src/durable-file.js: temporary file 0600, fsync, rename over the old one), so the plain copy is gone from the
 * file. Empty strings stay empty (nothing to protect, and "no secret saved" reads the same).
 *
 * What this protects: a copy of a namespace folder, a volume snapshot or a stray read of one state file no longer shows
 * the credential. What it does not: anyone who can read DATA_DIR/_imap.key as well (an attacker with control of the host,
 * the server process, or a full backup of the data directory, which includes the key) can open every sealed value. The
 * key is the boundary; keep backups of it apart from the data where that matters (docs/SECURITY-MODEL.md).
 *
 * With TRELLIS_SYNC_SEAL_KEY_FILE the key lives in a file outside the data directory (keepKeyIn), so a copy of the directory
 * or a backup opens none of them. On the next start reseal() seals the stored values again with that new key, once, and
 * deletes the old one. Every node of a cluster and a standby need the same file (docs/OPERATIONS.md).
 *
 * A value that does not open (the key file lost or replaced) fails closed: SealError (code "sealed_unreadable"), never an
 * empty credential that a later write would store over the sealed one. Restore DATA_DIR/_imap.key, or disconnect and
 * connect the integration again (docs/OPERATIONS.md "Sealed integration credentials").
 *
 * API: createSealer(dataDir) → {seal(ns, plain), unseal(ns, sealed), key()}, sealerFor(dataDir) (one per data directory),
 * isSealed(v), openFields(obj, ns, paths, sealer), sealedText(obj, ns, paths, sealer), SEALED_FILES, migrate({dataDir,
 * store, logger}) → {files, fields}, SealError. Tests: test/sealed-secrets.test.js.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { writeDurable } = require("./durable-file");
const { safeJsonParse } = require("./security");
const { lockKey } = require("./lock-keys"); // the lock names (SRV-18)

const KEY_FILE = "_imap.key";

/** The error for a sealed value that does not open with this server's key. */
class SealError extends Error {
  constructor(where) {
    super(`a sealed credential${where ? ` in ${where}` : ""} cannot be opened with DATA_DIR/${KEY_FILE} (the key file was lost or replaced): restore the key file, or disconnect and connect the integration again`);
    this.name = "SealError"; this.code = "sealed_unreadable";
  }
}

const isSealed = v => !!v && typeof v === "object" && !Array.isArray(v) && v.v === 1 && typeof v.iv === "string" && typeof v.tag === "string" && typeof v.data === "string";

/** The 32 key bytes in a key file: raw, or as 64 hex digits or base64 (a mounted secret is often text). */
function keyIn(file) {
  const b = fs.readFileSync(file); if (b.length === 32) return b;
  const t = b.toString("latin1").trim(), k = /^[0-9a-f]{64}$/i.test(t) ? Buffer.from(t, "hex") : /^[A-Za-z0-9+/]{43}=$/.test(t) ? Buffer.from(t, "base64") : null;
  if (!k) throw new Error(`${file} holds no sealing key (32 bytes, or 64 hex digits)`);
  return k;
}
/** The sealer of one data directory (the key is read or made on first use). */
function createSealer(dataDir) {
  let key = null, outside = null, old;
  const inside = () => path.join(dataDir, KEY_FILE);
  const keyFile = () => outside || inside();
  /** Keep the key in a file outside the data directory (TRELLIS_SYNC_SEAL_KEY_FILE). Values sealed with the key that was inside
   *  still open until migrate() has sealed them again. */
  function keepKeyIn(file) {
    const f = path.resolve(file), rel = path.relative(path.resolve(dataDir), f);
    if (!rel.startsWith("..") && !path.isAbsolute(rel)) throw new Error("TRELLIS_SYNC_SEAL_KEY_FILE must be outside the data directory: a copy of that folder would hold the key as well");
    if (f !== outside) { outside = f; key = null; old = undefined; }
    secretKey();
  }
  /** The key that was kept in the data directory before keepKeyIn, or null. */
  function oldKey() {
    if (!outside) return null;
    if (old === undefined) { try { old = keyIn(inside()); } catch (e) { if (e.code !== "ENOENT") throw e; old = null; } }
    return old;
  }
  /** Delete the key in the data directory: nothing is sealed with it any more. */
  function dropOldKey() { fs.rmSync(inside(), { force: true }); old = null; require("./ha-feed").noteDelete(inside()); }
  function secretKey() {
    if (key) return key;
    if (!dataDir) throw new Error("no data directory to keep the sealing key in");
    try { key = keyIn(keyFile()); }
    catch (e) {
      if (e.code !== "ENOENT") throw e;
      key = crypto.randomBytes(32);
      try { if (!outside) fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 }); fs.writeFileSync(keyFile(), key, { mode: 0o600, flag: "wx" }); if (!outside) require("./ha-feed").noteWrite(keyFile()); }
      catch (x) { if (x.code !== "EEXIST") throw x; key = keyIn(keyFile()); }
    }
    return key;
  }
  function seal(ns, plain) {
    const iv = crypto.randomBytes(12); const c = crypto.createCipheriv("aes-256-gcm", secretKey(), iv); c.setAAD(Buffer.from(ns));
    const data = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
    return { v: 1, iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") };
  }
  function unseal(ns, s) {
    if (!s || s.v !== 1) return "";
    try { return open(secretKey(), ns, s); } catch (e) { if (!oldKey()) throw e; return open(oldKey(), ns, s); }
  }
  function open(k, ns, s) {
    const d = crypto.createDecipheriv("aes-256-gcm", k, Buffer.from(s.iv, "base64")); d.setAAD(Buffer.from(ns)); d.setAuthTag(Buffer.from(s.tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(s.data, "base64")), d.final()]).toString("utf8");
  }
  return { seal, unseal, key: secretKey, keepKeyIn, oldKey, dropOldKey };
}
const sealers = new Map();
/** One sealer per data directory, shared by every module of a process (the key is read once). */
function sealerFor(dataDir) {
  if (!dataDir) return createSealer(null); // no data directory (a unit test's stub store): fails only when a value is sealed or opened
  const k = path.resolve(dataDir);
  if (!sealers.has(k)) sealers.set(k, createSealer(k));
  return sealers.get(k);
}

/* The sealed fields of each per-namespace state file. A path is dot-separated; "*" walks every element of an array. lock
   is the lock kind (src/lock-keys.js) of the file's writer: the module that writes the file takes its lock from this row,
   so migrate() below and that writer always hold the same lock. */
const SEALED_FILES = Object.freeze({
  "dav-accounts.json": { lock: "dav", paths: ["accounts.*.secret"] },
  "workspace.json": { lock: "ws", paths: ["microsoft.accessToken", "microsoft.refreshToken", "google.accessToken", "google.refreshToken"] },
  "integrations.json": { lock: "int", paths: ["sources.*.token", "sources.*.refreshToken"] },
  "chat-notify.json": { lock: "chat", paths: ["talk.secret", "matrix.accessToken"] },
  "omniproject.json": { lock: "omni", paths: ["notify.secret", "webhook.secret"] },
  "w10i.json": { lock: "w10i", paths: ["hooks.out.*.secret", "hooks.before.secret", "slack.signingSecret"] },
});

/** Call fn(holder, key) for every place path names in obj (missing steps are skipped). */
function walk(obj, parts, fn) {
  if (!obj || typeof obj !== "object") return;
  const [head, ...rest] = parts;
  if (head === "*") { if (Array.isArray(obj)) for (const x of obj) walk(x, rest, fn); return; }
  if (!Object.prototype.hasOwnProperty.call(obj, head)) return;
  if (!rest.length) return fn(obj, head);
  walk(obj[head], rest, fn);
}
/** Open every sealed field of obj in place (plain strings are kept) → obj. Throws SealError. */
function openFields(obj, ns, paths, sealer, where) {
  for (const p of paths) walk(obj, p.split("."), (h, k) => {
    if (!isSealed(h[k])) return;
    try { h[k] = sealer.unseal(ns, h[k]); } catch (e) { throw new SealError(where); }
  });
  return obj;
}
/** Seal every non-empty string field of a deep copy of obj → the copy (obj is not changed). */
function sealCopy(obj, ns, paths, sealer) {
  const out = structuredClone(obj);
  for (const p of paths) walk(out, p.split("."), (h, k) => { if (typeof h[k] === "string" && h[k]) h[k] = sealer.seal(ns, h[k]); });
  return out;
}
/** The JSON text of obj with its credential fields sealed (for the module's atomic write). */
const sealedText = (obj, ns, paths, sealer) => JSON.stringify(sealCopy(obj, ns, paths, sealer));
/** Whether obj still holds a credential in plain text. */
function hasPlain(obj, paths) {
  let n = 0;
  for (const p of paths) walk(obj, p.split("."), (h, k) => { if (typeof h[k] === "string" && h[k]) n++; });
  return n;
}

/**
 * After keepKeyIn: seal every stored credential again with the new key, file by file under its own lock, then delete the key
 * that was in the data directory → {files, fields}. A value neither key opens is left as it is. If a file could not be read or
 * written, the old key stays and the next start tries again.
 */
async function reseal({ dataDir, store = null, logger = null }) {
  const sealer = sealerFor(dataDir); if (!sealer.oldKey()) return { files: 0, fields: 0 };
  const files = Object.assign({ "imap.json": { lock: "imap", paths: ["secret"] } }, SEALED_FILES);
  let done = 0, fields = 0, failed = 0;
  for (const ns of (await fsp.readdir(dataDir)).filter(n => /^[a-f0-9]{64}$/.test(n))) {
    let dir; try { dir = store ? store.nsDir(ns) : path.join(dataDir, ns); } catch (e) { continue; } // a library moved away (cluster)
    for (const [name, spec] of Object.entries(files)) {
      const file = path.join(dir, name);
      const run = async () => {
        let obj, n = 0; try { obj = safeJsonParse(await fsp.readFile(file, "utf8")); } catch (e) { if (e.code !== "ENOENT") throw e; return; }
        for (const p of spec.paths) walk(obj, p.split("."), (h, k) => { if (!isSealed(h[k])) return; let plain; try { plain = sealer.unseal(ns, h[k]); } catch (e) { return; } h[k] = sealer.seal(ns, plain); n++; });
        if (!n) return;
        writeDurable(file, JSON.stringify(obj)); require("./ha-feed").noteWrite(file); done++; fields += n;
      };
      try { if (store && store.withLock) await store.withLock(lockKey(spec.lock, ns), run); else await run(); }
      catch (e) { failed++; if (logger) logger.warn("credential file not sealed again", { file: name, err: String(e.code || e.name) }); }
    }
  }
  if (!failed) sealer.dropOldKey();
  if (logger) logger.info("stored credentials sealed with the key outside the data directory", { files: done, fields, oldKey: failed ? "kept" : "deleted" });
  return { files: done, fields };
}

/**
 * Seal the plain credentials left by an older server (once, on a primary's start). Each file is rewritten under the
 * module's own lock with the durable writer, so its plain copy is replaced. → {files, fields}. A file that cannot be read
 * is left as it is and named in the log (never its content); the module reports it when it is used.
 */
async function migrate({ dataDir, store = null, logger = null }) {
  const sealer = sealerFor(dataDir);
  let names; try { names = fs.readdirSync(dataDir); } catch (e) { if (e.code === "ENOENT") return { files: 0, fields: 0 }; throw e; }
  let files = 0, fields = 0;
  for (const ns of names.filter(n => /^[a-f0-9]{64}$/.test(n))) {
    let dir; try { dir = store ? store.nsDir(ns) : path.join(dataDir, ns); } catch (e) { continue; } // a library moved away (cluster)
    for (const [name, spec] of Object.entries(SEALED_FILES)) {
      const file = path.join(dir, name);
      const run = async () => {
        let obj; try { obj = safeJsonParse(fs.readFileSync(file, "utf8")); } catch (e) { if (e.code !== "ENOENT" && logger) logger.warn("credential file not sealed: unreadable", { file: name, err: String(e.code || e.name) }); return; }
        const n = hasPlain(obj, spec.paths); if (!n) return;
        writeDurable(file, sealedText(obj, ns, spec.paths, sealer));
        try { require("./ha-feed").noteWrite(file); } catch (e) { /* no standby */ }
        files++; fields += n;
      };
      if (store && store.withLock) await store.withLock(lockKey(spec.lock, ns), run); else await run();
    }
  }
  if (files && logger) logger.info("sealed stored integration credentials", { files, fields });
  return { files, fields };
}

module.exports = { createSealer, sealerFor, isSealed, openFields, sealedText, hasPlain, SEALED_FILES, migrate, reseal, SealError, KEY_FILE };
