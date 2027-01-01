"use strict";
/**
 * Backup and restore of the sync server's data directory (package k-data; server/README.md "Backup and restore").
 *
 *   trellis-sync-server backup <dest folder> [--data-dir DIR]     (DIR: --data-dir, else TRELLIS_SYNC_DATA_DIR, else ./data)
 *   trellis-sync-server restore <backup folder> [--data-dir DIR] [--replace]
 *   trellis-sync-server verify <backup folder>
 * With --seal <public key> (or TRELLIS_SYNC_BACKUP_KEY) the backup is sealed (src/backup-seal.js); verify and restore of a sealed
 * one take --key <private key file> and open it into a private folder that is removed again.
 *
 * Backup copies every file of the data directory (namespaces: data.json, delta.json, integrations.json, attachments/; the
 * device registry, hashed tokens and secret addresses in _secrets.json; shared spaces in _spaces.json and their namespaces;
 * the server's own keys _w10i.key, _imap.key, _publish.key, _vapid.json; the audit log (_audit.log*, _audit.head: verify also
 * checks its hash chain, src/audit-log.js) and the admin accounts (_admin.json); downloaded models/ only with
 * --models) into <dest>/trellis-backup-<UTC time>/data/ and writes backup.json (format "trellis-backup", v 1, the server
 * version, every file with its size and SHA-256). It may run while the server is serving: every server write is a temporary
 * file renamed over the target, so each file copied is whole; to make the files agree with each other it hashes the
 * sources again after copying and copies the ones that changed meanwhile, until a pass finds none (at most 6 passes; a
 * busier server is reported, and the copy is still safe to restore, see below). Files and folders are written 0600 / 0700.
 *
 * Restore verifies every file against backup.json first (a damaged backup is refused before anything changes), refuses
 * while a server runs on the data directory (DATA_DIR/_server.lock names a live process; server.js writes it), and refuses a
 * data directory that holds anything unless --replace, which moves what is there aside (a sibling folder
 * <dir>.before-restore-<time>, or DATA_DIR/_before-restore-<time>/ when the folder is a mount point) instead of deleting it.
 * It then copies the files back and marks every delta log (DATA_DIR/<ns>/delta.json) as describing another data.json, so
 * the next request starts a new epoch: devices that synced after the backup was taken hold version vectors past the
 * restored log, and a new epoch makes each of them run the snapshot exchange (which merges, and re-uploads what the backup
 * lacks) instead of skipping changes. The node-key bindings of the log are carried into the new epoch (src/delta.js).
 *
 * API (also for tests): {backup(dataDir, dest, opts) → {dir, files, passes, settled}, restore(backupDir, dataDir, opts) →
 * {files, movedAside, logsReset}, verify(backupDir) → {files}, main(argv, env) → exit code; backup and main are promises, LOCK_FILE}.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { writeState } = require("./durable-file"); // temporary file 0600, fsynced, renamed over it (SRV-05)
const SEAL = require("./backup-seal"); // sealed backups (docs/ASSUMED-BREACH.md stage 6)
const { safeJsonParse } = require("./security"); // prototype keys dropped, size and depth bounded

const LOCK_FILE = "_server.lock";
/* DATA_DIR/_backup-status.json: {at, files, settled} of the last successful backup (package o-ops). The metrics read it
   (trellis_backup_last_success_timestamp_seconds; alert TrellisBackupTooOld). Another backup tool can write the same
   file ({"at": "<ISO time>"}). Never copied into a backup itself. */
const STATUS_FILE = "_backup-status.json";
const FORMAT = "trellis-backup";
const MAX_PASSES = 6;
const sha256File = f => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

/** Every file under dir as a path relative to it ("/"-separated), skipping temporary files, the lock file and (unless
 * models) the models/ folder. */
