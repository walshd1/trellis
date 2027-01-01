"use strict";
/**
 * Backups sealed to a public key (docs/ASSUMED-BREACH.md stage 6): the server that makes them cannot open them again, and
 * neither can whoever steals them. Only the private key opens one; it belongs on another machine or on paper.
 *
 *   trellis-sync-server backup-key new <file>     writes the private key to <file> (0600) and prints the public key
 *
 * A sealed backup is a folder: backup.json {format: "trellis-backup-sealed", v: 1, createdAt, files, key: <public key it was
 * sealed to>, epk}, and files/00000001 … in no telling order, each one file of the data directory; files/index is the plain
 * backup's own backup.json, so that no name of a library or attachment shows outside. Their sizes do.
 *
 * Sealing: a fresh X25519 key pair for each backup; HKDF-SHA256 of the shared secret, salted with both public keys, gives one
 * AES-256-GCM key; each file is <12 random bytes> <ciphertext> <16-byte tag> with its name in the folder as additional data, so
 * files can't be swapped. Files are read and written in pieces, never held whole. Anyone who has the public key can make a
 * backup: sealing keeps a backup secret, it does not prove who made it.
 *
 * API: newKey() → {publicKey, privateKey}, sealer(dir, publicKey) → {put(src, rel) → {sha256, size}, drop(rel), finish(manifest)} (promises),
 * openInto(dir, privateKey, into) (writes a plain backup folder), isSealedBackup(dir), main(argv, io) → exit code.
 * Used by: src/backup.js. Tests: server/test/backup-seal.test.js.
 */
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { safeJsonParse } = require("./security");

const FORMAT = "trellis-backup-sealed", PUB = "tbk_", PRIV = "tbks_", INDEX = "index", INFO = "trellis-backup-seal-v1";
const PIECE = 1 << 20;
const b64u = b => b.toString("base64url");
/** The 32 bytes of a key written as prefix + base64url. Throws for anything else. */
function keyBytes(text, prefix, what) {
  const t = String(text || "").trim(), b = t.startsWith(prefix) && /^[A-Za-z0-9_-]{43}$/.test(t.slice(prefix.length)) ? Buffer.from(t.slice(prefix.length), "base64url") : null;
  if (!b || b.length !== 32) throw new Error(`that is not a backup ${what} (it starts with ${prefix})`);
  return b;
}
const pubKey = x => crypto.createPublicKey({ key: { kty: "OKP", crv: "X25519", x: b64u(x) }, format: "jwk" });
const rawPub = k => Buffer.from(k.export({ format: "jwk" }).x, "base64url");
const PKCS8 = Buffer.from("302e020100300506032b656e04220420", "hex"); // the fixed head of an X25519 private key
const privKey = d => crypto.createPrivateKey({ key: Buffer.concat([PKCS8, d]), format: "der", type: "pkcs8" });

/** A new key pair, as text. */
function newKey() {
  const d = crypto.randomBytes(32);
  return { publicKey: PUB + b64u(rawPub(crypto.createPublicKey(privKey(d)))), privateKey: PRIV + b64u(d) };
}
/** The AES key both sides reach. */
function fileKey(mine, theirs, epk, to) {
  return Buffer.from(crypto.hkdfSync("sha256", crypto.diffieHellman({ privateKey: mine, publicKey: theirs }), Buffer.concat([epk, to]), INFO, 32));
}
/** Every piece of the open file fd from start up to end, in order. */
async function* pieces(fd, start, end) {
  const buf = Buffer.allocUnsafe(PIECE);
  for (let at = start; at < end;) { const { bytesRead: n } = await fd.read(buf, 0, Math.min(PIECE, end - at), at); if (!n) break; at += n; yield buf.subarray(0, n); }
}
/** Write a file through a temporary name: fn(write) writes it. */
async function writeNew(file, fn) {
  await fsp.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + "." + process.pid + ".tmp", fd = await fsp.open(tmp, "w", 0o600);
  try { await fn(b => fd.appendFile(b)); await fd.sync(); }
  catch (e) { await fd.close(); await fsp.rm(tmp, { force: true }); throw e; }
  await fd.close(); await fsp.rename(tmp, file);
}