function listFiles(dir, opts = {}, rel = "", out = []) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch (e) { if (e.code === "ENOENT") return out; throw e; }
  for (const e of entries) {
    const r = rel ? rel + "/" + e.name : e.name;
    if (e.isDirectory()) { if (!rel && (e.name === "models" && !opts.models || e.name.startsWith("_before-restore-"))) continue; listFiles(dir, opts, r, out); }
    else if (e.isFile() && !e.name.endsWith(".tmp") && r !== LOCK_FILE && r !== STATUS_FILE) out.push(r);
  }
  return out;
}
/** Copy one file to a 0600 file (folders made 0700), through a temporary file renamed over the target. */
function copyPrivate(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
  const tmp = to + "." + process.pid + ".tmp";
  fs.copyFileSync(from, tmp); fs.chmodSync(tmp, 0o600); fs.renameSync(tmp, to);
}
/** The live server process named by DATA_DIR/_server.lock ({pid, port, startedAt}), or null. */
function liveServer(dataDir) {
  let lock; try { lock = safeJsonParse(fs.readFileSync(path.join(dataDir, LOCK_FILE), "utf8")); } catch (e) { return null; }
  // our own pid is a stale lock (a server stopped by kill -9 in a container, where both get pid 1), not a server
  if (!lock || !Number.isInteger(lock.pid) || lock.pid === process.pid) return null;
  try { process.kill(lock.pid, 0); return lock; } catch (e) { return e.code === "EPERM" ? lock : null; }
}

/**
 * Back up dataDir into a new folder under dest → {dir, files, passes, settled}. opts.models: include models/;
 * opts.name: the folder name (default trellis-backup-<UTC time>); opts.seal: the public key to seal it to.
 */
async function backup(dataDir, dest, opts = {}) {
  if (!fs.existsSync(dataDir)) throw new Error(`no data directory at ${dataDir}`);
  const dir = path.join(dest, opts.name || "trellis-backup-" + stamp());
  if (fs.existsSync(dir)) throw new Error(`${dir} already exists`);
  const data = path.join(dir, "data");
  fs.mkdirSync(opts.seal ? dir : data, { recursive: true, mode: 0o700 });
  const hashes = new Map();
  // where the copies go: plain files under data/, or sealed ones (src/backup-seal.js) that this server cannot open again
  const sizes = new Map();
  const into = opts.seal ? SEAL.sealer(dir, opts.seal) : {
    put: (src, r) => { const dst = path.join(data, r); copyPrivate(src, dst); return { sha256: sha256File(dst), size: fs.statSync(dst).size }; },
    drop: r => fs.rmSync(path.join(data, r), { force: true }),
    finish: m => writeState(path.join(dir, "backup.json"), JSON.stringify(m, null, 1) + "\n"),
  };
  let todo = listFiles(dataDir, opts), passes = 0;
  // copy, then hash the sources again: files written meanwhile (or new / removed ones) are copied again, until a pass is quiet
  while (todo.length && passes < MAX_PASSES) {
    passes++;
    for (const r of todo) {
      try { const c = await into.put(path.join(dataDir, r), r); hashes.set(r, c.sha256); sizes.set(r, c.size); }
      catch (e) { if (e.code !== "ENOENT") throw e; hashes.delete(r); await into.drop(r); }
    }
    const now = listFiles(dataDir, opts); const nowSet = new Set(now);
    for (const r of [...hashes.keys()]) if (!nowSet.has(r)) { hashes.delete(r); await into.drop(r); }
    todo = now.filter(r => { try { return !hashes.has(r) || sha256File(path.join(dataDir, r)) !== hashes.get(r); } catch (e) { return false; } });
  }
  const files = [...hashes.keys()].sort().map(r => ({ path: r, size: sizes.get(r), sha256: hashes.get(r) }));
  let version = null; try { version = require("../package.json").version; } catch (e) { /* not packaged */ }
  const manifest = { format: FORMAT, v: 1, createdAt: new Date().toISOString(), server: version, source: path.resolve(dataDir), settled: !todo.length, passes, files };
  await into.finish(manifest);
  writeStatus(dataDir, { at: manifest.createdAt, files: files.length, settled: manifest.settled });
  return { dir, files: files.length, passes, settled: !todo.length };
}

/** Record a successful backup in DATA_DIR/_backup-status.json (best effort: a read-only data directory only loses the
 *  metric, never the backup). */
function writeStatus(dataDir, st) {
  const f = path.join(dataDir, STATUS_FILE);
  try { writeState(f, JSON.stringify(st) + "\n"); } catch (e) { /* see above */ }
}
/** The last successful backup's time in ms since the epoch, or null (no status file, or no valid "at" in it). */
function lastBackupAt(dataDir) {
  try { const j = safeJsonParse(fs.readFileSync(path.join(dataDir, STATUS_FILE), "utf8")); const t = Date.parse(j && j.at); return Number.isFinite(t) ? t : null; } catch (e) { return null; }
}

/** Run fn on the plain backup of backupDir: itself, or for a sealed one a copy opened with the private key in keyFile, in a
 * private folder beside `near` that is removed afterwards. */
async function opened(backupDir, keyFile, near, fn) {
  if (!(await SEAL.isSealedBackup(backupDir))) return fn(backupDir);
  if (!keyFile) throw new Error("this backup is sealed: give its private key with --key <file>");
  const key = await fsp.readFile(keyFile, "utf8"), tmp = await fsp.mkdtemp(path.join(near, ".trellis-open-"));
  try { await SEAL.openInto(backupDir, key, tmp); return fn(tmp); } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
}

/** Check a backup folder against its backup.json → {manifest, files}; throws naming the first missing or changed file. */
function verify(backupDir) {
  let m; try { m = safeJsonParse(fs.readFileSync(path.join(backupDir, "backup.json"), "utf8")); } catch (e) { throw new Error(`${backupDir} is not a Trellis backup (no readable backup.json)`); }
  if (!m || m.format !== FORMAT || m.v !== 1 || !Array.isArray(m.files)) throw new Error(`${backupDir}/backup.json is not a Trellis backup (format ${m && m.format}, v ${m && m.v})`);
  for (const f of m.files) {
    if (typeof f.path !== "string" || f.path.split("/").some(s => !s || s === "." || s === "..") || path.isAbsolute(f.path)) throw new Error(`backup.json names an unsafe path: ${f.path}`);
    const p = path.join(backupDir, "data", f.path);
    if (!fs.existsSync(p)) throw new Error(`the backup is incomplete: ${f.path} is missing`);
    // no symbolic links anywhere on the way (data/ itself included): a crafted backup could otherwise pull in any file the
    // restoring user can read (a checksum in backup.json can be made to match it)
    let at = path.join(backupDir, "data");
    const segs = f.path.split("/");
    for (let i = -1; i < segs.length; i++) {
      if (i >= 0) at = path.join(at, segs[i]);
      const st = fs.lstatSync(at);
      if (st.isSymbolicLink() || (i === segs.length - 1 && !st.isFile())) throw new Error(`backup.json names a link or a non-file: ${f.path}`);
    }
    if (sha256File(p) !== f.sha256) throw new Error(`the backup is damaged: ${f.path} does not match its checksum`);
  }
  // l-auth: the audit log's hash chain is checked on the backup's own copy (src/audit-log.js): a broken chain is reported
  // (verify exits 1, restore warns) but does not stop a restore, so a damaged log never blocks getting the data back
  const audit = require("./audit-log").verify(path.join(backupDir, "data"));
  return { manifest: m, files: m.files.length, audit };
}

/**
 * Restore backupDir into dataDir → {files, movedAside, logsReset}. Refuses (throws, nothing changed) a damaged backup, a
 * running server, or a data directory with files in it unless opts.replace.
 */