/** Seal files into dir for the holder of publicKey. put() again with the same rel replaces it. */
function sealer(dir, publicKey) {
  const to = keyBytes(publicKey, PUB, "public key"), e = crypto.generateKeyPairSync("x25519"), epk = rawPub(e.publicKey), key = fileKey(e.privateKey, pubKey(to), epk, to);
  const names = new Map(), free = new Set();
  /** A random file name, so that the order says nothing. */
  const nameOf = rel => { if (!names.has(rel)) { let n; do n = crypto.randomBytes(8).toString("hex"); while (free.has(n)); free.add(n); names.set(rel, n); } return names.get(rel); };
  async function seal(name, each) {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv), h = crypto.createHash("sha256"); let size = 0; c.setAAD(Buffer.from(name));
    await writeNew(path.join(dir, "files", name), async write => {
      await write(iv); for await (const b of each) { h.update(b); size += b.length; await write(c.update(b)); }
      await write(c.final()); await write(c.getAuthTag());
    });
    return { sha256: h.digest("hex"), size };
  }
  async function put(src, rel) { const fd = await fsp.open(src, "r"); try { return await seal(nameOf(rel), pieces(fd, 0, Infinity)); } finally { await fd.close(); } }
  async function drop(rel) { if (names.has(rel)) { await fsp.rm(path.join(dir, "files", names.get(rel)), { force: true }); names.delete(rel); } }
  /** Seal the backup's own list (manifest: an object), then name what the folder is. */
  async function finish(manifest) {
    await seal(INDEX, [Buffer.from(JSON.stringify({ manifest, names: Object.fromEntries(names) }))]);
    await writeNew(path.join(dir, "backup.json"), write => write(Buffer.from(JSON.stringify({ format: FORMAT, v: 1, createdAt: manifest.createdAt, server: manifest.server, files: manifest.files.length, key: PUB + b64u(to), epk: b64u(epk) }, null, 1) + "\n")));
  }
  return { put, drop, finish };
}

const head = async dir => { try { return safeJsonParse(await fsp.readFile(path.join(dir, "backup.json"), "utf8")); } catch (e) { return null; } };
/** Whether dir is a sealed backup. */
const isSealedBackup = async dir => { const h = await head(dir); return !!h && h.format === FORMAT; };

/** Open the sealed backup dir into the new folder `into` (a plain backup: backup.json and data/). Throws, and leaves nothing
 *  that did not verify, when the key is another's or a file was changed. The caller checks the plain backup as any other. */
async function openInto(dir, privateKey, into) {
  const h = await head(dir); if (!h || h.format !== FORMAT || h.v !== 1) throw new Error(`${dir} is not a sealed Trellis backup`);
  const mine = privKey(keyBytes(privateKey, PRIV, "private key")), to = rawPub(crypto.createPublicKey(mine));
  if (h.key !== PUB + b64u(to)) throw new Error("this backup was sealed to another key");
  const epk = Buffer.from(String(h.epk), "base64url"); if (epk.length !== 32) throw new Error("the sealed backup is damaged: backup.json");
  const key = fileKey(mine, pubKey(epk), epk, to);
  /** Open one file, each piece given to write; final() throws when anything in it was changed. */
  const open = async (name, write) => {
    const file = path.join(dir, "files", name), st = await fsp.lstat(file).catch(() => null); if (!st) throw new Error(`the backup is incomplete: files/${name} is missing`);
    if (!st.isFile() || st.size < 28) throw new Error(`the sealed backup is damaged: files/${name}`);
    const fd = await fsp.open(file, "r");
    try {
      const iv = Buffer.alloc(12), tag = Buffer.alloc(16); await fd.read(iv, 0, 12, 0); await fd.read(tag, 0, 16, st.size - 16);
      const d = crypto.createDecipheriv("aes-256-gcm", key, iv); d.setAAD(Buffer.from(name)); d.setAuthTag(tag);
      for await (const b of pieces(fd, 12, st.size - 16)) await write(d.update(b));
      try { d.final(); } catch (e) { throw new Error(`the sealed backup is damaged: files/${name}`); }
    } finally { await fd.close(); }
  };
  const list = []; await open(INDEX, b => { list.push(Buffer.from(b)); });
  const { manifest, names } = safeJsonParse(Buffer.concat(list).toString("utf8"), { maxBytes: 1 << 30 });
  for (const f of manifest.files) {
    if (typeof f.path !== "string" || path.isAbsolute(f.path) || f.path.split(/[\\/]/).some(s => !s || s === "." || s === "..")) throw new Error(`the backup names an unsafe path: ${f.path}`);
    const name = Object.hasOwn(names, f.path) ? String(names[f.path]) : ""; if (!/^[0-9a-f]{16}$/.test(name)) throw new Error(`the backup is incomplete: ${f.path} is missing`);
    await writeNew(path.join(into, "data", f.path), write => open(name, write));
  }
  await writeNew(path.join(into, "backup.json"), write => write(Buffer.from(JSON.stringify(manifest, null, 1) + "\n")));
}

/** `trellis-sync-server backup-key new <file>` → exit code. */
async function main(argv, io = {}) {
  const out = io.out || (s => process.stdout.write(s + "\n")), err = io.err || (s => process.stderr.write(s + "\n"));
  const [cmd, file] = argv;
  if (cmd !== "new" || !file) { err("usage: trellis-sync-server backup-key new <file for the private key>"); return 2; }
  const k = newKey();
  try { await fsp.writeFile(file, k.privateKey + "\n", { mode: 0o600, flag: "wx" }); } catch (e) { err(e.code === "EEXIST" ? `${file} exists already` : e.message); return 1; }
  out(k.publicKey);
  err(`The private key is in ${file}. Move it off this server and keep two copies: without it no sealed backup can be opened.`);
  err("Give the public key above to the backups: TRELLIS_SYNC_BACKUP_KEY, or backup --seal <public key>.");
  return 0;
}

module.exports = { newKey, sealer, openInto, isSealedBackup, main };