function restore(backupDir, dataDir, opts = {}) {
  const { manifest, audit } = verify(backupDir);
  const live = liveServer(dataDir);
  if (live) throw new Error(`a sync server (process ${live.pid}) is running on ${dataDir}; stop it first`);
  let movedAside = null;
  const present = fs.existsSync(dataDir) ? fs.readdirSync(dataDir).filter(n => n !== LOCK_FILE && !n.startsWith("_before-restore-")) : [];
  if (present.length) {
    if (!opts.replace) throw new Error(`${dataDir} is not empty; pass --replace to move what is there aside and restore`);
    const side = path.resolve(dataDir) + ".before-restore-" + stamp();
    try { fs.renameSync(dataDir, side); movedAside = side; }
    catch (e) { // a mount point (a Docker volume) can't be renamed: move its contents into a folder inside it instead
      const inner = path.join(dataDir, "_before-restore-" + stamp()); fs.mkdirSync(inner, { mode: 0o700 });
      for (const n of present) fs.renameSync(path.join(dataDir, n), path.join(inner, n));
      movedAside = inner;
    }
  }
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  fs.rmSync(path.join(dataDir, LOCK_FILE), { force: true });
  for (const f of manifest.files) copyPrivate(path.join(backupDir, "data", f.path), path.join(dataDir, f.path));
  // a new epoch for every delta log (see the header): the log's etag no longer names its data.json, keys are kept
  let logsReset = 0;
  for (const f of manifest.files) {
    if (!/(^|\/)delta\.json$/.test(f.path)) continue;
    const p = path.join(dataDir, f.path);
    try { const log = safeJsonParse(fs.readFileSync(p, "utf8")); if (log && typeof log === "object") { log.etag = "restored:" + String(log.etag || ""); fs.writeFileSync(p, JSON.stringify(log), { mode: 0o600 }); logsReset++; } }
    catch (e) { fs.rmSync(p, { force: true }); logsReset++; } // unreadable: without a log the first delta device starts a new one
  }
  return { files: manifest.files.length, movedAside, logsReset, audit };
}

/** Command line: backup | restore | verify (argv after the command name) → exit code; messages on stdout / stderr. */
async function main(argv, env = process.env, out = console) {
  const [cmd, target, ...rest] = argv;
  const flag = n => rest.includes(n);
  const opt = n => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
  const dataDir = path.resolve(opt("--data-dir") || env.TRELLIS_SYNC_DATA_DIR || "./data");
  if (!target || !["backup", "restore", "verify"].includes(cmd)) { out.error("usage: trellis-sync-server backup <dest folder> | restore <backup folder> [--replace] | verify <backup folder>   [--data-dir DIR] [--models] [--seal <public key>] [--key <private key file>]"); return 2; }
  try {
    if (cmd === "backup") {
      const r = await backup(dataDir, path.resolve(target), { models: flag("--models"), seal: opt("--seal") || env.TRELLIS_SYNC_BACKUP_KEY || null });
      if (env.TRELLIS_SYNC_SEAL_KEY_FILE) out.error(`note: the key that opens stored integration credentials (${env.TRELLIS_SYNC_SEAL_KEY_FILE}) is not in this backup; keep a copy of it somewhere else`);
      out.log(`${(await SEAL.isSealedBackup(r.dir)) ? "sealed " : ""}backup written to ${r.dir} (${r.files} files${r.passes > 1 ? `, ${r.passes} passes` : ""})`);
      if (!r.settled) out.error("warning: the server kept writing during the backup; it restores safely (devices resync), but for an exact copy run it again or stop the server first");
    } else if (cmd === "verify") {
      const r = await opened(path.resolve(target), opt("--key"), os.tmpdir(), verify);
      if (!r.audit.ok) { out.error(`trellis-sync: the backup's files match their checksums, but its audit log chain is broken: ${r.audit.errors.slice(0, 5).map(e => `${e.file}:${e.line} ${e.problem}`).join("; ")}`); return 1; }
      out.log(`backup OK: ${r.files} files match their checksums; audit log chain intact (${r.audit.entries} entries)`);
    } else {
      await fsp.mkdir(path.dirname(dataDir), { recursive: true });
      const r = await opened(path.resolve(target), opt("--key"), path.dirname(dataDir), dir => restore(dir, dataDir, { replace: flag("--replace") }));
      if (!r.audit.ok) out.error("warning: the restored audit log's hash chain is broken (trellis-sync-server audit verify shows where)");
      out.log(`restored ${r.files} files into ${dataDir}` + (r.movedAside ? `; what was there is in ${r.movedAside}` : "") + (r.logsReset ? `; ${r.logsReset} delta log(s) start a new epoch, so devices resync` : ""));
    }
    return 0;
  } catch (e) { out.error(`trellis-sync: ${e.message}`); return 1; }
}

module.exports = { backup, restore, verify, opened, main, liveServer, lastBackupAt, LOCK_FILE, STATUS_FILE };
